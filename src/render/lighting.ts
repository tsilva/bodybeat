import * as THREE from "three";

// Shared by the welcome scene, preview, practice, and scored gameplay.
export const ARENA = {
  background: 0x030610,
  left: 0xf51d43,
  right: 0x1678ff,
  ambient: 0xa8c2ff,
  ambientIntensity: 0.22,
  fillIntensity: 18,
  beat: 0x438dff,
  beatIntensity: 12,
} as const;

/** Keep musical feedback inside the dark stage's lighting range. */
export function arenaLighting(now: number, hitTime: number, reduced: boolean) {
  const age = now - hitTime;
  const pulse = reduced || age < 0 ? 0 : Math.max(0, 1 - age * 4);
  const drop = !reduced && ((now >= 32 && now < 48) || (now >= 56 && now < 68));
  return {
    intensity: ARENA.beatIntensity + (drop ? 1.8 : 0) + pulse * 2,
    pulse,
  };
}

/** A feathered local halo with optional HDR radiance for the bloom pass. */
export function neonGlow(color: number, opacity: number, radiance = 1) {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      glowColor: { value: new THREE.Color(color).multiplyScalar(radiance) },
      glowOpacity: { value: opacity },
    },
    vertexShader: `
      varying vec3 glowNormal;
      varying vec3 glowView;
      #include <fog_pars_vertex>
      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        glowNormal = normalize(normalMatrix * normal);
        glowView = -mvPosition.xyz;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: `
      uniform vec3 glowColor;
      uniform float glowOpacity;
      varying vec3 glowNormal;
      varying vec3 glowView;
      #include <fog_pars_fragment>
      void main() {
        float facing = abs(dot(normalize(glowNormal), normalize(glowView)));
        float feather = smoothstep(0.0, 0.85, facing);
        gl_FragColor = vec4(glowColor, glowOpacity * feather * feather);
        #include <fog_fragment>
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
    fog: true,
  });
}
