import * as THREE from "three";
import type {
  Beatmap,
  GameEvent,
  InputSample,
  Settings,
} from "../core/types.ts";
import {
  SABER_LENGTH,
  PLAY_SCALE,
  bladeTip,
  wristTracked,
} from "../core/sabers.ts";
import type { GameEngine } from "../core/engine.ts";
import { ARENA, arenaLighting, neonGlow } from "./lighting.ts";
import {
  createBlock,
  splitBlock,
  LEFT_COLOR,
  RIGHT_COLOR,
  saberColor,
} from "./blocks.ts";
export class StageRenderer {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
  root: HTMLElement;
  resize: ResizeObserver;
  targets = new Map<string, THREE.Group>();
  map: Beatmap | null = null;
  skeleton: THREE.LineSegments;
  sabers: THREE.Group[] = [];
  lastInput = [0, 0];
  trails: THREE.Mesh[] = [];
  glows: THREE.Mesh[] = [];
  history: { base: THREE.Vector3; tip: THREE.Vector3; time: number }[][] = [
    [],
    [],
  ];
  lastSample: InputSample | null = null;
  cutAngles = [0, 0];
  settings: Settings;
  ring: THREE.Mesh;
  halo: THREE.Mesh;
  beatLight: THREE.PointLight;
  hitTime = -10;
  frameTimes: number[] = [];
  lastFrame = 0;
  feedback: {
    object: THREE.Group;
    start: number;
    kind: string;
    direction: [number, number];
  }[] = [];
  constructor(root: HTMLElement, settings: Settings) {
    this.root = root;
    this.settings = settings;
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
    this.renderer.localClippingEnabled = true;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.toneMappingExposure = 1;
    this.renderer.setClearColor(ARENA.background, 0);
    root.appendChild(this.renderer.domElement);
    this.scene.fog = new THREE.FogExp2(ARENA.background, 0.024);
    this.camera.position.set(0, 2.7, 7.2);
    this.camera.lookAt(0, 2.2, -9);
    this.scene.add(
      new THREE.AmbientLight(ARENA.ambient, ARENA.ambientIntensity),
    );
    this.beatLight = new THREE.PointLight(ARENA.beat, ARENA.beatIntensity, 30);
    this.beatLight.position.set(0, 4, -6);
    this.scene.add(this.beatLight);
    for (const side of [-1, 1]) {
      const light = new THREE.PointLight(
        side < 0 ? LEFT_COLOR : RIGHT_COLOR,
        ARENA.fillIntensity,
        22,
      );
      light.position.set(side * 4, 2.5, -2);
      this.scene.add(light);
    }
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(10, 52),
      new THREE.MeshStandardMaterial({
        color: 0x060a13,
        roughness: 0.24,
        metalness: 0.8,
      }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, -0.6, -19);
    this.scene.add(floor);
    const grid = new THREE.GridHelper(50, 20, 0x173154, 0x0c1525);
    grid.position.set(0, -0.59, -19);
    grid.scale.x = 0.2;
    this.scene.add(grid);
    // Layer a narrow luminous core and a translucent spill around each rail.
    const rail = (
      from: THREE.Vector3,
      to: THREE.Vector3,
      color: number,
      intensity = 1,
    ) => {
      const direction = to.clone().sub(from);
      const group = new THREE.Group();
      for (const [radius, opacity] of [
        [0.018, intensity],
        [0.065, intensity * 0.12],
      ]) {
        const glow = radius > 0.02;
        const mesh = new THREE.Mesh(
          new THREE.CylinderGeometry(
            radius,
            radius,
            direction.length(),
            glow ? 12 : 4,
          ),
          glow
            ? neonGlow(color, opacity)
            : new THREE.MeshBasicMaterial({
                color,
                transparent: true,
                opacity,
                blending: THREE.AdditiveBlending,
                depthWrite: false,
                toneMapped: false,
              }),
        );
        if (glow) this.glows.push(mesh);
        group.add(mesh);
      }
      group.position.copy(from).add(to).multiplyScalar(0.5);
      group.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        direction.normalize(),
      );
      this.scene.add(group);
    };
    for (const side of [-1, 1]) {
      const color = side < 0 ? LEFT_COLOR : RIGHT_COLOR;
      rail(
        new THREE.Vector3(side * 3.45, -0.48, 3),
        new THREE.Vector3(side * 3.45, -0.48, -43),
        color,
      );
      rail(
        new THREE.Vector3(side * 4.9, -0.52, 3),
        new THREE.Vector3(side * 4.9, -0.52, -43),
        color,
        0.4,
      );
      for (let i = 0; i < 6; i++) {
        const z = -5 - i * 6;
        const foot = new THREE.Vector3(side * 5.1, -0.55, z);
        const shoulder = new THREE.Vector3(side * 6.4, 5.8, z);
        const crown = new THREE.Vector3(0, 8.4, z);
        rail(foot, shoulder, color, 0.8 - i * 0.08);
        rail(shoulder, crown, color, 0.65 - i * 0.07);
      }
      for (let i = 0; i < 3; i++) {
        rail(
          new THREE.Vector3(side * (5.2 + i * 0.5), -0.4, -3 - i * 9),
          new THREE.Vector3(side * (3.7 + i * 0.4), 7, -13 - i * 9),
          i % 2 ? 0x8e49ff : color,
          0.55,
        );
      }
    }
    this.ring = new THREE.Mesh(
      new THREE.TorusGeometry(3.5, 0.025, 4, 4),
      new THREE.MeshBasicMaterial({
        color: 0x7d68ff,
        transparent: true,
        opacity: 0.6,
      }),
    );
    this.ring.position.set(0, 3, -32);
    this.ring.rotation.z = Math.PI / 4;
    this.scene.add(this.ring);
    this.halo = new THREE.Mesh(
      new THREE.PlaneGeometry(4.8, 4.8),
      new THREE.MeshBasicMaterial({
        color: 0x332488,
        transparent: true,
        opacity: 0.04,
        depthWrite: false,
      }),
    );
    this.halo.position.set(0, 3, -32.1);
    this.scene.add(this.halo);
    const hit = new THREE.Mesh(
      new THREE.BoxGeometry(6.9, 0.018, 0.05),
      new THREE.MeshBasicMaterial({ color: 0xa3d7ff }),
    );
    hit.position.set(0, -0.45, 1.3);
    this.scene.add(hit);
    const particlePositions = new Float32Array(180 * 3);
    for (let i = 0; i < 180; i++) {
      particlePositions[i * 3] = Math.sin(i * 127.1) * 17;
      particlePositions[i * 3 + 1] = Math.abs(Math.cos(i * 31.7)) * 10;
      particlePositions[i * 3 + 2] = -2 - Math.abs(Math.sin(i * 19.3)) * 38;
    }
    this.scene.add(
      new THREE.Points(
        new THREE.BufferGeometry().setAttribute(
          "position",
          new THREE.BufferAttribute(particlePositions, 3),
        ),
        new THREE.PointsMaterial({
          color: 0x7eb5ff,
          size: 0.025,
          transparent: true,
          opacity: 0.6,
        }),
      ),
    );
    this.skeleton = new THREE.LineSegments(
      new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({
        color: 0xc8b7dc,
        transparent: true,
        opacity: 0.22,
      }),
    );
    this.scene.add(this.skeleton);
    this.skeleton.visible = false;
    for (let i = 0; i < 2; i++) {
      const saber = new THREE.Group(),
        color = i ? RIGHT_COLOR : LEFT_COLOR;
      const length = SABER_LENGTH * PLAY_SCALE;
      const glow = new THREE.Mesh(
        new THREE.CylinderGeometry(0.065, 0.065, length, 12),
        neonGlow(color, 0.72),
      );
      glow.material.depthTest = false;
      this.glows.push(glow);
      glow.position.y = length / 2;
      const core = new THREE.Mesh(
        new THREE.CylinderGeometry(0.028, 0.028, length, 12),
        new THREE.MeshBasicMaterial({ color: 0xf4faff, depthTest: false }),
      );
      core.position.y = length / 2;
      const hilt = new THREE.Mesh(
        new THREE.CylinderGeometry(0.055, 0.065, 0.25, 12),
        new THREE.MeshStandardMaterial({
          color: 0x4d475b,
          metalness: 0.85,
          roughness: 0.3,
        }),
      );
      hilt.position.y = -0.125;
      const guard = new THREE.Mesh(
        new THREE.BoxGeometry(0.19, 0.045, 0.12),
        new THREE.MeshBasicMaterial({ color }),
      );
      saber.add(glow, core, hilt, guard);
      saber.children.forEach((part) => (part.renderOrder = 10));
      saber.visible = false;
      this.scene.add(saber);
      this.sabers.push(saber);
      const trail = new THREE.Mesh(
        new THREE.BufferGeometry(),
        new THREE.MeshBasicMaterial({
          color: i ? RIGHT_COLOR : LEFT_COLOR,
          transparent: true,
          opacity: 0.28,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          depthTest: false,
          vertexColors: true,
        }),
      );
      trail.renderOrder = 9;
      this.scene.add(trail);
      this.trails.push(trail);
    }
    this.resize = new ResizeObserver(() => this.size());
    this.resize.observe(root);
    this.size();
    this.ghost();
    this.decorate();
  }
  decorate() {
    const decoration = [
      { arm: "left", x: -0.5, z: -2, direction: [0, -1] },
      { arm: "right", x: 0.48, z: -5, direction: [0, -1] },
      { arm: "left", x: -0.22, z: -11, direction: [1, 0.65] },
      { arm: "right", x: 0.42, z: -17, direction: [-1, 0] },
      { arm: "left", x: -0.48, z: -23, direction: [0, -1] },
    ] as const;
    decoration.forEach((cue, i) => {
      const e: GameEvent = {
        id: `ambient-${i}`,
        time: 0,
        mechanic: "sweep",
        arm: cue.arm,
        target: { x: cue.x, y: 0.4, radius: 0.2 },
        direction: [...cue.direction],
      };
      this.target(e).position.copy(this.point(cue.x, 0.4, cue.z));
    });
  }
  reset() {
    for (const object of this.targets.values()) {
      this.scene.remove(object);
      this.disposeObject(object);
    }
    this.targets.clear();
    this.map = null;
    for (const fx of this.feedback) {
      this.scene.remove(fx.object);
      this.disposeObject(fx.object);
    }
    this.feedback = [];
    this.sabers.forEach((w) => (w.visible = false));
    this.lastInput = [0, 0];
    this.lastSample = null;
    this.history = [[], []];
    this.trails.forEach((t) => {
      t.geometry.dispose();
      t.geometry = new THREE.BufferGeometry();
    });
    this.ghost();
    this.decorate();
  }
  size() {
    const w = this.root.clientWidth,
      h = this.root.clientHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
  point(x: number, y: number, z = 1.3) {
    return new THREE.Vector3(x * PLAY_SCALE, y * PLAY_SCALE + 1.7, z);
  }
  ghost() {
    const p = {
      left_shoulder: { x: -0.22, y: 0.25 },
      right_shoulder: { x: 0.22, y: 0.25 },
      left_elbow: { x: -0.42, y: 0 },
      right_elbow: { x: 0.42, y: 0 },
      left_wrist: { x: -0.65, y: 0.18 },
      right_wrist: { x: 0.65, y: 0.18 },
      left_hip: { x: -0.16, y: -0.4 },
      right_hip: { x: 0.16, y: -0.4 },
    };
    this.drawSkeleton(p);
  }
  drawSkeleton(points: Record<string, { x: number; y: number }>) {
    const edges = [
      ["left_wrist", "left_elbow"],
      ["left_elbow", "left_shoulder"],
      ["left_shoulder", "right_shoulder"],
      ["right_shoulder", "right_elbow"],
      ["right_elbow", "right_wrist"],
      ["left_shoulder", "left_hip"],
      ["right_shoulder", "right_hip"],
      ["left_hip", "right_hip"],
    ];
    const coords: number[] = [];
    for (const [a, b] of edges)
      if (points[a] && points[b])
        coords.push(
          ...this.point(points[a].x, points[a].y).toArray(),
          ...this.point(points[b].x, points[b].y).toArray(),
        );
    this.skeleton.geometry.dispose();
    this.skeleton.geometry = new THREE.BufferGeometry().setAttribute(
      "position",
      new THREE.Float32BufferAttribute(coords, 3),
    );
  }
  input(sample: InputSample) {
    (["left", "right"] as const).forEach((side, i) => {
      const p = sample.points[`${side}_wrist`];
      const valid = !!p && wristTracked(sample, side);
      this.sabers[i].visible = valid;
      this.trails[i].visible = valid;
      if (!valid) {
        this.history[i] = [];
        return;
      }
      this.lastInput[i] = performance.now();
      // Use the scoring position directly: the visible blade and hit geometry agree.
      const base = this.point(p.x, p.y),
        t = bladeTip(sample, side);
      const tip = this.point(t.x, t.y),
        direction = tip.clone().sub(base);
      this.sabers[i].position.copy(base);
      this.sabers[i].quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        direction.clone().normalize(),
      );
      this.sabers[i].scale.y = direction.length() / (SABER_LENGTH * PLAY_SCALE);
      const prior = this.lastSample?.points[`${side}_wrist`];
      const continuous =
        this.lastSample &&
        sample.time > this.lastSample.time &&
        sample.time - this.lastSample.time <= 0.18 &&
        wristTracked(this.lastSample, side);
      if (!continuous) this.history[i] = [];
      else if (prior && Math.hypot(p.x - prior.x, p.y - prior.y) > 0.006)
        this.cutAngles[i] = Math.atan2(p.y - prior.y, p.x - prior.x);
      const history = this.history[i];
      history.push({ base, tip, time: performance.now() });
      this.history[i] = history
        .filter((v) => performance.now() - v.time < 130)
        .slice(-8);
    });
    this.lastSample = sample;
  }
  drawTrails(now: number) {
    for (let i = 0; i < 2; i++) {
      const history = (this.history[i] = this.history[i].filter(
        (v) => now - v.time < 130,
      ));
      const positions: number[] = [],
        colors: number[] = [];
      if (!this.settings.reducedMotion && !this.settings.reducedEffects)
        for (let j = 1; j < history.length; j++) {
          const a = history[j - 1],
            b = history[j];
          for (const [point, time] of [
            [a.base, a.time],
            [a.tip, a.time],
            [b.tip, b.time],
            [a.base, a.time],
            [b.tip, b.time],
            [b.base, b.time],
          ] as const) {
            positions.push(...point.toArray());
            const intensity = Math.max(0, 1 - (now - time) / 130);
            colors.push(intensity, intensity, intensity);
          }
        }
      this.trails[i].geometry.dispose();
      this.trails[i].geometry = new THREE.BufferGeometry()
        .setAttribute(
          "position",
          new THREE.Float32BufferAttribute(positions, 3),
        )
        .setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    }
  }
  load(map: Beatmap) {
    for (const target of this.targets.values()) {
      this.scene.remove(target);
      this.disposeObject(target);
    }
    this.targets.clear();
    this.map = map;
  }
  texture(text: string, color: string) {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext("2d")!;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `bold ${text.length > 2 ? 48 : 152}px Arial`;
    ctx.fillStyle = color;
    ctx.fillText(text, 128, 134);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }
  target(e: GameEvent) {
    const group = new THREE.Group();
    const color =
      e.arm === "left"
        ? LEFT_COLOR
        : e.arm === "right"
          ? RIGHT_COLOR
          : 0xe5d3fa;
    if (e.mechanic === "sweep") {
      const block = createBlock(e);
      this.scene.add(block);
      this.targets.set(e.id, block);
      return block;
    } else {
      const geo =
        e.mechanic === "pose"
          ? new THREE.TorusGeometry(1.45, 0.055, 8, 64)
          : new THREE.BoxGeometry(1.35, 3, 0.08);
      const outline = new THREE.Mesh(
        geo,
        new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity: 0.7,
          wireframe: e.mechanic === "lean",
        }),
      );
      group.add(outline);
      const label = new THREE.Mesh(
        new THREE.PlaneGeometry(2.2, 2.2),
        new THREE.MeshBasicMaterial({
          map: this.texture(
            e.mechanic === "pose"
              ? e.pose === "open"
                ? "—●—"
                : e.pose === "v"
                  ? "╲●╱"
                  : e.side === "left"
                    ? "↖●"
                    : "●↗"
              : e.side === "left"
                ? "←"
                : "→",
            "#e7d3ff",
          ),
          transparent: true,
        }),
      );
      label.position.z = 0.1;
      group.add(label);
    }
    this.scene.add(group);
    this.targets.set(e.id, group);
    return group;
  }
  hit(e: GameEvent, now: number) {
    this.hitTime = now;
    if (this.settings.reducedEffects) return;
    let group = new THREE.Group();
    const color = saberColor(e.arm);
    let angle = Math.atan2(e.direction?.[1] ?? 0, e.direction?.[0] ?? 1);
    if (e.mechanic === "sweep") {
      angle = this.cutAngles[e.arm === "left" ? 0 : 1];
      const block = this.targets.get(e.id);
      if (!block) return;
      group = splitBlock(block, angle);
      group.position.copy(block.position);
      block.visible = false;
    } else {
      const wave = new THREE.Mesh(
        new THREE.TorusGeometry(
          e.mechanic === "pose" ? 0.7 : 0.4,
          0.045,
          6,
          64,
        ),
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8 }),
      );
      group.add(wave);
      group.position.copy(this.point(e.target.x, e.target.y, 1.35));
    }
    this.scene.add(group);
    this.feedback.push({
      object: group,
      start: now,
      kind: e.mechanic,
      direction: [Math.cos(angle), Math.sin(angle)],
    });
  }
  render(
    now: number,
    engine: GameEngine | null,
    active: boolean,
    practice = false,
  ) {
    const perf = performance.now();
    if (this.lastFrame) {
      this.frameTimes.push(perf - this.lastFrame);
      if (this.frameTimes.length > 240) this.frameTimes.shift();
    }
    this.lastFrame = perf;
    this.drawTrails(perf);
    this.sabers.forEach((s, i) => {
      if (perf - this.lastInput[i] > 250) {
        s.visible = false;
        this.trails[i].visible = false;
        this.history[i] = [];
      }
    });
    const lighting = arenaLighting(
      now,
      this.hitTime,
      this.settings.reducedEffects,
    );
    const pulse = lighting.pulse;
    this.beatLight.intensity = lighting.intensity;
    this.glows.forEach(
      (glow) => (glow.visible = !this.settings.reducedEffects),
    );
    this.halo.scale.setScalar(1 + pulse * 0.1);
    (this.halo.material as THREE.MeshBasicMaterial).opacity =
      0.035 + pulse * 0.09;
    if (this.map)
      for (const e of this.map.events) {
        const dt = practice ? 0 : e.time - now;
        let target = this.targets.get(e.id);
        if (
          dt > 3.8 ||
          dt < (e.mechanic === "sweep" ? -0.22 : -0.8) ||
          engine?.resolved.has(e.id)
        ) {
          if (target) target.visible = false;
          continue;
        }
        target ??= this.target(e);
        target.visible = true;
        // The note's front face meets the saber plane at its scheduled beat.
        const depth = e.mechanic === "sweep" ? e.target.radius * PLAY_SCALE : 0;
        target.position.copy(
          this.point(e.target.x, e.target.y, 1.3 - depth - dt * 8),
        );
        if (e.mechanic === "pose") {
          target.position.x = 0;
          target.position.y = 2.1;
        }
        if (e.mechanic === "lean") target.position.y = 1.5;
        target.scale.setScalar(
          e.mechanic === "sweep" ? 1 : dt < 0 ? Math.max(0.1, 1 + dt) : 1,
        );
      }
    if (!active && !this.map) {
      this.ring.rotation.z = this.settings.reducedMotion
        ? Math.PI / 4
        : Math.PI / 4 + Math.sin(now * 0.12) * 0.025;
    }
    for (let i = this.feedback.length - 1; i >= 0; i--) {
      const fx = this.feedback[i],
        age = now - fx.start,
        life = fx.kind === "pose" ? 0.55 : 0.45;
      if (age > life || age < 0) {
        this.scene.remove(fx.object);
        this.disposeObject(fx.object);
        this.feedback.splice(i, 1);
        continue;
      }
      fx.object.children.forEach((child) => {
        const opacity = Math.max(0, 1 - age / life);
        child.traverse((o) => {
          if (o instanceof THREE.Mesh)
            (o.material as THREE.MeshBasicMaterial).opacity = opacity;
        });
        if (fx.kind === "sweep" && !this.settings.reducedMotion) {
          const side = child.userData.side as number;
          child.position.set(
            -fx.direction[1] * side * age * 2,
            fx.direction[0] * side * age * 2 - age * age * 5,
            age * 1.4,
          );
          child.rotation.z = side * age * 1.3;
          child.rotation.x = side * age;
        } else if (!this.settings.reducedMotion)
          child.scale.setScalar(1 + age * 4);
        if (fx.kind === "sweep") {
          child.updateWorldMatrix(true, true);
          const cutPlane = child.userData.cutPlane as THREE.Plane;
          cutPlane.setFromNormalAndCoplanarPoint(
            child.userData.localNormal,
            new THREE.Vector3(),
          );
          cutPlane.applyMatrix4(child.matrixWorld);
          const cap = child.children[1] as THREE.Mesh<
            THREE.PlaneGeometry,
            THREE.MeshBasicMaterial
          >;
          cap.material.clippingPlanes?.forEach((p, j) => {
            p.set(cap.userData.clipNormals[j], cap.userData.clipWidth);
            p.applyMatrix4(child.matrixWorld);
          });
        }
      });
    }
    this.renderer.render(this.scene, this.camera);
  }
  disposeObject(root: THREE.Object3D) {
    root.traverse((o) => {
      if (
        o instanceof THREE.Mesh ||
        o instanceof THREE.Line ||
        o instanceof THREE.Points
      ) {
        o.geometry?.dispose();
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
          if ("map" in m) (m.map as THREE.Texture | null)?.dispose();
          m.dispose();
        }
      }
    });
  }
  dispose() {
    this.resize.disconnect();
    this.disposeObject(this.scene);
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}
