import { CameraService, type PosePacket } from "../src/services/camera.ts";
import { saberInput } from "../src/core/sabers.ts";
import { MAX_SAMPLE_AGE } from "../src/core/engine.ts";
import type { Arm } from "../src/core/types.ts";

if (!import.meta.env.DEV)
  throw new Error("The tracking recorder is local-development only.");
const element = <T extends HTMLElement>(id: string) =>
  document.getElementById(id)! as T;
const source = element<HTMLVideoElement>("camera");
const playback = element<HTMLVideoElement>("playback");
const canvas = element<HTMLCanvasElement>("view");
const context = canvas.getContext("2d")!;
const status = element<HTMLOutputElement>("status");
const metrics = element<HTMLPreElement>("metrics");
const enable = element<HTMLButtonElement>("enable");
const record = element<HTMLButtonElement>("record");
const stop = element<HTMLButtonElement>("stop");
const seek = element<HTMLInputElement>("seek");
const camera = new CameraService(source);
type Entry = PosePacket & {
  time: number;
  ageMs: number;
  received: number;
  left: boolean;
  right: boolean;
};
let entries: Entry[] = [];
let latest: Entry | null = null;
let recorder: MediaRecorder | null = null;
let recordingMediaStart = 0;
let recordingStart = 0;
let duration = 0;
let countdown: ReturnType<typeof setInterval> | null = null;
let finishTimer: ReturnType<typeof setTimeout> | null = null;
let chunks: Blob[] = [];
let review = false;
let videoUrl = "";
let traceUrl = "";
let frameId = 0;

camera.onStatus = (message) => (status.textContent = message);
camera.onError = (message) => {
  status.textContent = message;
  end();
};
camera.onPose = (packet) => {
  const received = performance.now();
  const fresh =
    received - packet.timestamp <= MAX_SAMPLE_AGE * 1000 &&
    packet.timestamp <= received + 100;
  const sample = saberInput(packet.landmarks, packet.timestamp / 1000);
  latest = {
    ...packet,
    time: (packet.mediaTime ?? source.currentTime) - recordingMediaStart,
    received,
    ageMs: received - packet.timestamp,
    left: fresh && !!sample.validArms?.left,
    right: fresh && !!sample.validArms?.right,
  };
  if (recorder?.state === "recording" && latest.time >= 0) entries.push(latest);
};
function end() {
  if (countdown) clearInterval(countdown);
  countdown = null;
  if (finishTimer) clearTimeout(finishTimer);
  finishTimer = null;
  record.disabled = true;
  stop.disabled = true;
  if (recorder?.state === "recording") {
    duration = (performance.now() - recordingStart) / 1000;
    recorder.stop();
  } else {
    camera.stop();
    enable.disabled = false;
  }
}
function summarize() {
  const output = element<HTMLOutputElement>("summary");
  output.textContent = `${duration.toFixed(1)} seconds · ${entries.length} model frames · Left untracked ${entries.filter((e) => !e.left).length} frames · Right untracked ${entries.filter((e) => !e.right).length} frames.`;
  const container = element<HTMLDivElement>("dropouts");
  container.replaceChildren();
  for (const arm of ["left", "right"] as const) {
    let start: number | null = null;
    const add = (end: number) => {
      if (start === null || end - start < 0.1) return;
      const button = document.createElement("button");
      const time = start;
      button.textContent = `${arm} ${start.toFixed(2)}–${end.toFixed(2)}s`;
      button.onclick = () => {
        playback.pause();
        playback.currentTime = time + Math.min(0.1, (end - time) / 2);
      };
      container.append(button);
    };
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i],
        previous = entries[i - 1];
      if (previous && entry.time - previous.time > MAX_SAMPLE_AGE) {
        start ??= previous.time + MAX_SAMPLE_AGE;
        add(entry.time);
        start = null;
      }
      if (!entry[arm]) start ??= entry.time;
      else if (start !== null) {
        add(entry.time);
        start = null;
      }
    }
    add(duration);
  }
}
function finish() {
  camera.stop();
  enable.disabled = false;
  recorder = null;
  review = true;
  if (videoUrl) URL.revokeObjectURL(videoUrl);
  if (traceUrl) URL.revokeObjectURL(traceUrl);
  videoUrl = URL.createObjectURL(
    new Blob(chunks, { type: chunks[0]?.type || "video/webm" }),
  );
  const trace = {
    schemaVersion: 1,
    capturedAt: new Date().toISOString(),
    model: "MoveNet Lightning v4 + MediaPipe Hand Landmarker v1",
    source: "real camera",
    videoWidth: source.videoWidth || canvas.width,
    videoHeight: source.videoHeight || canvas.height,
    recordingMediaStart,
    duration,
    timestampBasis: camera.timestampBasis,
    frames: entries,
  };
  traceUrl = URL.createObjectURL(
    new Blob([JSON.stringify(trace)], { type: "application/json" }),
  );
  const name = `bodybeat-tracking-${new Date().toISOString().replaceAll(":", "-")}`;
  for (const [id, url, extension] of [
    ["save-video", videoUrl, "webm"],
    ["save-trace", traceUrl, "json"],
  ]) {
    const link = element<HTMLAnchorElement>(id);
    link.href = url;
    link.download = `${name}.${extension}`;
  }
  playback.src = videoUrl;
  playback.load();
  seek.max = String(duration);
  element<HTMLElement>("review").hidden = false;
  summarize();
  status.textContent =
    "Recording finished. Camera is off. Review and save below.";
}
function beginRecording() {
  countdown = null;
  const mimeType = ["video/webm;codecs=vp8", "video/webm"].find((type) =>
    MediaRecorder.isTypeSupported(type),
  );
  if (!mimeType || !camera.stream)
    throw new Error("Video recording is unavailable in this browser.");
  entries = [];
  chunks = [];
  review = false;
  playback.pause();
  element<HTMLElement>("review").hidden = true;
  recordingMediaStart = source.currentTime;
  recordingStart = performance.now();
  recorder = new MediaRecorder(camera.stream, {
    mimeType,
    videoBitsPerSecond: 2500000,
  });
  recorder.ondataavailable = (event) => {
    if (event.data.size) chunks.push(event.data);
  };
  recorder.onstop = finish;
  recorder.onerror = () => {
    status.textContent = "Recording failed. Stop and retry.";
    end();
  };
  recorder.start(250);
  finishTimer = setTimeout(end, 20000);
}
enable.onclick = async () => {
  enable.disabled = true;
  stop.disabled = false;
  review = false;
  playback.pause();
  try {
    await camera.start();
    canvas.width = source.videoWidth;
    canvas.height = source.videoHeight;
    record.disabled = false;
    stop.disabled = false;
    status.textContent =
      "Preview ready. Press Record when you are ready; recording starts after a five-second countdown.";
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : String(error);
    end();
  }
};
record.onclick = () => {
  record.disabled = true;
  let remaining = 5;
  status.textContent = `Recording starts in ${remaining}…`;
  countdown = setInterval(() => {
    remaining--;
    if (remaining > 0) status.textContent = `Recording starts in ${remaining}…`;
    else {
      if (countdown) clearInterval(countdown);
      try {
        beginRecording();
      } catch (error) {
        status.textContent = String(error);
        end();
      }
    }
  }, 1000);
};
stop.onclick = () => {
  end();
  if (!recorder) status.textContent = "Camera is off.";
};
element<HTMLButtonElement>("play").onclick = () => {
  if (playback.paused) void playback.play();
  else playback.pause();
};
seek.oninput = () => {
  playback.pause();
  playback.currentTime = Number(seek.value);
};

