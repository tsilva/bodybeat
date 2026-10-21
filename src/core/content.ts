import type { Beatmap, Difficulty, Track } from "./types.ts";
function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`Invalid content: ${message}`);
}
const finite = (v: unknown) => typeof v === "number" && Number.isFinite(v);
const hash = (v: unknown) => typeof v === "string" && /^[a-f0-9]{64}$/.test(v);
export function validateTrack(value: unknown): Track {
  const t = value as Track;
  assert(t && t.schemaVersion === 1, "unsupported manifest schema");
  assert(
    typeof t.id === "string" &&
      typeof t.title === "string" &&
      typeof t.version === "string",
    "track identity",
  );
  assert(finite(t.duration) && t.duration > 0 && t.duration <= 600, "duration");
  assert(finite(t.bpm) && t.bpm > 0, "BPM");
  assert(hash(t.audioSha256), "audio fingerprint");
  assert(
    typeof t.audio === "string" &&
      typeof t.artwork === "string" &&
      t.maps &&
      typeof t.maps.easy === "string" &&
      typeof t.maps.normal === "string",
    "asset paths",
  );
  assert(
    Array.isArray(t.sections) &&
      t.sections.every(
        (s, i) =>
          finite(s.time) &&
          s.time >= 0 &&
          s.time < t.duration &&
          typeof s.name === "string" &&
          (i === 0 || s.time > t.sections[i - 1].time),
      ),
    "sections",
  );
  return t;
}
export function validateMap(
  value: unknown,
  track: Track,
  difficulty: Difficulty,
): Beatmap {
  const m = value as Beatmap;
  assert(m && m.schemaVersion === 1, "unsupported map schema");
  assert(
    m.trackId === track.id && m.trackVersion === track.version,
    "track version mismatch",
  );
  assert(m.audioSha256 === track.audioSha256, "audio fingerprint mismatch");
  assert(m.difficulty === difficulty, "difficulty mismatch");
  assert(Array.isArray(m.events) && m.events.length > 0, "empty events");
  assert(
    m.controlMode === undefined || m.controlMode === "sabers-v1",
    "control mode",
  );
  const ids = new Set<string>();
  let last = -1;
  for (const e of m.events) {
    assert(
      e && typeof e.id === "string" && e.id.length > 0 && !ids.has(e.id),
      "duplicate or missing event ID",
    );
    ids.add(e.id);
    assert(
      finite(e.time) &&
        e.time >= 0 &&
        e.time < track.duration &&
        e.time >= last,
      "event time or order",
    );
    last = e.time;
    assert(["sweep", "pose", "lean"].includes(e.mechanic), "mechanic");
    if (m.controlMode === "sabers-v1")
      assert(e.mechanic === "sweep", "saber maps must contain only slices");
    assert(
      e.target &&
        finite(e.target.x) &&
        finite(e.target.y) &&
        finite(e.target.radius) &&
        Math.abs(e.target.x) <= 1 &&
        Math.abs(e.target.y) <= 1 &&
        e.target.radius > 0.03 &&
        e.target.radius <= 0.6,
      "target region",
    );
    if (e.mechanic === "sweep")
      assert(
        ["left", "right"].includes(e.arm ?? "") &&
          Array.isArray(e.direction) &&
          e.direction.length === 2 &&
          e.direction.every(finite) &&
          Math.hypot(...e.direction) > 0,
        "sweep arm or direction",
      );
    if (e.mechanic === "pose")
      assert(
        ["open", "v", "diagonal"].includes(e.pose ?? "") &&
          (e.pose !== "diagonal" || ["left", "right"].includes(e.side ?? "")),
        "pose family or side",
      );
    if (e.mechanic === "lean")
      assert(["left", "right"].includes(e.side ?? ""), "lean side");
    if (e.duration !== undefined)
      assert(
        finite(e.duration) &&
          e.duration >= 0 &&
          e.duration <= 2 &&
          e.time + e.duration <= track.duration,
        "duration",
      );
  }
  return m;
}
export async function sha256(buffer: ArrayBuffer) {
  return Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", buffer)),
  )
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
export async function loadPackage(difficulty: Difficulty) {
  const base = "/content/neon-pulse/";
  const read = async (path: string) => {
    const r = await fetch(path);
    if (!r.ok) throw new Error(`Could not load ${path} (${r.status})`);
    return r;
  };
  const track = validateTrack(
    await (await read(base + "manifest.json")).json(),
  );
  const [map, audio] = await Promise.all([
    (await read(base + track.maps[difficulty])).json(),
    (await read(base + track.audio)).arrayBuffer(),
  ]);
  if ((await sha256(audio)) !== track.audioSha256)
    throw new Error(
      "Audio fingerprint mismatch. Rebuild maps for this audio version.",
    );
  return { track, map: validateMap(map, track, difficulty), audio };
}
