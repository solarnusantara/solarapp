// One roof segment as a building part in 3D: a single slope that runs the way the segment faces.
// The energy is calculated with one tilt and one azimuth per segment, so a ridge here would show modules facing a way nobody calculated.
import * as THREE from "three";
import type { RoofPlane } from "./roofPlanes";

export interface Wing { id: string; cx: number; cz: number; w: number; h: number; pitch: number; /** Downhill, on the map: x to the right, z down. */ dx: number; dz: number; /** Exact footprint polygon in 3D world meters (x, z) so rotated buildings never distort into axis-aligned boxes. */ polygon?: Array<{ x: number; z: number }>; /** Optional per-segment eave/wall height in meters. */ wallHeight?: number; /** Optional shared world-space slope anchor (x, z in meters, heightM) so adjoining wings share one continuous roof plane with zero seam step. */ slopeAnchor?: { x: number; z: number; heightM: number }; /** From the centre down to the eave, m, when the roof plane says where that is. */ reach?: number; /** Tilt of modules on frames above a level roof. */ lean?: number }

export interface ContextBuilding {
  id: string;
  label?: string;
  /** Footprint polygon in map mm, matching seg.polygon coordinates. */
  polygon: Array<{ x: number; y: number }>;
  wallHeightM: number;
  pitchDeg?: number;
  azimuthDeg?: number;
  /** Optional shared map-mm slope anchor so adjoining context & active wings form one continuous pitched roof. */
  slopeAnchor?: { x: number; y: number; heightM: number };
  /** When true, draws muted read-only existing PV strips on the roof (excluded from kWp/BoQ). */
  existingPv?: boolean;
  /** Optional measured row/gap pattern (meters) for existing PV strips so blank aisles match satellite imagery. */
  existingPvPattern?: {
    cols?: number;
    colGapM?: number;
    stripDepthM?: number;
    innerGapM?: number;
    pairGapM?: number;
    wideGapM?: number;
    wideGapEvery?: number;
    southMarginM?: number;
    northMarginM?: number;
    sideMarginM?: number;
    /** Optional list of [rowFromSouth, col] cells to leave empty to match satellite blank spaces. */
    skipCells?: Array<[number, number]>;
  };
}
const RAD = Math.PI / 180;

/** `centre` is the map point, in mm, that becomes 0,0 in the model. `pitchDeg` replaces the tilt of the segment.
 * `level`: the roof under this segment is flat or of unknown slope, so only its modules lean. */
export function wingOf(seg: any, centre: { x: number; y: number }, northDeg: number, pitchDeg?: number | null, plane?: RoofPlane, level = false): Wing {
  const xs = seg.polygon.map((p: any) => Number(p.x) || 0), ys = seg.polygon.map((p: any) => Number(p.y) || 0);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const a = ((Number(seg.azimuth) || 0) + northDeg) * RAD, own = Math.max(0, Math.min(60, Number(seg.tilt) || 0));
  const hasVisualPitch = seg.visualPitchDeg !== undefined && seg.visualPitchDeg !== null && Number.isFinite(Number(seg.visualPitchDeg));
  const tilt = hasVisualPitch ? Number(seg.visualPitchDeg) : (pitchDeg || (level ? 0 : own));
  const rawWallH = Number(seg.wallHeightM ?? seg.wallHeight);
  const wallHeight = Number.isFinite(rawWallH) && rawWallH > 0 ? rawWallH : undefined;
  const sa = seg.slopeAnchor;
  const slopeAnchor = sa && Number.isFinite(Number(sa.x)) && Number.isFinite(Number(sa.y)) && Number.isFinite(Number(sa.heightM))
    ? { x: (Number(sa.x) - centre.x) / 1000, z: (Number(sa.y) - centre.y) / 1000, heightM: Number(sa.heightM) }
    : undefined;
  const rawPoly: Array<{ x: number; z: number }> = Array.isArray(seg.polygon) && seg.polygon.length >= 3
    ? seg.polygon.map((p: any) => ({ x: ((Number(p.x) || 0) - centre.x) / 1000, z: ((Number(p.y) || 0) - centre.y) / 1000 }))
    : [];
  // Offset polygon slightly outward (0.25 m) so roof parapet encloses modules cleanly
  const pcx = rawPoly.length ? rawPoly.reduce((s, p) => s + p.x, 0) / rawPoly.length : 0;
  const pcz = rawPoly.length ? rawPoly.reduce((s, p) => s + p.z, 0) / rawPoly.length : 0;
  const polygon = rawPoly.map((p) => {
    const vx = p.x - pcx, vz = p.z - pcz, len = Math.hypot(vx, vz) || 1;
    return { x: p.x + (vx / len) * 0.25, z: p.z + (vz / len) * 0.25 };
  });
  return {
    id: String(seg.id), cx: ((x0 + x1) / 2 - centre.x) / 1000, cz: ((y0 + y1) / 2 - centre.y) / 1000,
    w: Math.max(2, (x1 - x0) / 1000 + 1.2), h: Math.max(2, (y1 - y0) / 1000 + 1.2),
    pitch: Math.max(0, Math.min(60, tilt)) * RAD, dx: Math.sin(a), dz: -Math.cos(a),
    ...(polygon.length >= 3 && { polygon }),
    ...(wallHeight !== undefined && { wallHeight }),
    ...(slopeAnchor && { slopeAnchor }),
    ...(level && !pitchDeg && own > 0 && { lean: own * RAD }),
    ...(plane && { reach: (((x0 + x1) / 2) * plane.ux + ((y0 + y1) / 2) * plane.uy - plane.eave) / 1000 }),
  };
}

