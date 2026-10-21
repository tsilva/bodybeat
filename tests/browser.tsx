import { createRoot } from "react-dom/client";
import { App } from "../src/App.tsx";
import { SessionController, type CameraPort } from "../src/services/session.ts";
import type { Landmark } from "../src/core/types.ts";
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
    if (this.mode === "head-cropped") raw.nose.y = 0.025;
    if (this.mode === "hips-cropped") {
      raw.left_hip.y = 0.98;
      raw.right_hip.y = 0.98;
    }
    if (this.mode === "hand-cropped") raw.left_wrist.x = 0.99;
    if (this.mode === "too-close") {
      raw.left_shoulder.x = 0.64;
      raw.right_shoulder.x = 0.36;
      raw.nose.y = 0.2;
    }
    if (this.mode === "too-far") {
      for (const p of Object.values(raw)) p.x = 0.5 + (p.x - 0.5) * 0.4;
    }
    if (this.mode === "off-center") {
      for (const p of Object.values(raw)) p.x += 0.16;
    }
    if (this.mode === "reach") {
      raw.left_wrist = { x: 0.87, y: 0.35 };
      raw.right_wrist = { x: 0.13, y: 0.35 };
    }
    if (this.mode === "left-arm") raw.left_wrist.y = 0.15;
    if (this.mode === "right-arm") raw.right_wrist.y = 0.15;
    if (this.mode === "lean-left" || this.mode === "lean-right") {
      for (const p of Object.values(raw))
        p.x += this.mode === "lean-left" ? 0.08 : -0.08;
    }
    if (this.mode === "auto" && c?.engine) {
      const calibration = c.calibration,
        now = c.audio?.position ?? 0;
      const points: Record<string, { x: number; y: number }> = {
        left_shoulder: { x: -0.27, y: 0.38 },
        right_shoulder: { x: 0.27, y: 0.38 },
        left_elbow: { x: -0.5, y: 0.1 },
        right_elbow: { x: 0.5, y: 0.1 },
        left_wrist: { x: -0.8, y: 0.1 },
        right_wrist: { x: 0.8, y: 0.1 },
        left_hip: { x: -0.16, y: -0.38 },
        right_hip: { x: 0.16, y: -0.38 },
      };
      const events = c.engine.map.events.filter(
        (e) => !c.engine!.resolved.has(e.id) && Math.abs(e.time - now) < 0.23,
      );
      let lean = 0;
      for (const e of events) {
        if (e.mechanic === "sweep") {
          const direction = e.direction!,
            length = Math.hypot(...direction),
            distance =
              (e.target.radius + 0.15) *
              Math.max(-1, Math.min(1, (now - e.time) / 0.11));
          points[`${e.arm}_wrist`] = {
            x: e.target.x + (direction[0] / length) * distance,
            y: e.target.y + (direction[1] / length) * distance,
          };
        } else if (e.mechanic === "pose") {
          points.left_wrist = {
            x: -0.9,
            y:
              e.pose === "open"
                ? 0.38
                : e.pose === "v" || e.side === "left"
                  ? 0.9
                  : 0,
          };
          points.right_wrist = {
            x: 0.9,
            y:
              e.pose === "open"
                ? 0.38
                : e.pose === "v" || e.side === "right"
                  ? 0.9
                  : 0,
          };
        } else lean = calibration.lean * 1.3 * (e.side === "left" ? -1 : 1);
      }
      for (const [name, p] of Object.entries(points))
        raw[name] = {
          x: 1 - calibration.centerX - (p.x + lean) * calibration.reach,
          y: calibration.centerY - p.y * calibration.reach,
        };
    }
    const landmarks: Landmark[] = Object.entries(raw).map(([name, p]) => ({
      name,
      ...p,
      score: this.mode === "lost" ? 0 : 1,
    }));
    this.onPose?.({
      landmarks,
      timestamp: performance.now(),
      latency: 0,
      tensors: 0,
    });
  }
}
const camera = new SyntheticCamera();
const actions = document.getElementById("fixture-actions")!;
for (const [label, mode] of [
  ["Neutral", "neutral"],
  ["Head cropped", "head-cropped"],
  ["Hips cropped", "hips-cropped"],
  ["Hand cropped", "hand-cropped"],
  ["Too close", "too-close"],
  ["Too far", "too-far"],
  ["Off center", "off-center"],
  ["T pose", "reach"],
  ["Lean left", "lean-left"],
  ["Lean right", "lean-right"],
  ["Raise left", "left-arm"],
  ["Raise right", "right-arm"],
  ["Auto choreography", "auto"],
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
    "Fixture: camera disconnected. Reconnect it and run setup again.",
  );
actions.append(disconnect);
const factory = (root: HTMLElement, video: HTMLVideoElement) => {
  controller = new SessionController(root, video, { camera: () => camera });
  controller.subscribe(() => {
    const v = controller.view,
      output = document.getElementById("fixture-state")!;
    output.textContent = `State ${v.state} · score ${v.score?.points ?? 0} · combo ${v.score?.combo ?? 0} · position ${v.position.toFixed(2)} · misses ${v.score?.judgments.Miss ?? 0}`;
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