function describe(entry: Entry | null, arm: Arm, stale: boolean) {
  const wrist = entry?.landmarks.find((p) => p.name === `${arm}_wrist`);
  const reason = stale
    ? "STALE / NO FRAME"
    : !wrist
      ? "NO LANDMARK"
      : !Number.isFinite(wrist.x) || !Number.isFinite(wrist.y)
        ? "INVALID POSITION"
        : wrist.x < 0 || wrist.x > 1 || wrist.y < 0 || wrist.y > 1
          ? "OUT OF FRAME"
          : wrist.score < 0.35
            ? "LOW CONFIDENCE"
            : "TRACKED";
  return `${arm.toUpperCase()} ${reason} · ${wrist?.source === "hand" ? "accepted palm track" : "pose wrist"} · score ${wrist?.score.toFixed(3) ?? "—"} · x ${wrist?.x.toFixed(3) ?? "—"}, y ${wrist?.y.toFixed(3) ?? "—"}`;
}
function render() {
  frameId = requestAnimationFrame(render);
  const video = review ? playback : source;
  if (video.readyState < 2) return;
  context.setTransform(-1, 0, 0, 1, canvas.width, 0);
  context.drawImage(video, 0, 0, canvas.width, canvas.height);
  context.resetTransform();
  const time = playback.currentTime;
  let entry = latest;
  if (review) {
    entry = entries.findLast((e) => e.time <= time) ?? null;
    seek.value = String(time);
  }
  const stale =
    !entry ||
    (review
      ? time - entry.time > MAX_SAMPLE_AGE
      : performance.now() - entry.timestamp > MAX_SAMPLE_AGE * 1000);
  for (const arm of ["left", "right"] as const) {
    const color = arm === "left" ? "#ff5576" : "#6ab5ff";
    const chain = ["shoulder", "elbow", "wrist"].map((joint) =>
      entry?.landmarks.find((p) => p.name === `${arm}_${joint}`),
    );
    context.strokeStyle = color;
    context.lineWidth = 3;
    context.beginPath();
    chain.forEach((point, i) => {
      if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y))
        return;
      const x = (1 - point.x) * canvas.width,
        y = point.y * canvas.height;
      if (i === 0) context.moveTo(x, y);
      else context.lineTo(x, y);
    });
    context.stroke();
    const wrist = chain[2];
    if (wrist && Number.isFinite(wrist.x) && Number.isFinite(wrist.y)) {
      const x = (1 - wrist.x) * canvas.width,
        y = wrist.y * canvas.height;
      context.fillStyle = !stale && entry?.[arm] ? color : "#ffffff";
      context.beginPath();
      context.arc(x, y, 9, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = "#000";
      context.fillRect(x + 12, y - 20, 92, 24);
      context.fillStyle = color;
      context.font = "16px system-ui";
      context.fillText(
        `${arm === "left" ? "L" : "R"} ${wrist.score.toFixed(2)}`,
        x + 16,
        y - 2,
      );
    }
  }
  metrics.textContent = `${review ? `REVIEW ${time.toFixed(2)}s` : "LIVE"}\n${describe(entry, "left", stale)}\n${describe(entry, "right", stale)}\nInference ${entry?.latency.toFixed(1) ?? "—"} ms · delivery age ${entry?.ageMs.toFixed(1) ?? "—"} ms · ${camera.backend}`;
  if (recorder?.state === "recording")
    status.textContent = `RECORDING · ${Math.max(0, 20 - (performance.now() - recordingStart) / 1000).toFixed(1)} seconds remaining`;
}
render();
window.addEventListener("pagehide", () => {
  end();
  camera.stop();
  cancelAnimationFrame(frameId);
  if (videoUrl) URL.revokeObjectURL(videoUrl);
  if (traceUrl) URL.revokeObjectURL(traceUrl);
});