/** Height of the roof above the top of the wall; zero at the eave, or at the lowest corner of a part with no plane. */
export function wingRise(w: Wing, x: number, z: number): number {
  if (w.slopeAnchor) {
    // Shared continuous roof plane across adjoining wings: zero seam step guaranteed.
    return Math.tan(w.pitch) * (-(x - w.slopeAnchor.x) * w.dx - (z - w.slopeAnchor.z) * w.dz);
  }
  const reach = w.reach ?? (Math.abs(w.dx) * w.w + Math.abs(w.dz) * w.h) / 2;
  const rise = Math.tan(w.pitch) * (reach - (x - w.cx) * w.dx - (z - w.cz) * w.dz);
  // A known plane runs on past its eave as an overhang: clamping there would tilt the drawn roof away from its modules.
  return w.reach === undefined ? Math.max(0, rise) : rise;
}

/** The turn that lays a flat module on this roof. */
export function wingTurn(w: Wing, q: THREE.Quaternion): THREE.Quaternion {
  return q.setFromAxisAngle(new THREE.Vector3(w.dz, 0, -w.dx), w.lean ?? w.pitch);
}

/** The wing a module belongs to; by place only when it does not say which segment it is in. */
export function wingFor(wings: Wing[], id: unknown, x: number, z: number): Wing | null {
  return wings.find((w) => w.id === String(id)) ?? wings.find((w) => Math.abs(x - w.cx) <= w.w / 2 + 0.5 && Math.abs(z - w.cz) <= w.h / 2 + 0.5) ?? wings[0] ?? null;
}

export function addWing(scene: THREE.Object3D, w: Wing, wallTop: number, mat: { wall: THREE.Material; roof: THREE.Material; side: THREE.Material }) {
  const top = w.slopeAnchor ? w.slopeAnchor.heightM : (w.wallHeight && w.wallHeight > 0 ? w.wallHeight : wallTop);
  const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true;
    scene.add(mesh);
  };
  // Exact polygon extrusion: eliminates axis-aligned bounding-box skew on rotated buildings!
  if (w.polygon && w.polygon.length >= 3) {
    const pts = w.polygon;
    const shape = new THREE.Shape(pts.map((p) => new THREE.Vector2(p.x, -p.z)));
    const roofGeo = new THREE.ShapeGeometry(shape);
    roofGeo.rotateX(-Math.PI / 2);
    const rp = roofGeo.attributes.position;
    for (let i = 0; i < rp.count; i++) {
      const rx = rp.getX(i), rz = rp.getZ(i);
      rp.setY(i, top + wingRise(w, rx, rz) + 0.03);
    }
    roofGeo.computeVertexNormals();
    add(roofGeo, mat.roof, 0, 0, 0);

    // Side walls from ground (y = 0) straight up to the exact sloping roof edge
    const wallVerts: number[] = [];
    for (let i = 0; i < pts.length; i++) {
      const aPt = pts[i], bPt = pts[(i + 1) % pts.length];
      const topA = top + wingRise(w, aPt.x, aPt.z);
      const topB = top + wingRise(w, bPt.x, bPt.z);
      wallVerts.push(
        aPt.x, 0, aPt.z,
        bPt.x, 0, bPt.z,
        bPt.x, topB, bPt.z,
        aPt.x, 0, aPt.z,
        bPt.x, topB, bPt.z,
        aPt.x, topA, aPt.z,
      );
    }
    const wallGeo = new THREE.BufferGeometry();
    wallGeo.setAttribute("position", new THREE.Float32BufferAttribute(wallVerts, 3));
    wallGeo.computeVertexNormals();
    // Ensure DoubleSide so winding order of user-drawn polygons never hides a wall
    const wallMatDouble = mat.wall.clone();
    wallMatDouble.side = THREE.DoubleSide;
    add(wallGeo, wallMatDouble, 0, 0, 0);
    return;
  }

  add(new THREE.BoxGeometry(w.w, top, w.h), mat.wall, w.cx, top / 2, w.cz);
  const roof = new THREE.PlaneGeometry(w.w + 0.4, w.h + 0.4, 1, 1);
  roof.rotateX(-Math.PI / 2);
  const p = roof.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, wingRise(w, w.cx + p.getX(i), w.cz + p.getZ(i)) + 0.03);
  roof.computeVertexNormals();
  add(roof, mat.roof, w.cx, top, w.cz);
  // The wall between the box and the sloping roof, on all four sides.
  const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [w.cx + (i * w.w) / 2, w.cz + (j * w.h) / 2]);
  const v: number[] = [];
  c.forEach(([x, z], i) => {
    const [u, t] = c[(i + 1) % 4], a = top + wingRise(w, x, z), b = top + wingRise(w, u, t);
    v.push(x, top, z, u, top, t, u, b, t, x, top, z, u, b, t, x, a, z);
  });
  const side = new THREE.BufferGeometry();
  side.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
  side.computeVertexNormals();
  add(side, mat.side, 0, 0, 0);
}

