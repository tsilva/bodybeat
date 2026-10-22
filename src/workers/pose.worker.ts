/// <reference lib="webworker" />
import * as tf from "@tensorflow/tfjs-core";
import { loadGraphModel, type GraphModel } from "@tensorflow/tfjs-converter";
import "@tensorflow/tfjs-backend-webgpu";
const names = [
  "nose",
  "left_eye",
  "right_eye",
  "left_ear",
  "right_ear",
  "left_shoulder",
  "right_shoulder",
  "left_elbow",
  "right_elbow",
  "left_wrist",
  "right_wrist",
  "left_hip",
  "right_hip",
  "left_knee",
  "right_knee",
  "left_ankle",
  "right_ankle",
];
let model: GraphModel | null = null,
  canvas: OffscreenCanvas | null = null,
  context: OffscreenCanvasRenderingContext2D | null = null;
const scope = self as unknown as DedicatedWorkerGlobalScope;
async function infer(frame: ImageBitmap) {
  if (!model || !context) throw new Error("Model not ready.");
  const size = 192,
    scale = Math.min(size / frame.width, size / frame.height),
    w = frame.width * scale,
    h = frame.height * scale,
    x = (size - w) / 2,
    y = (size - h) / 2;
  context.fillStyle = "black";
  context.fillRect(0, 0, size, size);
  context.drawImage(frame, x, y, w, h);
  const rgba = context.getImageData(0, 0, size, size).data,
    rgb = new Int32Array(size * size * 3);
  for (let i = 0, j = 0; i < rgba.length; i += 4) {
    rgb[j++] = rgba[i];
    rgb[j++] = rgba[i + 1];
    rgb[j++] = rgba[i + 2];
  }
  const input = tf.tensor4d(rgb, [1, size, size, 3], "int32");
  let output: tf.Tensor | tf.Tensor[] | undefined;
  try {
    output = (await model.executeAsync(input)) as tf.Tensor;
    const tensor = Array.isArray(output) ? output[0] : output;
    const data = await tensor.data();
    return names.map((name, i) => ({
      name,
      x: (data[i * 3 + 1] * size - x) / w,
      y: (data[i * 3] * size - y) / h,
      score: data[i * 3 + 2],
    }));
  } finally {
    input.dispose();
    if (output) tf.dispose(output);
  }
}
scope.onmessage = async ({ data }) => {
  if (data.type === "init") {
    try {
      if (!("gpu" in navigator))
        throw new Error(
          "WebGPU is unavailable inside the pose worker. Use an up-to-date browser with WebGPU and hardware acceleration enabled.",
        );
      if (!(await tf.setBackend("webgpu")))
        throw new Error("WebGPU backend initialization failed.");
      await tf.ready();
      if (tf.getBackend() !== "webgpu")
        throw new Error("Bodybeat requires the WebGPU backend.");
      canvas = new OffscreenCanvas(192, 192);
      context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) throw new Error("OffscreenCanvas is unavailable.");
      model = await loadGraphModel(data.modelUrl);
      const blank = new OffscreenCanvas(640, 480);
      const blankContext = blank.getContext("2d");
      if (!blankContext) throw new Error("Warmup canvas unavailable.");
      blankContext.fillRect(0, 0, 640, 480);
      const frame = blank.transferToImageBitmap();
      try {
        await infer(frame);
      } finally {
        frame.close();
      }
      scope.postMessage({
        type: "ready",
        backend: tf.getBackend(),
        tensors: tf.memory().numTensors,
      });
    } catch (error) {
      scope.postMessage({
        type: "error",
        message: error instanceof Error ? error.message : String(error),
      });
    }
  } else if (data.type === "frame") {
    const start = performance.now();
    try {
      const landmarks = await infer(data.frame);
      scope.postMessage({
        type: "pose",
        landmarks,
        timestamp: data.timestamp,
        mediaTime: data.mediaTime,
        latency: performance.now() - start,
        tensors: tf.memory().numTensors,
      });
    } catch (error) {
      scope.postMessage({
        type: "error",
        message: error instanceof Error ? error.message : String(error),
      });
    } finally {
      data.frame.close();
    }
  } else if (data.type === "dispose") {
    model?.dispose();
    tf.disposeVariables();
    scope.close();
  }
};
