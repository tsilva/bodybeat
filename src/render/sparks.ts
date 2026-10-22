import * as THREE from "three";

const BURSTS = 16;
const PARTICLES = 28;
const VERTICES = BURSTS * PARTICLES * 2;
const random = (seed: number) => {
  const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return value - Math.floor(value);
};

/** Initial velocity fans forward along the cut, with depth and a little lift. */
export function sparkVelocity(angle: number, seed: number) {
  const direction = angle + (random(seed) - 0.5) * 2.4;
  const speed = 3.5 + random(seed + 17) * 5;
  return new THREE.Vector3(
    Math.cos(direction) * speed,
    Math.sin(direction) * speed + 0.5,
    0.2 + random(seed + 31) * 3.5,
  );
}

/** Fixed GPU pool: two vertices per streak, no per-frame geometry allocation. */
export class CutSparks {
  object: THREE.LineSegments<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private cursor = 0;
  private serial = 0;
  private expires = -Infinity;
  private clock = -Infinity;
  constructor() {
    const geometry = new THREE.BufferGeometry();
    for (const [name, size] of [
      ["position", 3],
      ["velocity", 3],
      ["tint", 3],
      ["birth", 1],
      ["lifespan", 1],
      ["endpoint", 1],
    ] as const) {
      geometry.setAttribute(
        name,
        new THREE.BufferAttribute(
          new Float32Array(VERTICES * size),
          size,
        ).setUsage(THREE.DynamicDrawUsage),
      );
    }
    const material = new THREE.ShaderMaterial({
      uniforms: {
        ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
        time: { value: 0 },
      },
      vertexShader: `
        uniform float time;
        attribute vec3 velocity;
        attribute vec3 tint;
        attribute float birth;
        attribute float lifespan;
        attribute float endpoint;
        varying vec3 sparkTint;
        varying float sparkAlpha;
        #include <fog_pars_vertex>
        void main() {
          float age = clamp(time - birth, 0.0, lifespan);
          float tailAge = max(0.0, age - (1.0 - endpoint) * 0.026);
          vec3 travel = velocity * tailAge + vec3(0.0, -4.9 * tailAge * tailAge, 0.0);
          vec4 mvPosition = modelViewMatrix * vec4(position + travel, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          sparkTint = tint;
          sparkAlpha = time >= birth && time < birth + lifespan
            ? pow(1.0 - age / max(lifespan, 0.001), 0.7) : 0.0;
          #include <fog_vertex>
        }
      `,
      fragmentShader: `
        varying vec3 sparkTint;
        varying float sparkAlpha;
        #include <fog_pars_fragment>
        void main() {
          gl_FragColor = vec4(sparkTint, sparkAlpha);
          #include <fog_fragment>
          #include <colorspace_fragment>
        }
      `,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
      blending: THREE.AdditiveBlending,
      fog: true,
    });
    this.object = new THREE.LineSegments(geometry, material);
    this.object.frustumCulled = false;
    this.object.renderOrder = 8;
    this.object.layers.enable(1);
    this.clear();
  }
  emit(origin: THREE.Vector3, angle: number, color: number, now: number) {
    if (now < this.clock) this.clear();
    this.clock = now;
    const geometry = this.object.geometry;
    for (let i = 0; i < PARTICLES; i++) {
      const seed = this.serial * PARTICLES + i;
      const velocity = sparkVelocity(angle, seed);
      const life = 0.3 + random(seed + 53) * 0.3;
      for (let endpoint = 0; endpoint < 2; endpoint++) {
        const vertex = (this.cursor * PARTICLES + i) * 2 + endpoint;
        const tint = new THREE.Color(color)
          .lerp(new THREE.Color(0xffffff), endpoint ? 0.75 : 0.25)
          .multiplyScalar(endpoint ? 5 : 3.5);
        geometry
          .getAttribute("position")
          .setXYZ(vertex, origin.x, origin.y, origin.z);
        geometry
          .getAttribute("velocity")
          .setXYZ(vertex, velocity.x, velocity.y, velocity.z);
        geometry.getAttribute("tint").setXYZ(vertex, tint.r, tint.g, tint.b);
        geometry.getAttribute("birth").setX(vertex, now);
        geometry.getAttribute("lifespan").setX(vertex, life);
        geometry.getAttribute("endpoint").setX(vertex, endpoint);
      }
    }
    for (const attribute of Object.values(geometry.attributes))
      attribute.needsUpdate = true;
    this.cursor = (this.cursor + 1) % BURSTS;
    this.serial++;
    this.expires = now + 0.6;
  }
  update(now: number, enabled: boolean) {
    if (!enabled) {
      if (this.expires !== -Infinity) this.clear();
      return;
    }
    if (now < this.clock) this.clear();
    this.clock = now;
    this.object.material.uniforms.time.value = now;
    this.object.visible = now <= this.expires;
  }
  clear() {
    const birth = this.object.geometry.getAttribute("birth");
    (birth.array as Float32Array).fill(-1e6);
    birth.needsUpdate = true;
    this.cursor = 0;
    this.serial = 0;
    this.expires = -Infinity;
    this.clock = -Infinity;
    this.object.visible = false;
  }
}
