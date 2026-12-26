// The roof maps on the 3D modules: a colour per module and, for the strength map, uplift arrows whose length is in
// proportion to the zone's pressure. No flow is simulated.
import * as THREE from "three";

/** Modules are named by where they are drawn: their ids repeat from roof to roof. */
export const spotKey = (p: { x: number; y: number }) => `${Math.round(Number(p.x))},${Math.round(Number(p.y))}`;
export interface Paint { colors: Map<string, string>; /** 0 to 1 of the highest pressure, edge and corner modules only. */ arrows: Map<string, number> | null }
export interface Model3D { panels: THREE.InstancedMesh; spots: string[]; scene: THREE.Scene; redraw: () => void }

/** Longest arrow, metres. */
const LONGEST = 1.4;

/** Paints the model and returns what takes it off again. */
export function paintModel(model: Model3D, paint: Paint): () => void {
  const { panels, spots: ids, scene, redraw } = model, mat = panels.material as THREE.MeshStandardMaterial;
  const was = { color: mat.color.getHex(), metalness: mat.metalness }, color = new THREE.Color();
  mat.color.set(0xffffff); mat.metalness = 0;
  ids.forEach((id, i) => panels.setColorAt(i, color.set(paint.colors.get(id) ?? "#64748b")));
  if (panels.instanceColor) panels.instanceColor.needsUpdate = true;
  mat.needsUpdate = true;

  const wanted = paint.arrows ? ids.flatMap((id, i) => { const share = paint.arrows!.get(id); return share ? [{ i, share }] : []; }) : [];
  const stem = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.035, 0.035, 1, 6), new THREE.MeshBasicMaterial({ color: 0x38bdf8 }), wanted.length);
  const head = new THREE.InstancedMesh(new THREE.ConeGeometry(0.13, 0.28, 8), new THREE.MeshBasicMaterial({ color: 0x38bdf8 }), wanted.length);
  const world = new THREE.Matrix4(), at = new THREE.Vector3(), turn = new THREE.Quaternion(), size = new THREE.Vector3(), up = new THREE.Vector3(), m = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1);
  const bases = wanted.map(({ i, share }) => {
    panels.getMatrixAt(i, world); world.decompose(at, turn, size);
    return { at: at.clone(), turn: turn.clone(), up: up.set(0, 1, 0).applyQuaternion(turn).clone(), length: LONGEST * share };
  });
  const place = (lift: number) => {
    bases.forEach((b, n) => {
      const from = 0.25 + lift;
      stem.setMatrixAt(n, m.compose(at.copy(b.at).addScaledVector(b.up, from + b.length / 2), b.turn, size.set(1, b.length, 1)));
      head.setMatrixAt(n, m.compose(at.copy(b.at).addScaledVector(b.up, from + b.length + 0.14), b.turn, one));
    });
    stem.instanceMatrix.needsUpdate = head.instanceMatrix.needsUpdate = true;
  };
  place(0);
  if (wanted.length) scene.add(stem, head);
  // A slow lift and fall, so the direction reads; still for people who ask for less motion.
  let frame = 0;
  if (wanted.length && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    let last = 0;
    const step = (now: number) => {
      frame = requestAnimationFrame(step);
      if (now - last < 66) return;
      last = now; place(0.09 * (1 + Math.sin(now / 420))); redraw();
    };
    frame = requestAnimationFrame(step);
  }
  redraw();
  return () => {
    cancelAnimationFrame(frame);
    scene.remove(stem, head);
    for (const x of [stem, head]) { x.geometry.dispose(); (x.material as THREE.Material).dispose(); x.dispose(); }
    mat.color.setHex(was.color); mat.metalness = was.metalness;
    // All white leaves the panels in their own colour again.
    ids.forEach((_, i) => panels.setColorAt(i, color.set(0xffffff)));
    if (panels.instanceColor) panels.instanceColor.needsUpdate = true;
    mat.needsUpdate = true;
    redraw();
  };
}
