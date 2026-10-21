import type { Calibration, InputSample, Landmark } from "./types.ts";
import { assessFraming } from "./framing.ts";
import { REQUIRED } from "./input.ts";

export const CALIBRATION_HOLD_MS = 2000;
export const CALIBRATION_STEPS = [
  {
    title: "Show your upper body.",
    text: "Whole head, hips and both hands in the picture. Your legs and feet can stay out.",
    cue: "Face the camera with your arms relaxed. Follow the framing guide.",
    pose: "neutral",
  },
  {
    title: "Open both arms.",
    text: "Make a comfortable T, with your hands at shoulder height.",
    cue: "No stretching. Hold where it feels easy.",
    pose: "open",
  },
  {
    title: "Lean a little left.",
    text: "Keep your feet planted. Move your upper body gently to your left.",
    cue: "A small lean is enough.",
    pose: "left",
  },
  {
    title: "Now lean right.",
    text: "Move through the middle, then gently lean to your right.",
    cue: "Keep your feet planted.",
    pose: "right",
  },
  {
    title: "Raise your left hand.",
    text: "Return to the middle. Lift your left hand above your shoulder.",
    cue: "Leave your right hand down. Left is lime.",
    pose: "left-arm",
  },
  {
    title: "Switch to your right hand.",
    text: "Lower your left hand. Lift your right hand above your shoulder.",
    cue: "Right is lilac. Your camera acts like a mirror.",
    pose: "right-arm",
  },
  {
    title: "Ready. Arms down.",
    text: "Return to the middle and relax both arms. Your song starts next.",
    cue: "Stay here. A three-second count-in comes before the music.",
    pose: "neutral",
  },
] as const;

/** Holds are driven only by consecutive fresh pose packets, never wall-clock timers. */
export class CalibrationGuide {
  step = 0;
  progress = 0;
  captured = false;
  complete = false;
  frames: Landmark[][] = [];
  lastAt: number | null = null;
  heldMs = 0;
  capturedAt = 0;
  anchor: Landmark[] | null = null;
  resetHold() {
    this.progress = 0;
    this.heldMs = 0;
    this.frames = [];
    this.anchor = null;
    this.lastAt = null;
  }
  matches(s: InputSample, raw: Landmark[], c: Calibration, aspect = 4 / 3) {
    if (!assessFraming(raw, this.step, aspect).ready) return false;
    if (
      !s.valid ||
      !REQUIRED.every((n) => {
        const p = raw.find((p) => p.name === n);
        return p && p.x > 0.025 && p.x < 0.975 && p.y > 0.025 && p.y < 0.975;
      })
    )
      return false;
    const p = s.points,
      l = p.left_wrist,
      r = p.right_wrist,
      ls = p.left_shoulder,
      rs = p.right_shoulder;
    const down = l.y < ls.y - 0.12 && r.y < rs.y - 0.12;
    switch (this.step) {
      case 0:
        return (
          down &&
          raw
            .filter(
              (p) => p.name.endsWith("shoulder") || p.name.endsWith("hip"),
            )
            .every((p) => p.x > 0.15 && p.x < 0.85) &&
          Math.abs(ls.x - rs.x) * c.reach >= 0.07
        );
      case 1:
        return (
          l.x < ls.x - 0.2 &&
          r.x > rs.x + 0.2 &&
          Math.abs(l.y - ls.y) < 0.24 &&
          Math.abs(r.y - rs.y) < 0.24
        );
      case 2:
        return s.torsoX < -0.1;
      case 3:
        return s.torsoX > 0.1;
      case 4:
        return (
          Math.abs(s.torsoX) < 0.22 && l.y > ls.y + 0.18 && r.y < rs.y - 0.08
        );
      case 5:
        return (
          Math.abs(s.torsoX) < 0.22 && r.y > rs.y + 0.18 && l.y < ls.y - 0.08
        );
      default:
        return down && Math.abs(s.torsoX) < 0.18;
    }
  }
  update(
    s: InputSample,
    raw: Landmark[],
    c: Calibration,
    now: number,
    suspended = false,
    aspect = 4 / 3,
  ): { step: number; frames: Landmark[][] } | null {
    if (this.complete) return null;
    if (suspended) {
      this.resetHold();
      return null;
    }
    if (!s.valid || !assessFraming(raw, this.step, aspect).ready) {
      this.captured = false;
      this.resetHold();
      return null;
    }
    if (this.captured) {
      // Show a clear confirmation before asking for the next movement.
      if (now - this.capturedAt >= 900) {
        this.captured = false;
        this.step++;
        this.resetHold();
        if (this.step === CALIBRATION_STEPS.length) this.complete = true;
      }
      return null;
    }
    const gap = this.lastAt === null ? 0 : now - this.lastAt;
    if (!this.matches(s, raw, c, aspect) || gap < 0 || gap > 250) {
      this.resetHold();
      return null;
    }
    // Reject drifting holds, while tolerating normal landmark jitter.
    if (
      this.anchor &&
      REQUIRED.some((n) => {
        const a = this.anchor!.find((p) => p.name === n)!,
          b = raw.find((p) => p.name === n)!;
        return (
          Math.hypot(a.x - b.x, a.y - b.y) >
          Math.max(0.035, c.shoulderWidth * 0.25)
        );
      })
    )
      this.resetHold();
    if (!this.anchor) this.anchor = raw;
    else this.heldMs += gap;
    this.lastAt = now;
    this.frames.push(raw);
    this.progress = Math.min(1, this.heldMs / CALIBRATION_HOLD_MS);
    if (this.progress < 1 || this.frames.length < 15) return null;
    this.captured = true;
    this.capturedAt = now;
    return { step: this.step, frames: this.frames };
  }
}
