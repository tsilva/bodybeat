import test from "node:test";
import assert from "node:assert/strict";
import { CameraService } from "./camera.ts";
function environment(
  getUserMedia: (constraints: MediaStreamConstraints) => Promise<MediaStream>,
  gpu = true,
) {
  const names = ["window", "navigator", "Worker", "location"];
  const originals = names.map((name) =>
    Object.getOwnPropertyDescriptor(globalThis, name),
  );
  const worker = { terminated: 0, instances: [] as FakeWorker[] };
  class FakeWorker {
    constructor() {
      worker.instances.push(this);
    }
    messages: { type: string; timestamp?: number; mediaTime?: number }[] = [];
    onmessage: ((e: { data: unknown }) => void) | null = null;
    onerror: (() => void) | null = null;
    postMessage(data: { type: string }) {
      this.messages.push(data);
      if (data.type === "init")
        queueMicrotask(() =>
          this.onmessage?.({ data: { type: "ready", backend: "webgpu" } }),
        );
    }
    terminate() {
      worker.terminated++;
    }
  }
  const values = [
    { isSecureContext: true },
    {
      mediaDevices: { getUserMedia },
      ...(gpu
        ? {
            gpu: {
              requestAdapter: async () => ({
                requestDevice: async () => ({ destroy() {} }),
              }),
            },
          }
        : {}),
    },
    FakeWorker,
    { origin: "http://localhost" },
  ];
  names.forEach((name, i) =>
    Object.defineProperty(globalThis, name, {
      configurable: true,
      writable: true,
      value: values[i],
    }),
  );
  const video = {
    srcObject: null,
    async play() {},
    requestVideoFrameCallback() {
      return 1;
    },
    cancelVideoFrameCallback() {},
  } as unknown as HTMLVideoElement;
  return {
    video,
    worker,
    restore() {
      names.forEach((name, i) => {
        if (originals[i])
          Object.defineProperty(globalThis, name, originals[i]!);
        else Reflect.deleteProperty(globalThis, name);
      });
    },
  };
}
function stream() {
  const state = { stops: 0 },
    track = {
      onended: null,
      stop() {
        state.stops++;
      },
    };
  return {
    value: {
      getTracks: () => [track],
      getVideoTracks: () => [track],
    } as unknown as MediaStream,
    state,
  };
}
test("camera permission and missing-device failures have actionable distinct errors", async () => {
  for (const [name, message] of [
    ["NotAllowedError", /permission was denied/],
    ["NotFoundError", /No camera was found/],
    ["NotReadableError", /Close other apps/],
  ] as const) {
    const env = environment(async () => {
      throw new DOMException("test", name);
    });
    try {
      const camera = new CameraService(env.video);
      await assert.rejects(camera.start(), message);
      camera.stop();
    } finally {
      env.restore();
    }
  }
});
test("unsupported WebGPU fails before requesting camera permission", async () => {
  let requests = 0;
  const env = environment(async () => {
    requests++;
    return stream().value;
  }, false);
  try {
    await assert.rejects(
      new CameraService(env.video).start(),
      /WebGPU is required/,
    );
    assert.equal(requests, 0);
  } finally {
    env.restore();
  }
});
test("late permission from a cancelled attempt releases only its own stream", async () => {
  let resolve!: (s: MediaStream) => void,
    calls = 0;
  const pending = new Promise<MediaStream>((r) => (resolve = r)),
    old = stream(),
    current = stream();
  const env = environment(() =>
    ++calls === 1 ? pending : Promise.resolve(current.value),
  );
  const camera = new CameraService(env.video);
  try {
    const first = camera.start().catch((e) => e);
    while (calls === 0) await new Promise((r) => setTimeout(r, 0));
    camera.stop();
    await camera.start();
    resolve(old.value);
    await first;
    assert.equal(old.state.stops, 1);
    assert.equal(current.state.stops, 0);
    assert.equal(camera.active, true);
    camera.stop();
    assert.equal(current.state.stops, 1);
    assert.equal(env.worker.terminated, 2);
  } finally {
    camera.stop();
    env.restore();
  }
});

test("callbacks from a disposed worker cannot fail or unlock its replacement", async () => {
  let errors = 0;
  const env = environment(async () => stream().value);
  const camera = new CameraService(env.video);
  try {
    camera.onError = () => errors++;
    await camera.start();
    const old = env.worker.instances[0];
    camera.stop();
    await camera.start();
    camera.busy = true;
    old.onerror?.();
    old.onmessage?.({
      data: {
        type: "pose",
        landmarks: [],
        timestamp: 0,
        latency: 0,
        tensors: 0,
      },
    });
    assert.equal(errors, 0);
    assert.equal(camera.busy, true);
  } finally {
    camera.stop();
    env.restore();
  }
});
test("late bitmaps from a cancelled session cannot clear a new in-flight frame", async () => {
  let resolveOld!: (image: ImageBitmap) => void,
    resolveNew!: (image: ImageBitmap) => void,
    closed = 0,
    calls = 0;
  const oldBitmap = new Promise<ImageBitmap>((r) => (resolveOld = r)),
    newBitmap = new Promise<ImageBitmap>((r) => (resolveNew = r));
  const original = Object.getOwnPropertyDescriptor(
    globalThis,
    "createImageBitmap",
  );
  Object.defineProperty(globalThis, "createImageBitmap", {
    configurable: true,
    value: () => (++calls === 1 ? oldBitmap : newBitmap),
  });
  const env = environment(async () => stream().value),
    camera = new CameraService(env.video);
  let first: Promise<void> | null = null,
    second: Promise<void> | null = null;
  try {
    await camera.start();
    first = camera.frame(0);
    camera.stop();
    await camera.start();
    second = camera.frame(1);
    resolveOld({
      close() {
        closed++;
      },
    } as ImageBitmap);
    await first;
    assert.equal(camera.busy, true);
    assert.equal(closed, 1);
  } finally {
    resolveNew?.({ close() {} } as ImageBitmap);
    resolveOld?.({ close() {} } as ImageBitmap);
    await Promise.all([first, second]);
    camera.stop();
    env.restore();
    if (original)
      Object.defineProperty(globalThis, "createImageBitmap", original);
    else Reflect.deleteProperty(globalThis, "createImageBitmap");
  }
});

