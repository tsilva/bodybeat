import { HandFusion, type HandPacket } from "../core/hands.ts";
import type { Landmark } from "../core/types.ts";
export type PosePacket = {
  landmarks: Landmark[];
  timestamp: number;
  mediaTime?: number;
  latency: number;
  tensors: number;
};
export class CameraService {
  video: HTMLVideoElement;
  stream: MediaStream | null = null;
  worker: Worker | null = null;
  handWorker: Worker | null = null;
  fusion = new HandFusion();
  pending: {
    timestamp: number;
    started: number;
    pose?: PosePacket;
    hands?: HandPacket;
  } | null = null;
  busy = false;
  active = false;
  frameId = 0;
  fallback = false;
  lastFrame = 0;
  lastMediaTime = -1;
  latestFrame: { timestamp: number; mediaTime: number } | null = null;
  onPose: ((packet: PosePacket) => void) | null = null;
  onError: ((message: string) => void) | null = null;
  onStatus: ((status: string) => void) | null = null;
  backend = "not initialized";
  timestampBasis = "browser presentation";
  generation = 0;
  cancelInit: (() => void) | null = null;
  constructor(video: HTMLVideoElement) {
    this.video = video;
  }
  async start() {
    const generation = ++this.generation;
    const check = () => {
      if (generation !== this.generation)
        throw new Error("Camera setup cancelled.");
    };
    if (!window.isSecureContext)
      throw new Error("Open Bodybeat on HTTPS or localhost to use the camera.");
    if (!navigator.mediaDevices?.getUserMedia)
      throw new Error("Camera access is unavailable in this browser.");
    if (!("gpu" in navigator))
      throw new Error(
        "WebGPU is required. Try a current desktop Chrome or Edge with hardware acceleration enabled.",
      );
    const gpu = navigator.gpu as {
      requestAdapter: () => Promise<{
        requestDevice: () => Promise<{ destroy: () => void }>;
      } | null>;
    };
    this.onStatus?.("Checking your WebGPU adapter…");
    const adapter = await gpu.requestAdapter();
    if (!adapter)
      throw new Error(
        "No WebGPU adapter was found. Enable hardware acceleration or use a supported GPU.",
      );
    const device = await adapter.requestDevice();
    device.destroy();
    check();
    this.onStatus?.(
      "Allow camera access in your browser to continue. You can cancel at any time.",
    );
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 640 },
          height: { ideal: 480 },
          frameRate: { ideal: 60, max: 60 },
          facingMode: "user",
        },
        audio: false,
      });
      if (generation !== this.generation) {
        stream.getTracks().forEach((t) => t.stop());
        check();
      }
      this.stream = stream;
    } catch (e) {
      const name = (e as DOMException).name;
      throw new Error(
        name === "NotAllowedError"
          ? "Camera permission was denied. Allow camera access in this site’s browser settings, then retry."
          : name === "NotFoundError"
            ? "No camera was found. Connect a webcam, then retry."
            : "Camera could not start. Close other apps using it, reconnect it, then retry.",
      );
    }
    check();
    this.stream!.getVideoTracks()[0].onended = () =>
      this.onError?.("Camera disconnected. Reconnect it and run setup again.");
    this.video.srcObject = this.stream;
    await this.video.play();
    check();
    this.onStatus?.(
      "Loading the local hand and arm tracking models on the GPU…",
    );
    this.worker = new Worker(
      new URL("../workers/pose.worker.ts", import.meta.url),
      { type: "module" },
    );
    const worker = this.worker;
    const handWorker = (this.handWorker = new Worker(
      new URL("/workers/hands.js", location.origin),
    ));
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(
        () =>
          reject(
            new Error(
              "Model initialization timed out. Check that local model files are present.",
            ),
          ),
        60000,
      );
      this.cancelInit = () => {
        clearTimeout(timeout);
        reject(new Error("Camera setup cancelled."));
      };
      const ready = new Set<string>();
      const markReady = (name: string) => {
        ready.add(name);
        if (ready.size === 2) {
          clearTimeout(timeout);
          this.backend = "webgpu pose + webgl2 hands";
          resolve();
        }
      };
      handWorker.onerror = () => {
        if (generation !== this.generation) return;
        clearTimeout(timeout);
        reject(
          new Error(
            "Hand tracking worker failed. Check GPU support and local model files.",
          ),
        );
        this.onError?.("Hand tracking worker failed. Run setup again.");
      };
      handWorker.onmessage = ({ data }) => {
        if (generation !== this.generation) return;
        if (data.type === "ready") markReady("hands");
        const pending = this.pending;
        if (
          data.type === "hands" &&
          pending &&
          pending.timestamp === data.timestamp
        ) {
          pending.hands = data;
          this.deliver();
        }
        if (data.type === "error") {
          clearTimeout(timeout);
          this.busy = false;
          this.pending = null;
          reject(new Error(data.message));
          this.onError?.(data.message);
        }
      };
      worker.onerror = () => {
        if (generation !== this.generation) return;
        clearTimeout(timeout);
        reject(
          new Error(
            "Pose worker failed to initialize. Check the model package and WebGPU support.",
          ),
        );
        this.onError?.("Pose worker failed. Run setup again.");
      };
      worker.onmessage = ({ data }) => {
        if (generation !== this.generation) return;
        if (data.type === "ready") {
          markReady("pose");
        }
        if (data.type === "pose") {
          const pending = this.pending;
          if (pending && pending.timestamp === data.timestamp) {
            pending.pose = data;
            this.deliver();
          }
        }
        if (data.type === "error") {
          clearTimeout(timeout);
          this.busy = false;
          reject(new Error(data.message));
          this.onError?.(data.message);
        }
      };
      handWorker.postMessage({ type: "init" });
      worker.postMessage({
        type: "init",
        modelUrl: new URL("/models/movenet/model.json", location.origin).href,
      });
    });
    check();
    this.cancelInit = null;
    this.active = true;
    this.fallback = typeof this.video.requestVideoFrameCallback !== "function";
    this.schedule();
  }
  deliver() {
    const pending = this.pending;
    if (!pending?.pose || !pending.hands) return;
    const packet = {
      ...pending.pose,
      landmarks: this.fusion.fuse(
        pending.pose.landmarks,
        pending.hands,
        pending.timestamp / 1000,
      ),
      latency: performance.now() - pending.started,
    };
    this.pending = null;
    this.busy = false;
    this.onPose?.(packet);
    const generation = this.generation;
    queueMicrotask(() => {
      const latest = this.latestFrame;
      if (
        generation === this.generation &&
        latest &&
        latest.mediaTime !== this.lastMediaTime
      )
        void this.frame(latest.timestamp, latest.mediaTime);
    });
  }
  schedule() {
    if (!this.active) return;
    if (!this.fallback)
      this.frameId = this.video.requestVideoFrameCallback((now, meta) => {
        this.schedule();
        const capture = (
          meta as VideoFrameCallbackMetadata & { captureTime?: number }
        ).captureTime;
        this.timestampBasis = Number.isFinite(capture)
          ? "browser captureTime"
          : "browser presentationTime";
        this.latestFrame = {
          timestamp: Number.isFinite(capture)
            ? capture!
            : (meta.presentationTime ?? now),
          mediaTime: Number.isFinite(meta.mediaTime)
            ? meta.mediaTime
            : this.video.currentTime,
        };
        void this.frame(this.latestFrame.timestamp, this.latestFrame.mediaTime);
      });
    else
      this.frameId = requestAnimationFrame((now) => {
        this.schedule();
        if (now - this.lastFrame >= 33) {
          this.lastFrame = now;
          this.latestFrame = {
            timestamp: now,
            mediaTime: this.video.currentTime,
          };
          void this.frame(now, this.video.currentTime);
        }
      });
  }
  async frame(timestamp: number, mediaTime = this.video.currentTime) {
    if (!this.active || this.busy || this.video.readyState < 2) return;
    if (mediaTime === this.lastMediaTime) return;
    this.lastMediaTime = mediaTime;
    this.busy = true;
    const generation = this.generation;
    const started = performance.now();
    let frame: ImageBitmap | null = null,
      handFrame: ImageBitmap | null = null;
    try {
      frame = await createImageBitmap(this.video);
      if (!this.active || generation !== this.generation) {
        frame.close();
        return;
      }
      handFrame = await createImageBitmap(frame);
      if (!this.active || generation !== this.generation) {
        frame.close();
        handFrame.close();
        return;
      }
      this.pending = { timestamp, started };
      this.worker?.postMessage({ type: "frame", frame, timestamp, mediaTime }, [
        frame,
      ]);
      this.handWorker?.postMessage(
        { type: "frame", frame: handFrame, timestamp, mediaTime },
        [handFrame],
      );
    } catch {
      frame?.close();
      handFrame?.close();
      if (generation !== this.generation) return;
      this.pending = null;
      this.busy = false;
      this.onError?.(
        "Camera frame transfer failed. Try a supported desktop browser.",
      );
    }
  }
  stop() {
    this.generation++;
    this.cancelInit?.();
    this.cancelInit = null;
    this.active = false;
    if (!this.fallback) this.video.cancelVideoFrameCallback?.(this.frameId);
    else cancelAnimationFrame(this.frameId);
    this.stream?.getTracks().forEach((t) => {
      t.onended = null;
      t.stop();
    });
    this.stream = null;
    this.worker?.postMessage({ type: "dispose" });
    this.worker?.terminate();
    this.worker = null;
    this.handWorker?.postMessage({ type: "dispose" });
    this.handWorker?.terminate();
    this.handWorker = null;
    this.pending = null;
    this.fusion.reset();
    this.latestFrame = null;
    this.lastMediaTime = -1;
    this.video.srcObject = null;
    this.busy = false;
  }
}
