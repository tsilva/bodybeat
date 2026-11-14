import { createRoot } from "react-dom/client";
import { App } from "../src/App.tsx";
import { SessionController, type CameraPort } from "../src/services/session.ts";
import { SABER_LENGTH } from "../src/core/sabers.ts";
import type { Landmark } from "../src/core/types.ts";
import { HandFusion } from "../src/core/hands.ts";
import { syntheticHand } from "./hand-pose.ts";
if (!import.meta.env.DEV)
  throw new Error("This fixture is for local development only.");
let controller: SessionController;
class SyntheticCamera implements CameraPort {
  active = false;
  backend = "synthetic landmarks (no inference)";
  busy = false;
  fallback = false;
  timestampBasis = "synthetic performance clock";
  onPose: CameraPort["onPose"] = null;
  onError: CameraPort["onError"] = null;
  onStatus: CameraPort["onStatus"] = null;
  mode = "neutral";
  timer: ReturnType<typeof setInterval> | null = null;
  deny = false;
  practiceId = "";
  practiceStart = 0;
  recorded: { time: number; landmarks: Landmark[] }[] = [];
  recordStart = 0;
  recordTime: number | null = null;
  async start() {
    if (this.deny) {
      this.deny = false;
      throw new Error("Fixture: camera permission denied.");
    }
    this.active = true;
    this.timer = setInterval(() => this.emit(), 33);
    this.emit();
  }
  stop() {
    this.active = false;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
  emit() {
    if (!this.active || this.mode === "stall") return;
    const c = controller;
    const raw: Record<string, { x: number; y: number }> = {
      nose: { x: 0.5, y: 0.18 },
      left_shoulder: { x: 0.6, y: 0.35 },
      right_shoulder: { x: 0.4, y: 0.35 },
      left_elbow: { x: 0.66, y: 0.48 },
      right_elbow: { x: 0.34, y: 0.48 },
      left_wrist: { x: 0.66, y: 0.63 },
      right_wrist: { x: 0.34, y: 0.63 },
      left_hip: { x: 0.56, y: 0.63 },
      right_hip: { x: 0.44, y: 0.63 },
    };
    if (this.mode.startsWith("body")) {
      Object.assign(raw, {
        nose: { x: 0.5, y: 0.4 },
        left_shoulder: { x: 0.61, y: 0.59 },
        right_shoulder: { x: 0.39, y: 0.59 },
        left_elbow: { x: 0.74, y: 0.58 },
        right_elbow: { x: 0.28, y: 0.75 },
        left_wrist: { x: 0.84, y: 0.48 },
        right_wrist: { x: 0.18, y: 0.65 },
        left_hip: { x: 0.58, y: 0.91 },
        right_hip: { x: 0.42, y: 0.91 },
      });
    }
    if (
      ["auto", "auto-arms", "left-lost", "right-lost", "body-auto"].includes(
        this.mode,
      ) &&
      c?.engine
    ) {
      const now =
        c.view.state === "warmup"
          ? performance.now() / 1000 - c.practiceOrigin
          : (c.audio?.position ?? 0);
      const points: Record<string, { x: number; y: number }> = {
        left_wrist: { x: -0.68, y: -0.03 },
        right_wrist: { x: 0.68, y: -0.03 },
      };
      if (c.view.state === "warmup" && !c.warmup.complete) {
        const e = c.warmup.target;
        if (this.practiceId !== e.id) {
          this.practiceId = e.id;
          this.practiceStart = performance.now();
        }
        const distance =
          0.46 *
          Math.max(
            -1,
            Math.min(
              1,
              (((performance.now() - this.practiceStart) % 1800) - 700) / 400,
            ),
          );
        points[`${e.arm}_wrist`] = {
          x: e.target.x + e.direction![0] * distance,
          y: e.target.y - SABER_LENGTH / 2 + e.direction![1] * distance,
        };
      } else if (c.view.state === "playing") {
        for (const e of c.engine.map.events.filter(
          (e) => !c.engine!.resolved.has(e.id) && Math.abs(e.time - now) < 0.3,
        )) {
          const dir = e.direction!,
            mag = Math.hypot(...dir),
            distance =
              (e.target.radius + 0.16) *
              Math.max(-1, Math.min(1, (now - e.time) / 0.14));
          points[`${e.arm}_wrist`] = {
            x: e.target.x + (dir[0] / mag) * distance,
            y: e.target.y - SABER_LENGTH / 2 + (dir[1] / mag) * distance,
          };
        }
      }
      for (const [name, p] of Object.entries(points))
        raw[name] = { x: 0.5 - p.x * 0.45, y: 0.55 - p.y * 0.45 };
      if (this.mode === "auto-arms" || this.mode === "body-auto")
        for (const arm of ["left", "right"] as const) {
          const wrist = points[`${arm}_wrist`];
          const angle =
            Math.sin(performance.now() / 450 + (arm === "left" ? 0 : Math.PI)) *
            0.85;
          raw[`${arm}_elbow`] = {
            x: 0.5 - (wrist.x - Math.sin(angle) * 0.3) * 0.45,
            y: 0.55 - (wrist.y - Math.cos(angle) * 0.3) * 0.45,
          };
        }
    }
    const landmarks: Landmark[] = Object.entries(raw).map(([name, p]) => ({
      name,
      ...p,
      score:
        this.mode === "lost" ||
        (this.mode === "left-lost" && name === "left_wrist") ||
        (this.mode === "right-lost" && name === "right_wrist") ||
        (this.mode === "body-left-lost" && name === "left_wrist") ||
        (this.mode === "body-right-lost" && name === "right_wrist") ||
        (this.mode === "body-elbow-lost" && name === "left_elbow") ||
        (this.mode === "body-hips-lost" && name.endsWith("hip"))
          ? 0
          : 1,
    }));
    if (this.mode === "articulated") {
      for (const arm of ["left", "right"] as const) {
        const wrist = landmarks.find((p) => p.name === `${arm}_wrist`)!;
        wrist.source = "hand";
        wrist.hand = syntheticHand(arm, performance.now() / 1000);
      }
    }
    if (this.mode === "recorded" && this.recorded.length) {
      const duration = this.recorded.at(-1)!.time;
      const time =
        this.recordTime ??
        ((performance.now() - this.recordStart) / 1000) % duration;
      const frame =
        this.recorded.findLast((f) => f.time <= time) ?? this.recorded[0];
      this.onPose?.({
        landmarks: frame.landmarks,
        timestamp: performance.now(),
        latency: 0,
        tensors: 0,
      });
      document.getElementById("recording-status")!.textContent =
        `RECORDED INPUT · ${frame.time.toFixed(3)}s · ${this.recordTime === null ? "playing" : "paused frame"}`;
      return;
    }
    this.onPose?.({
      landmarks: [
        "neutral",
        "auto",
        "auto-arms",
        "left-lost",
        "right-lost",
      ].includes(this.mode)
        ? landmarks.filter(
            (p) =>
              p.name.endsWith("wrist") ||
              (this.mode === "auto-arms" && p.name.endsWith("elbow")),
          )
        : landmarks,
      timestamp: performance.now(),
      latency: 0,
      tensors: 0,
    });
  }
}
const camera = new SyntheticCamera();
document.getElementById("fixture-toggle")!.onclick = () => {
  const controls = document.getElementById("fixture-controls")!;
  controls.hidden = !controls.hidden;
  document.getElementById("fixture-toggle")!.textContent = controls.hidden
    ? "Show fixture controls"
    : "Hide fixture controls";
  window.scrollTo(0, 0);
};
const actions = document.getElementById("fixture-actions")!;
for (const [label, mode] of [
  ["Neutral", "neutral"],
  ["Articulated hands", "articulated"],
  ["Wireframe body", "body"],
  ["Wireframe auto slicing", "body-auto"],
  ["Body left hand lost", "body-left-lost"],
  ["Body right hand lost", "body-right-lost"],
  ["Body left elbow lost", "body-elbow-lost"],
  ["Body hips lost", "body-hips-lost"],
  ["Auto slicing", "auto"],
  ["Auto slicing + arm angles", "auto-arms"],
  ["Left hand lost", "left-lost"],
  ["Right hand lost", "right-lost"],
  ["Low confidence", "lost"],
  ["Stall frames", "stall"],
]) {
  const b = document.createElement("button");
  b.textContent = `Fixture: ${label}`;
  b.onclick = () => {
    camera.mode = mode;
    camera.emit();
  };
  actions.append(b);
}
const deny = document.createElement("button");
deny.textContent = "Fixture: deny next camera";
deny.onclick = () => (camera.deny = true);
actions.append(deny);
const disconnect = document.createElement("button");
disconnect.textContent = "Fixture: disconnect camera";
disconnect.onclick = () =>
  camera.onError?.(
    "Fixture: camera disconnected. Reconnect it and press Play again.",
  );
actions.append(disconnect);
document.getElementById("recording-load")!.onclick = async () => {
  const status = document.getElementById("recording-status")!;
  try {
    const base = new URL(
      (document.getElementById("recording-path") as HTMLInputElement).value,
      location.href,
    );
    if (base.origin !== location.origin)
      throw Error("Use a local capture directory");
    const filename = (
      document.getElementById("recording-trace") as HTMLInputElement
    ).value;
    const traceURL = new URL(filename, base);
    if (traceURL.origin !== location.origin) throw Error("Use a local trace");
    const [body, trace] = await Promise.all([
      fetch(new URL("baseline.json", base)).then((r) => r.json()),
      fetch(traceURL).then((r) => r.json()),
    ]);
    const fusion = new HandFusion();
    camera.recorded = trace.frames.map(
      (
        f: {
          time: number;
          aspect?: number;
          hands: {
            landmarks: { x: number; y: number; z: number }[];
            world?: { x: number; y: number; z: number }[];
            category: { categoryName: string; score: number };
          }[];
        },
        i: number,
      ) => ({
        time: f.time,
        landmarks: fusion.fuse(
          body.frames[i].landmarks,
          {
            hands: f.hands.map((h) => h.landmarks),
            worldHands: f.hands.map((h) => h.world ?? []),
            aspect: f.aspect,
            handedness: f.hands.map((h) => [h.category]),
          },
          f.time,
        ),
      }),
    );
    camera.recordStart = performance.now();
    camera.recordTime = null;
    camera.mode = "recorded";
    status.textContent =
      "Local hand trace loaded. Press Play to view it in the game.";
    camera.emit();
  } catch (error) {
    status.textContent = String(error);
  }
};
document.getElementById("recording-inspect")!.onclick = () => {
  camera.recordTime = Number(
    (document.getElementById("recording-time") as HTMLInputElement).value,
  );
  camera.mode = "recorded";
  camera.emit();
};
const factory = (root: HTMLElement, video: HTMLVideoElement) => {
  controller = new SessionController(root, video, { camera: () => camera });
  controller.subscribe(() => {
    const v = controller.view,
      output = document.getElementById("fixture-state")!;
    output.textContent = `State ${v.state} · score ${v.score?.points ?? 0} · combo ${v.score?.combo ?? 0} · practice ${v.warmupLeft}+${v.warmupRight} · position ${v.position.toFixed(2)} · misses ${v.score?.judgments.Miss ?? 0}`;
    output.dataset.state = v.state;
    output.dataset.score = String(v.score?.points ?? 0);
    output.dataset.combo = String(v.score?.combo ?? 0);
    output.dataset.position = String(v.position);
  });
  return controller;
};
createRoot(document.getElementById("root")!).render(
  <App createController={factory} />,
);
