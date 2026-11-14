import * as THREE from "three";
import { Reflector } from "three/addons/objects/Reflector.js";

/** A softened HDR reflection of luminous objects, above the shaded base floor. */
export function createFloorReflection() {
  const reflection = new Reflector(new THREE.PlaneGeometry(10, 52), {
    textureWidth: 512,
    textureHeight: 256,
    multisample: 0,
    clipBias: 0.003,
    color: 0xe3efff,
    shader: {
      uniforms: {
        tDiffuse: { value: null },
        textureMatrix: { value: new THREE.Matrix4() },
        color: { value: new THREE.Color() },
        texel: { value: new THREE.Vector2(1 / 512, 1 / 256) },
      },
      vertexShader: `
        uniform mat4 textureMatrix;
        varying vec4 reflectionUV;
        varying vec3 floorPosition;
        void main() {
          reflectionUV = textureMatrix * vec4(position, 1.0);
          floorPosition = (modelMatrix * vec4(position, 1.0)).xyz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform sampler2D tDiffuse;
        uniform vec3 color;
        uniform vec2 texel;
        varying vec4 reflectionUV;
        varying vec3 floorPosition;
        void main() {
          vec2 uv = reflectionUV.xy / reflectionUV.w;
          vec2 blur = texel * 1.6;
          vec3 reflected = texture2D(tDiffuse, uv).rgb * 0.4;
          reflected += texture2D(tDiffuse, uv + vec2(blur.x, 0.0)).rgb * 0.15;
          reflected += texture2D(tDiffuse, uv - vec2(blur.x, 0.0)).rgb * 0.15;
          reflected += texture2D(tDiffuse, uv + vec2(0.0, blur.y)).rgb * 0.15;
          reflected += texture2D(tDiffuse, uv - vec2(0.0, blur.y)).rgb * 0.15;
          vec3 view = normalize(cameraPosition - floorPosition);
          float fresnel = 0.28 + 0.55 * pow(1.0 - abs(view.y), 2.0);
          gl_FragColor = vec4(reflected * color * fresnel * 0.4, 1.0);
          #include <colorspace_fragment>
        }
      `,
    },
  }) as Reflector & { material: THREE.ShaderMaterial };
  reflection.rotation.x = -Math.PI / 2;
  reflection.position.set(0, -0.598, -19);
  reflection.camera.layers.set(1);
  reflection.material.transparent = true;
  reflection.material.blending = THREE.AdditiveBlending;
  reflection.material.depthWrite = false;
  reflection.material.toneMapped = false;
  return reflection;
}
