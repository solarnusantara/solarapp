// Small parts of the 3D view in large numbers. A bar of its own per rail asks the graphics card once per bar; here all
// bars of one kind are one request, whatever their number. Parts with a real shape also get simpler with distance.
import * as THREE from "three";
import { InstancedMesh2 } from "@three.ez/instanced-mesh";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

type Shape = "box" | "round";
/** One metre each way, lying along z; every bar is this one, stretched. */
const UNIT: Record<Shape, () => THREE.BufferGeometry> = {
  box: () => new THREE.BoxGeometry(1, 1, 1),
  round: () => new THREE.CylinderGeometry(1, 1, 1, 6).rotateX(Math.PI / 2),
};

/** Collects bars and boxes; `place` puts them in the scene, one mesh per material and shape. */
export class Bars {
  private sets = new Map<string, { shape: Shape; material: THREE.Material; at: THREE.Matrix4[] }>();
  private o = new THREE.Object3D();
  private keep(shape: Shape, material: THREE.Material) {
    const key = `${shape} ${material.uuid}`, set = this.sets.get(key) ?? { shape, material, at: [] };
    this.sets.set(key, set);
    this.o.updateMatrix();
    set.at.push(this.o.matrix.clone());
  }
  /** From a to b. `w` and `h` are the thickness of a box, or the radius of a round one twice. */
  bar(a: THREE.Vector3, b: THREE.Vector3, w: number, h: number, material: THREE.Material, shape: Shape = "box") {
    this.o.position.copy(a).add(b).multiplyScalar(0.5);
    this.o.lookAt(b);
    this.o.scale.set(w, h, a.distanceTo(b));
    this.keep(shape, material);
  }
  box(at: THREE.Vector3, turnY: number, size: THREE.Vector3, material: THREE.Material) {
    this.o.position.copy(at);
    this.o.rotation.set(0, turnY, 0);
    this.o.scale.copy(size);
    this.keep("box", material);
  }
  place(scene: THREE.Scene, shadow: { cast?: boolean; receive?: boolean } = {}) {
    for (const { shape, material, at } of this.sets.values()) {
      const mesh = new THREE.InstancedMesh(UNIT[shape](), material, at.length);
      at.forEach((m, i) => mesh.setMatrixAt(i, m));
      mesh.castShadow = !!shadow.cast; mesh.receiveShadow = !!shadow.receive;
      mesh.computeBoundingSphere();
      scene.add(mesh);
    }
    this.sets.clear();
  }
}

/** Parts are kept in squares of this size, so what is far away costs nothing at all. */
const TILE_M = 30;
/** Beyond this from its square a part of a few centimetres is less than a pixel. */
const GONE_M = 60;
/** Closer than this a part has its full shape; further away a plain block. */
const FULL_M = 6;

/** Any number of one small part. `full` may be as detailed as wanted: only the few near the camera are drawn with it. */
export function addParts(scene: THREE.Scene, renderer: THREE.WebGLRenderer, full: THREE.BufferGeometry, far: THREE.BufferGeometry, material: THREE.Material, at: THREE.Matrix4[]) {
  const tiles = new Map<string, THREE.Matrix4[]>(), p = new THREE.Vector3();
  for (const m of at) { p.setFromMatrixPosition(m); const k = `${Math.floor(p.x / TILE_M)},${Math.floor(p.z / TILE_M)}`; tiles.get(k)?.push(m) ?? tiles.set(k, [m]); }
  for (const list of tiles.values()) {
    const box = new THREE.Box3();
    for (const m of list) box.expandByPoint(p.setFromMatrixPosition(m));
    const mid = box.getCenter(new THREE.Vector3()), local = new THREE.Matrix4(), back = new THREE.Matrix4().makeTranslation(-mid.x, -mid.y, -mid.z);
    // The library writes which parts to draw into the geometry itself, so two squares can not share one.
    const mesh = new InstancedMesh2(full.clone(), material, { capacity: list.length, renderer });
    mesh.addLOD(far.clone(), material, FULL_M);
    mesh.addInstances(list.length, (o, i) => { local.multiplyMatrices(back, list[i]).decompose(o.position, o.quaternion, o.scale); });
    const lod = new THREE.LOD();
    lod.position.copy(mid);
    lod.addLevel(mesh, 0);
    lod.addLevel(new THREE.Object3D(), GONE_M + box.getSize(p).length() / 2);
    scene.add(lod);
  }
  full.dispose(); far.dispose();
}

const joined = (parts: THREE.BufferGeometry[]) => {
  const flat = parts.map((g) => { const f = g.toNonIndexed(); f.deleteAttribute("uv"); g.dispose(); return f; }), one = mergeGeometries(flat)!;
  flat.forEach((g) => g.dispose());
  return one;
};
const block = (w: number, h: number, d: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(0, y, z);
const bolt = (y: number, z: number) => [new THREE.CylinderGeometry(0.0065, 0.0065, 0.006, 6).translate(0, y + 0.003, z), new THREE.CylinderGeometry(0.009, 0.009, 0.0015, 20).translate(0, y, z)];
/** Height of the module face above the axis of the rail, as both are drawn, metres. */
const FACE_M = 0.1085;
/** The usual shape of such clamps, not that of a product: z along the rail, y away from the roof. */
export const midClamp = () => joined([block(0.05, 0.004, 0.044, FACE_M + 0.002, 0), block(0.05, FACE_M - 0.025, 0.012, (FACE_M + 0.025) / 2, 0), ...bolt(FACE_M + 0.0045, 0)]);
/** Its open side is at +z, past the edge of the last module. */
export const endClamp = () => joined([block(0.05, 0.004, 0.034, FACE_M + 0.002, 0.005), block(0.05, FACE_M - 0.025, 0.004, (FACE_M + 0.025) / 2, 0.004), block(0.05, FACE_M - 0.025, 0.004, (FACE_M + 0.025) / 2, 0.02), block(0.05, 0.004, 0.02, 0.027, 0.012), ...bolt(FACE_M + 0.0045, 0.012)]);
export const farClamp = () => joined([block(0.05, FACE_M - 0.021, 0.03, (FACE_M + 0.029) / 2, 0)]);
