import { HandFusion } from "../src/core/hands.ts";
import type { Landmark } from "../src/core/types.ts";
import type { HandLandmarkerResult } from "@mediapipe/tasks-vision";
if (!import.meta.env.DEV) throw Error("Local diagnostics only");
const el = <T extends HTMLElement>(id: string) =>
  document.getElementById(id)! as T;
const video = el<HTMLVideoElement>("video"),
  canvas = el<HTMLCanvasElement>("view"),
  context = canvas.getContext("2d")!,
  seek = el<HTMLInputElement>("seek");
const status = el<HTMLOutputElement>("status");
type Row = {
  fused: Landmark[];
  time: number;
  hands: HandLandmarkerResult["landmarks"];
  handedness: HandLandmarkerResult["handedness"];
  worldHands: HandLandmarkerResult["worldLandmarks"];
  aspect: number;
  latency: number;
};
let rows: Row[] = [];
let worker: Worker | null = null;
async function position(time: number) {
  if (Math.abs(video.currentTime - time) < 0.001 && video.readyState >= 2)
    return;
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(Error("Video seek timed out")), 5000);
    video.addEventListener(
      "seeked",
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
    video.currentTime = time;
  });
}
function draw(row?: Row) {
  context.setTransform(-1, 0, 0, 1, canvas.width, 0);
  context.drawImage(video, 0, 0, canvas.width, canvas.height);
  context.resetTransform();
  const wrist: string[] = [];
  row?.hands.forEach((hand, i) => {
    const category = row.handedness[i][0];
    const color = category.categoryName === "Left" ? "#ff5576" : "#6ab5ff";
    context.fillStyle = color;
    context.strokeStyle = color;
    context.lineWidth = 2;
    hand.forEach((p) => {
      context.beginPath();
      context.arc(
        (1 - p.x) * canvas.width,
        p.y * canvas.height,
        3,
        0,
        Math.PI * 2,
      );
      context.fill();
    });
    const p = hand[0];
    context.font = "18px system-ui";
    context.fillText(
      category.categoryName,
      (1 - p.x) * canvas.width,
      p.y * canvas.height - 12,
    );
    wrist.push(
      `${category.categoryName} (${category.score.toFixed(3)} identity) wrist x=${p.x.toFixed(3)} y=${p.y.toFixed(3)}`,
    );
  });
  row?.fused
    .filter(
      (p) =>
        p.name.endsWith("wrist") &&
        p.score >= 0.35 &&
        p.x >= 0 &&
        p.x <= 1 &&
        p.y >= 0 &&
        p.y <= 1,
    )
    .forEach((p) => {
      const x = (1 - p.x) * canvas.width,
        y = p.y * canvas.height;
      context.strokeStyle = p.name.startsWith("left") ? "#ff5576" : "#6ab5ff";
      context.lineWidth = 4;
      context.strokeRect(x - 8, y - 8, 16, 16);
    });
  el<HTMLPreElement>("metrics").textContent =
    `Time ${video.currentTime.toFixed(3)}s · ${row?.hands.length ?? 0} hands · ${row?.latency.toFixed(1) ?? "—"} ms\n${wrist.join("\n")}`;
}
el<HTMLButtonElement>("run").onclick = async () => {
  const button = el<HTMLButtonElement>("run");
  button.disabled = true;
  try {
    const base = new URL(el<HTMLInputElement>("path").value, location.href);
    if (base.origin !== location.origin) throw Error("Use a local recording");
    const baseline = await (await fetch(new URL("baseline.json", base))).json();
    video.src = new URL("recording.webm", base).href;
    await new Promise<void>((resolve, reject) => {
      video.onloadeddata = () => resolve();
      video.onerror = () => reject(Error("Recording could not load"));
      video.load();
    });
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    worker = new Worker("/workers/hands.js");
    const request = (data: object, transfer: Transferable[] = []) =>
      new Promise<any>((resolve, reject) => {
        worker!.onerror = () => reject(Error("Hand worker failed"));
        worker!.onmessage = ({ data }) =>
          data.type === "error" ? reject(Error(data.message)) : resolve(data);
        worker!.postMessage(data, transfer);
      });
    status.textContent = "Loading the local GPU hand model…";
    const thresholds = Object.fromEntries(
      ["detection", "presence", "tracking"].map((key) => [
        key,
        Number(el<HTMLInputElement>(key).value),
      ]),
    );
    await request({ type: "init", thresholds });
    rows = [];
    const fusion = new HandFusion();
    for (const [i, frame] of baseline.frames.entries()) {
      await position(Math.max(0, frame.time));
      const bitmap = await createImageBitmap(video);
      const result = await request(
        { type: "frame", frame: bitmap, timestamp: frame.time * 1000 + 1 },
        [bitmap],
      );
      const row = {
        fused: fusion.fuse(frame.landmarks, result, frame.time),
        time: frame.time,
        hands: result.hands,
        handedness: result.handedness,
        worldHands: result.worldHands,
        aspect: result.aspect,
        latency: result.latency,
      };
      rows.push(row);
      draw(row);
      status.textContent = `Replaying ${i + 1}/${baseline.frames.length} frames…`;
    }
    const counts = { left: 0, right: 0, both: 0, none: 0 };
    for (const row of rows) {
      const labels = new Set(
        row.fused
          .filter(
            (p) =>
              p.name.endsWith("wrist") &&
              p.score >= 0.35 &&
              p.x >= 0 &&
              p.x <= 1 &&
              p.y >= 0 &&
              p.y <= 1,
          )
          .map((p) => (p.name.startsWith("left") ? "Left" : "Right")),
      );
      if (labels.has("Left")) counts.left++;
      if (labels.has("Right")) counts.right++;
      if (labels.size === 2) counts.both++;
      if (!labels.size) counts.none++;
    }
    const sorted = rows.map((r) => r.latency).sort((a, b) => a - b);
    el<HTMLOutputElement>("summary").textContent =
      `${rows.length} frames · left ${counts.left} · right ${counts.right} · both ${counts.both} · none ${counts.none} · inference p50 ${sorted[Math.floor(sorted.length * 0.5)].toFixed(1)} ms / p95 ${sorted[Math.floor(sorted.length * 0.95)].toFixed(1)} ms`;
    el<HTMLTextAreaElement>("result").value = JSON.stringify({
      counts,
      thresholds,
      frames: rows.map((r) => ({
        time: r.time,
        fused: r.fused.filter((p) => p.name.endsWith("wrist")),
        latency: r.latency,
        aspect: r.aspect,
        hands: r.hands.map((h, i) => ({
          wrist: h[0],
          landmarks: h,
          world: r.worldHands[i],
          category: r.handedness[i][0],
        })),
      })),
    });
    status.textContent =
      "Replay complete. Select times to inspect the detected hands.";
    seek.max = String(baseline.duration);
    worker.postMessage({ type: "dispose" });
    worker.terminate();
    worker = null;
  } catch (error) {
    status.textContent = String(error);
    worker?.terminate();
    worker = null;
  } finally {
    button.disabled = false;
  }
};
seek.oninput = async () => {
  const time = Number(seek.value);
  await position(time);
  draw(rows.findLast((r) => r.time <= time));
};
window.addEventListener("pagehide", () => worker?.terminate());

el<HTMLButtonElement>("jump-go").onclick = async () => {
  const time = Number(el<HTMLInputElement>("jump").value);
  await position(time);
  draw(rows.findLast((r) => r.time <= time));
};