/** Draw read-only civil/architectural context buildings (plus optional existing PV strips) without affecting kWp/BoQ. */
export function addContextBuildings(
  scene: THREE.Object3D,
  buildings: ContextBuilding[],
  centre: { x: number; y: number },
  northDeg: number,
) {
  if (!Array.isArray(buildings) || buildings.length === 0) return;
  const ctxWallMat = new THREE.MeshStandardMaterial({ color: 0x565c58, roughness: 0.9, metalness: 0.08, side: THREE.DoubleSide });
  const ctxRoofMat = new THREE.MeshStandardMaterial({ color: 0x676f6a, roughness: 0.85, metalness: 0.12, side: THREE.DoubleSide });
  const existPvMat = new THREE.MeshStandardMaterial({ color: 0x263242, roughness: 0.42, metalness: 0.45 });
  const walkMat = new THREE.MeshStandardMaterial({ color: 0x7a827d, roughness: 0.88, metalness: 0.05 });

  for (const b of buildings) {
    if (!Array.isArray(b.polygon) || b.polygon.length < 3) continue;
    const h = Math.max(1, Number(b.wallHeightM) || 6);
    const w = wingOf(
      { id: b.id, azimuth: b.azimuthDeg ?? 0, tilt: b.pitchDeg ?? 0, wallHeightM: h, slopeAnchor: b.slopeAnchor, polygon: b.polygon },
      centre,
      northDeg,
      b.pitchDeg ?? 0,
      undefined,
      false,
    );
    const roofBaseY = w.slopeAnchor ? w.slopeAnchor.heightM : h;
    addWing(scene, w, roofBaseY, { wall: ctxWallMat, roof: ctxRoofMat, side: ctxWallMat });

    // Optional muted visual representation of already-installed rooftop PV blocks
    if (b.existingPv && b.polygon.length >= 4) {
      const p0 = { x: (Number(b.polygon[0].x) - centre.x) / 1000, z: (Number(b.polygon[0].y) - centre.y) / 1000 };
      const p1 = { x: (Number(b.polygon[1].x) - centre.x) / 1000, z: (Number(b.polygon[1].y) - centre.y) / 1000 };
      const p3 = { x: (Number(b.polygon[3].x) - centre.x) / 1000, z: (Number(b.polygon[3].y) - centre.y) / 1000 };
      const uVec = { x: p1.x - p0.x, z: p1.z - p0.z };
      const vVec = { x: p3.x - p0.x, z: p3.z - p0.z };
      const uLen = Math.hypot(uVec.x, uVec.z);
      const vLen = Math.hypot(vVec.x, vVec.z);
      if (uLen < 4 || vLen < 4) continue;
      const ux = uVec.x / uLen, uz = uVec.z / uLen;
      const vx = vVec.x / vLen, vz = vVec.z / vLen;
      const angle = -Math.atan2(uz, ux);

      const pat = b.existingPvPattern;
      const marginU = pat?.sideMarginM ?? 2.0;
      const usableU = Math.max(0, uLen - marginU * 2);
      const bayCols = Math.max(1, pat?.cols ?? Math.round(usableU / 24));
      const gapU = pat?.colGapM ?? 1.6;
      const stripU = (usableU - (bayCols - 1) * gapU) / bayCols;
      if (stripU < 1) continue;

      // Compute row centers along V from south edge (v = vLen) moving north (or using measured pattern)
      const rowCenters: Array<{ cv: number; depth: number }> = [];
      if (pat) {
        const stripD = pat.stripDepthM ?? 2.1;
        const innerG = pat.innerGapM ?? 0.6;
        const pairG = pat.pairGapM ?? 1.2;
        const wideG = pat.wideGapM ?? 3.0;
        const wideEvery = Math.max(1, pat.wideGapEvery ?? 2);
        const startMargin = pat.southMarginM ?? 2.6;
        const endMargin = pat.northMarginM ?? 2.0;
        // polygon is [north_w, north_e, south_e, south_w], so v = vLen is the south seam edge
        let cursor = vLen - startMargin;
        let pairIdx = 0;
        while (cursor - stripD >= endMargin) {
          rowCenters.push({ cv: cursor - stripD / 2, depth: stripD });
          cursor -= stripD;
          if (cursor - innerG - stripD >= endMargin) {
            cursor -= innerG;
            rowCenters.push({ cv: cursor - stripD / 2, depth: stripD });
            cursor -= stripD;
          }
          pairIdx += 1;
          cursor -= pairIdx % wideEvery === 0 ? wideG : pairG;
        }
      } else {
        const marginV = 2.0;
        const usableV = Math.max(0, vLen - marginV * 2);
        const bayRows = Math.max(1, Math.round(usableV / 7.5));
        const gapV = 1.8;
        const stripV = (usableV - (bayRows - 1) * gapV) / bayRows;
        if (stripV >= 1) {
          for (let r = 0; r < bayRows; r++) {
            rowCenters.push({ cv: marginV + r * (stripV + gapV) + stripV / 2, depth: stripV });
          }
        }
      }

      if (rowCenters.length === 0) continue;
      const skipSet = new Set((pat?.skipCells ?? []).map(([r, c]) => `${r}:${c}`));
      const cells: Array<{ cu: number; rc: { cv: number; depth: number } }> = [];
      rowCenters.forEach((rc, rIdx) => {
        for (let c = 0; c < bayCols; c++) {
          if (skipSet.has(`${rIdx}:${c}`)) continue;
          cells.push({ cu: marginU + c * (stripU + gapU) + stripU / 2, rc });
        }
      });
      if (cells.length === 0) continue;
      const geo = new THREE.BoxGeometry(stripU, 0.08, 1);
      const im = new THREE.InstancedMesh(geo, existPvMat, cells.length);
      im.castShadow = false;
      im.receiveShadow = true;
      const dummy = new THREE.Object3D();
      cells.forEach(({ cu, rc }, idx) => {
        const wx = p0.x + ux * cu + vx * rc.cv;
        const wz = p0.z + uz * cu + vz * rc.cv;
        const wy = roofBaseY + wingRise(w, wx, wz) + 0.14;
        dummy.position.set(wx, wy, wz);
        dummy.rotation.set(0, angle, 0);
        dummy.scale.set(1, 1, rc.depth);
        dummy.updateMatrix();
        im.setMatrixAt(idx, dummy.matrix);
      });
      im.instanceMatrix.needsUpdate = true;
      scene.add(im);

      // Subtle central maintenance walkway strip along V
      const usableV = Math.max(0, vLen - 4.0);
      const walkGeo = new THREE.BoxGeometry(0.9, 0.05, usableV);
      const walkCount = Math.max(0, bayCols - 1);
      if (walkCount > 0) {
        const wim = new THREE.InstancedMesh(walkGeo, walkMat, walkCount);
        const wDummy = new THREE.Object3D();
        for (let c = 0; c < walkCount; c++) {
          const cu = marginU + (c + 1) * stripU + (c + 0.5) * gapU;
          const cv = 2.0 + usableV / 2;
          const wx = p0.x + ux * cu + vx * cv;
          const wz = p0.z + uz * cu + vz * cv;
          const wy = roofBaseY + wingRise(w, wx, wz) + 0.08;
          wDummy.position.set(wx, wy, wz);
          wDummy.rotation.set(0, angle, 0);
          wDummy.updateMatrix();
          wim.setMatrixAt(c, wDummy.matrix);
        }
        wim.instanceMatrix.needsUpdate = true;
        scene.add(wim);
      }
    }
  }
}
