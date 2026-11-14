import * as THREE from "three";
import { LineSegments2 } from "three/addons/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import type { Arm, InputSample, Point } from "../core/types.ts";
import { PLAY_SCALE, SABER_MAPPING, wristTracked } from "../core/sabers.ts";
import { saberColor } from "./blocks.ts";

const FRESH_MS = 100;
const FADE_MS = 150;
const SIDES = 8;
const depth = new THREE.Vector3(0, 0, 1);

/** Fixed buffers: a lost observation fades its last shape, never extrapolates it. */
class BodyPart extends LineSegments2 {
  private positions = new Float32Array(1536 * 3);
  private buffer: THREE.InterleavedBuffer;
  private vertexCount = 0;
  private seen = -Infinity;
  private lost = Infinity;
  private strength: number;
  private surfacePositions = new THREE.BufferAttribute(
    new Float32Array(1536 * 3),
    3,
  );
  private surfaceCount = 0;
  private surface: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  constructor(name: string, color: number, strength: number) {
    super(
      new LineSegmentsGeometry(),
      new LineMaterial({
        color: new THREE.Color(color)
          .lerp(new THREE.Color(0xffffff), 0.05)
          .multiplyScalar(2),
        transparent: true,
        opacity: 0,
        depthWrite: false,
        depthTest: false,
        blending: THREE.NormalBlending,
        toneMapped: false,
        worldUnits: true,
        linewidth: strength > 0.5 ? 0.014 : 0.007,
      }),
    );
    this.name = name;
    this.strength = strength;
    this.geometry.setPositions(this.positions);
    this.buffer = (
      this.geometry.getAttribute(
        "instanceStart",
      ) as THREE.InterleavedBufferAttribute
    ).data;
    this.buffer.setUsage(THREE.DynamicDrawUsage);
    this.geometry.instanceCount = 0;
    this.renderOrder = 5;
    this.frustumCulled = false;
    this.visible = false;
    this.surfacePositions.setUsage(THREE.DynamicDrawUsage);
    this.surface = new THREE.Mesh(
      new THREE.BufferGeometry().setAttribute(
        "position",
        this.surfacePositions,
      ),
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
        depthTest: false,
        toneMapped: false,
      }),
    );
    this.surface.geometry.setDrawRange(0, 0);
    this.surface.renderOrder = 4;
    this.surface.frustumCulled = false;
    this.add(this.surface);
  }
  begin(valid: boolean, now: number) {
    if (!valid) {
      this.lost = Math.min(this.lost, now);
      return false;
    }
    this.seen = now;
    this.lost = Infinity;
    this.vertexCount = 0;
    this.surfaceCount = 0;
    return true;
  }
  line(a: THREE.Vector3, b: THREE.Vector3) {
    this.positions.set([a.x, a.y, a.z, b.x, b.y, b.z], this.vertexCount * 3);
    this.vertexCount += 2;
  }
  loop(points: THREE.Vector3[]) {
    points.forEach((p, i) => this.line(p, points[(i + 1) % points.length]));
  }
  skin(rings: THREE.Vector3[][]) {
    for (let n = 1; n < rings.length; n++) {
      for (let i = 0; i < SIDES; i++) {
        const j = (i + 1) % SIDES;
        for (const p of [
          rings[n - 1][i],
          rings[n][i],
          rings[n][j],
          rings[n - 1][i],
          rings[n][j],
          rings[n - 1][j],
        ]) {
          this.surfacePositions.setXYZ(this.surfaceCount++, p.x, p.y, p.z);
        }
      }
    }
  }
  finish() {
    this.geometry.instanceCount = this.vertexCount / 2;
    this.buffer.needsUpdate = true;
    this.surface.geometry.setDrawRange(0, this.surfaceCount);
    this.surfacePositions.needsUpdate = true;
  }
  fade(now: number, reducedMotion: boolean) {
    const lossAt = Math.min(this.seen + FRESH_MS, this.lost);
    const opacity = reducedMotion
      ? now < lossAt
        ? 1
        : 0
      : Math.max(0, Math.min(1, 1 - (now - lossAt) / FADE_MS));
    this.material.opacity = this.strength * opacity;
    this.surface.material.opacity = this.strength * opacity * 0.1;
    this.visible = this.geometry.instanceCount > 0 && opacity > 0;
  }
  reset() {
    this.seen = -Infinity;
    this.lost = Infinity;
    this.visible = false;
    this.geometry.instanceCount = 0;
    this.surface.geometry.setDrawRange(0, 0);
  }
}

