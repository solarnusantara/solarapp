import * as THREE from "three";
import { expect, it } from "vitest";
import { Bars } from "./parts3d";

const box = (points: THREE.Vector3[]) => new THREE.Box3().setFromPoints(points);
const corners = (g: THREE.BufferGeometry, m: THREE.Matrix4) => { const p = g.getAttribute("position"); return Array.from({ length: p.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(m)); };

it("puts a merged bar exactly where a mesh of its own would be", () => {
  const material = new THREE.MeshBasicMaterial(), ends: Array<[THREE.Vector3, THREE.Vector3]> = [[[0, 8, 0], [5, 8, 0]], [[1, 0, 2], [1, 6, 2]], [[-3, 4, 7], [2, 5.5, -1]]].map(([a, b]) => [new THREE.Vector3(...a), new THREE.Vector3(...b)]);
  for (const shape of ["box", "round"] as const) {
    const scene = new THREE.Scene(), bars = new Bars();
    for (const [a, b] of ends) bars.bar(a, b, 0.05, 0.05, material, shape);
    bars.place(scene);
    expect(scene.children).toHaveLength(1);
    const all = scene.children[0] as THREE.InstancedMesh, m = new THREE.Matrix4();
    ends.forEach(([a, b], i) => {
      const len = a.distanceTo(b), own = new THREE.Mesh(shape === "box" ? new THREE.BoxGeometry(0.05, 0.05, len) : new THREE.CylinderGeometry(0.05, 0.05, len, 6).rotateX(Math.PI / 2));
      own.position.copy(a).add(b).multiplyScalar(0.5); own.lookAt(b); own.updateMatrix();
      all.getMatrixAt(i, m);
      const x = box(corners(all.geometry, m)), y = box(corners(own.geometry, own.matrix));
      expect(x.min.distanceTo(y.min) + x.max.distanceTo(y.max)).toBeLessThan(1e-5);
    });
  }
});
