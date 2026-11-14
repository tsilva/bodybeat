import * as THREE from "three";
import type { Arm, HandPose } from "../core/types.ts";
import { HAND_BONES, finiteHand, handShape } from "../core/articulation.ts";
import { HandSmoother } from "../core/hand-smoothing.ts";
import { saberColor } from "./blocks.ts";

/** The model's current joints deform the glove; missing poses never use a held grip. */
export class SaberHand extends THREE.Group {
  joints: THREE.InstancedMesh;
  bones: THREE.InstancedMesh;
  palm: THREE.Mesh;
  cuff = new THREE.Group();
  private points = Array.from({ length: 21 }, () => new THREE.Vector3());
  private dummy = new THREE.Object3D();
  private inverse = new THREE.Quaternion();
  private x = new THREE.Vector3();
  private y = new THREE.Vector3();
  private z = new THREE.Vector3();
  private delta = new THREE.Vector3();
  private boneUp = new THREE.Vector3(0, 1, 0);
  private basis = new THREE.Matrix4();
  private smoothing = new HandSmoother();
  constructor(arm: Arm) {
    super();
    this.name = `${arm}-saber-hand`;
    this.position.y = -0.125;
    this.visible = false;
    const glove = new THREE.MeshBasicMaterial({
      color: new THREE.Color(saberColor(arm)).multiplyScalar(1.8),
      wireframe: true,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      depthTest: false,
      toneMapped: false,
    });
    this.joints = new THREE.InstancedMesh(
      new THREE.SphereGeometry(1, 8, 6),
      glove,
      21,
    );
    this.bones = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(1, 1, 1, 8),
      glove,
      HAND_BONES.length,
    );
    for (const mesh of [this.joints, this.bones]) {
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      "position",
      new THREE.BufferAttribute(new Float32Array(36), 3).setUsage(
        THREE.DynamicDrawUsage,
      ),
    );
    const indices: number[] = [];
    for (let i = 1; i < 5; i++) indices.push(0, i, i + 1, 6, i + 7, i + 6);
    for (let i = 0; i < 6; i++) {
      const j = (i + 1) % 6;
      indices.push(i, i + 6, j, j, i + 6, j + 6);
    }
    geometry.setIndex(indices);
    this.palm = new THREE.Mesh(
      geometry,
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(saberColor(arm)).multiplyScalar(1.8),
        wireframe: true,
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
        depthTest: false,
        toneMapped: false,
        side: THREE.DoubleSide,
      }),
    );
    this.palm.frustumCulled = false;
    const cuffShape = new THREE.BoxGeometry(0.13, 0.055, 0.085);
    this.cuff.add(
      new THREE.LineSegments(
        new THREE.EdgesGeometry(cuffShape),
        new THREE.LineBasicMaterial({
          color: new THREE.Color(saberColor(arm)).multiplyScalar(2),
          transparent: true,
          opacity: 0.65,
          depthWrite: false,
          depthTest: false,
          toneMapped: false,
        }),
      ),
    );
    cuffShape.dispose();
    this.add(this.bones, this.joints, this.palm, this.cuff);
    this.traverse((part) => (part.renderOrder = 10));
  }
  resetPose() {
    this.visible = false;
    this.smoothing.reset();
  }
  /** The measured glove wrist, including its hilt transform, for the forearm seam. */
  wristPosition(target: THREE.Vector3) {
    this.updateWorldMatrix(true, false);
    return target.copy(this.points[0]).applyMatrix4(this.matrixWorld);
  }
  updatePose(
    pose: HandPose | undefined,
    saberRotation: THREE.Quaternion,
    time = performance.now() / 1000,
  ) {
    const shape = this.smoothing.update(
      pose ? handShape(pose) : null,
      time,
      finiteHand(pose?.world) ? "world" : "image",
    );
    this.visible = !!shape;
    if (!shape) return;
    this.inverse.copy(saberRotation).invert();
    for (let i = 0; i < 21; i++) {
      const p = shape[i];
      // Cancel the saber transform so palm tilt and roll remain measured 3D motion.
      this.points[i].set(p.x, p.y, p.z).applyQuaternion(this.inverse);
      this.dummy.position.copy(this.points[i]);
      this.dummy.quaternion.identity();
      this.dummy.scale.setScalar(i === 0 ? 0.026 : 0.019);
      this.dummy.updateMatrix();
      this.joints.setMatrixAt(i, this.dummy.matrix);
    }
    HAND_BONES.forEach(([a, b], i) => {
      this.delta.subVectors(this.points[b], this.points[a]);
      const length = this.delta.length();
      this.dummy.position
        .copy(this.points[a])
        .add(this.points[b])
        .multiplyScalar(0.5);
      this.dummy.quaternion.setFromUnitVectors(
        this.boneUp,
        this.delta.normalize(),
      );
      this.dummy.scale.set(0.016, length, 0.016);
      this.dummy.updateMatrix();
      this.bones.setMatrixAt(i, this.dummy.matrix);
    });
    this.joints.instanceMatrix.needsUpdate = true;
    this.bones.instanceMatrix.needsUpdate = true;
    this.y.subVectors(this.points[9], this.points[0]).normalize();
    this.x.subVectors(this.points[5], this.points[17]);
    this.x.addScaledVector(this.y, -this.x.dot(this.y)).normalize();
    this.z.crossVectors(this.x, this.y).normalize();
    this.basis.makeBasis(this.x, this.y, this.z);
    this.cuff.quaternion.setFromRotationMatrix(this.basis);
    this.cuff.position.copy(this.points[0]).addScaledVector(this.y, -0.028);
    const positions = this.palm.geometry.getAttribute(
      "position",
    ) as THREE.BufferAttribute;
    [0, 1, 5, 9, 13, 17].forEach((joint, i) => {
      const p = this.points[joint];
      for (const face of [-1, 1]) {
        const index = i + (face < 0 ? 6 : 0);
        positions.setXYZ(
          index,
          p.x + this.z.x * face * 0.018,
          p.y + this.z.y * face * 0.018,
          p.z + this.z.z * face * 0.018,
        );
      }
    });
    positions.needsUpdate = true;
    this.palm.geometry.computeVertexNormals();
  }
}