const tracked = (p: Point | undefined) => {
  if (!p || p.score < 0.5 || !Number.isFinite(p.score)) return false;
  const x = 0.5 - p.x * SABER_MAPPING.reach;
  const y = SABER_MAPPING.centerY - p.y * SABER_MAPPING.reach;
  return (
    Number.isFinite(x) &&
    Number.isFinite(y) &&
    x >= 0 &&
    x <= 1 &&
    y >= 0 &&
    y <= 1
  );
};
const point = (p: Point) =>
  new THREE.Vector3(p.x * PLAY_SCALE, p.y * PLAY_SCALE + 1.7, 1.3);
const mid = (a: THREE.Vector3, b: THREE.Vector3) =>
  a.clone().add(b).multiplyScalar(0.5);
const ring = (
  center: THREE.Vector3,
  x: THREE.Vector3,
  y: THREE.Vector3,
  rx: number,
  ry: number,
) =>
  Array.from({ length: SIDES }, (_, i) =>
    center
      .clone()
      .addScaledVector(x, Math.cos((i * Math.PI * 2) / SIDES) * rx)
      .addScaledVector(y, Math.sin((i * Math.PI * 2) / SIDES) * ry),
  );

function cage(
  part: BodyPart,
  a: THREE.Vector3,
  b: THREE.Vector3,
  ra: number,
  rb: number,
) {
  const axis = b.clone().sub(a).normalize();
  const across = new THREE.Vector3().crossVectors(axis, depth).normalize();
  const rings = [
    ring(a, across, depth, ra, ra * 0.72),
    ring(b, across, depth, rb, rb * 0.72),
  ];
  rings.forEach((r) => part.loop(r));
  part.skin(rings);
  for (const i of [0, 2, 4, 6]) part.line(rings[0][i], rings[1][i]);
}

function joint(part: BodyPart, p: THREE.Vector3, radius: number) {
  const x = new THREE.Vector3(1, 0, 0),
    y = new THREE.Vector3(0, 1, 0);
  part.loop(ring(p, x, y, radius, radius));
  part.loop(ring(p, x, depth, radius, radius));
  part.loop(ring(p, y, depth, radius, radius));
  part.loop(ring(p, x, y, radius * 0.3, radius * 0.3));
}