test("camera frames retain capture and video media timestamps for recording review", async () => {
  const original = Object.getOwnPropertyDescriptor(
    globalThis,
    "createImageBitmap",
  );
  Object.defineProperty(globalThis, "createImageBitmap", {
    configurable: true,
    value: async () => ({ close() {} }),
  });
  const env = environment(async () => stream().value);
  const camera = new CameraService(env.video);
  try {
    Object.assign(env.video, { readyState: 2, currentTime: 7.5 });
    await camera.start();
    await camera.frame(1234, 7.25);
    const message = env.worker.instances[0].messages.find(
      (message) => message.type === "frame",
    );
    assert.equal(message?.timestamp, 1234);
    assert.equal(message?.mediaTime, 7.25);
  } finally {
    camera.stop();
    env.restore();
    if (original)
      Object.defineProperty(globalThis, "createImageBitmap", original);
    else Reflect.deleteProperty(globalThis, "createImageBitmap");
  }
});

test("camera joins matching hand and pose frames and discards late mismatched results", async () => {
  const original = Object.getOwnPropertyDescriptor(
    globalThis,
    "createImageBitmap",
  );
  Object.defineProperty(globalThis, "createImageBitmap", {
    configurable: true,
    value: async () => ({ close() {} }),
  });
  const env = environment(async () => stream().value);
  const camera = new CameraService(env.video);
  try {
    Object.assign(env.video, { readyState: 2, currentTime: 1 });
    let received: unknown = null;
    camera.onPose = (packet) => (received = packet);
    await camera.start();
    await camera.frame(1000, 1);
    const [pose, hands] = env.worker.instances;
    pose.onmessage?.({
      data: {
        type: "pose",
        timestamp: 999,
        landmarks: [],
        latency: 1,
        tensors: 180,
      },
    });
    hands.onmessage?.({
      data: { type: "hands", timestamp: 1000, hands: [], handedness: [] },
    });
    assert.equal(received, null);
    assert.equal(camera.busy, true);
    pose.onmessage?.({
      data: {
        type: "pose",
        timestamp: 1000,
        mediaTime: 1,
        landmarks: [],
        latency: 1,
        tensors: 180,
      },
    });
    assert.ok(received);
    assert.equal(camera.busy, false);
    camera.stop();
    assert.equal(env.worker.terminated, 2);
  } finally {
    camera.stop();
    env.restore();
    if (original)
      Object.defineProperty(globalThis, "createImageBitmap", original);
    else Reflect.deleteProperty(globalThis, "createImageBitmap");
  }
});

test("finishing a busy frame immediately consumes the newest unseen media timestamp", async () => {
  const original = Object.getOwnPropertyDescriptor(
    globalThis,
    "createImageBitmap",
  );
  Object.defineProperty(globalThis, "createImageBitmap", {
    configurable: true,
    value: async () => ({ close() {} }),
  });
  const env = environment(async () => stream().value);
  const camera = new CameraService(env.video);
  try {
    Object.assign(env.video, { readyState: 2, currentTime: 1 });
    await camera.start();
    await camera.frame(1000, 1);
    camera.latestFrame = { timestamp: 1060, mediaTime: 1.06 };
    const [pose, hands] = env.worker.instances;
    pose.onmessage?.({
      data: {
        type: "pose",
        timestamp: 1000,
        landmarks: [],
        latency: 1,
        tensors: 180,
      },
    });
    hands.onmessage?.({
      data: { type: "hands", timestamp: 1000, hands: [], handedness: [] },
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    const frames = pose.messages.filter((message) => message.type === "frame");
    assert.deepEqual(
      frames.map((f) => [f.timestamp, f.mediaTime]),
      [
        [1000, 1],
        [1060, 1.06],
      ],
    );
    assert.equal(camera.busy, true);
  } finally {
    camera.stop();
    env.restore();
    if (original)
      Object.defineProperty(globalThis, "createImageBitmap", original);
    else Reflect.deleteProperty(globalThis, "createImageBitmap");
  }
});

test("fast capture is preferred without requiring a 60 fps camera", async () => {
  let requested: MediaStreamConstraints | undefined;
  const env = environment(async (constraints) => {
    requested = constraints;
    return stream().value;
  });
  const camera = new CameraService(env.video);
  try {
    await camera.start();
    const video = requested!.video as MediaTrackConstraints;
    assert.deepEqual(video.frameRate, { ideal: 60, max: 60 });
    assert.equal(requested!.audio, false);
    // No minimum/exact frame rate: ordinary 30 fps devices remain eligible.
    assert.equal(camera.active, true);
  } finally {
    camera.stop();
    env.restore();
  }
});