/** Decorative wire contours around measured joints, on the sabers' scoring plane. */
export class WireframeBody extends THREE.Group {
  torso = new BodyPart("body-torso", 0xbca0e8, 0.36);
  head = new BodyPart("body-head", 0xbca0e8, 0.4);
  arms = {
    left: new BodyPart("body-left-arm", saberColor("left"), 0.7),
    right: new BodyPart("body-right-arm", saberColor("right"), 0.7),
  };
  constructor() {
    super();
    this.name = "wireframe-body";
    this.add(this.torso, this.head, this.arms.left, this.arms.right);
  }
  input(
    sample: InputSample,
    grips: Partial<Record<Arm, THREE.Vector3>>,
    now: number,
  ) {
    const p = sample.points;
    const shoulders = tracked(p.left_shoulder) && tracked(p.right_shoulder);
    const left = shoulders ? point(p.left_shoulder) : null;
    const right = shoulders ? point(p.right_shoulder) : null;
    const width = left && right ? left.distanceTo(right) : 0;
    const usable = shoulders && width > 0.15 && width < 3.5;
    if (
      this.torso.begin(
        usable && tracked(p.left_hip) && tracked(p.right_hip),
        now,
      )
    ) {
      const hips = [point(p.left_hip), point(p.right_hip)];
      const top = mid(left!, right!),
        bottom = mid(hips[0], hips[1]);
      const across = right!.clone().sub(left!).normalize();
      const collar = ring(top, across, depth, width * 0.5, width * 0.13);
      collar.forEach(
        (p, i) =>
          (p.y -= Math.abs(Math.sin((i * Math.PI * 2) / SIDES)) * width * 0.12),
      );
      const contours = [
        collar,
        ring(
          top.clone().lerp(bottom, 0.25),
          across,
          depth,
          width * 0.46,
          width * 0.16,
        ),
        ring(
          top.clone().lerp(bottom, 0.72),
          across,
          depth,
          width * 0.3,
          width * 0.12,
        ),
        ring(
          bottom,
          across,
          depth,
          hips[0].distanceTo(hips[1]) * 0.5,
          width * 0.14,
        ),
      ];
      // Smooth only the spatial silhouette, never the observed joint motion.
      const curves = Array.from(
        { length: SIDES },
        (_, i) => new THREE.CatmullRomCurve3(contours.map((r) => r[i])),
      );
      const rings = Array.from({ length: 13 }, (_, i) =>
        curves.map((curve) => curve.getPoint(i / 12)),
      );
      for (const i of [0, 4, 9, 12]) this.torso.loop(rings[i]);
      this.torso.skin(rings);
      for (let n = 1; n < rings.length; n++)
        for (const i of [0, 2, 4, 6])
          this.torso.line(rings[n - 1][i], rings[n][i]);
      this.torso.finish();
    }
    if (this.head.begin(usable && tracked(p.nose), now)) {
      const nose = point(p.nose),
        neck = mid(left!, right!);
      const up = nose.clone().sub(neck).normalize();
      const across = right!.clone().sub(left!).normalize();
      const center = neck.clone().addScaledVector(up, width * 0.52);
      const rx = width * 0.22,
        ry = width * 0.29;
      // A sparse faceless helmet: outline, equator, meridian and neck.
      this.head.loop(
        Array.from({ length: 24 }, (_, i) =>
          center
            .clone()
            .addScaledVector(across, Math.cos((i * Math.PI) / 12) * rx)
            .addScaledVector(up, Math.sin((i * Math.PI) / 12) * ry),
        ),
      );
      this.head.loop(ring(center, across, depth, rx, rx * 0.7));
      this.head.loop(ring(center, up, depth, ry, rx * 0.7));
      this.head.skin(
        [-0.95, -0.5, 0, 0.5, 0.95].map((t) =>
          ring(
            center.clone().addScaledVector(up, t * ry),
            across,
            depth,
            rx * Math.sqrt(1 - t * t),
            rx * 0.7 * Math.sqrt(1 - t * t),
          ),
        ),
      );
      const chin = center.clone().addScaledVector(up, -ry);
      for (const sign of [-1, 1]) {
        const base = neck
          .clone()
          .addScaledVector(up, width * 0.1)
          .addScaledVector(across, width * 0.09 * sign);
        this.head.line(
          chin.clone().addScaledVector(across, width * 0.065 * sign),
          base,
        );
        this.head.line(base, sign < 0 ? left! : right!);
      }
      this.head.finish();
    }
    for (const arm of ["left", "right"] as const) {
      const part = this.arms[arm];
      const shoulder = p[`${arm}_shoulder`],
        elbow = p[`${arm}_elbow`];
      if (
        !part.begin(
          tracked(shoulder) &&
            tracked(elbow) &&
            wristTracked(sample, arm) &&
            !!grips[arm],
          now,
        )
      )
        continue;
      const a = point(shoulder),
        b = point(elbow),
        c = grips[arm]!;
      const radius = Math.max(
        0.055,
        Math.min(0.12, width ? width * 0.09 : 0.085),
      );
      cage(part, a, b, radius, radius * 0.74);
      cage(part, b, c, radius * 0.74, radius * 0.45);
      joint(part, a, radius * 0.58);
      joint(part, b, radius * 0.6);
      joint(part, c, radius * 0.45);
      part.finish();
    }
  }
  update(now: number, reducedMotion = false) {
    for (const part of [this.torso, this.head, this.arms.left, this.arms.right])
      part.fade(now, reducedMotion);
  }
  reset() {
    for (const part of [this.torso, this.head, this.arms.left, this.arms.right])
      part.reset();
  }
}
