import { useEffect, useMemo, useState, type ReactNode } from "react";
import * as THREE from "three";
import { createRendererSafe, releaseRenderer } from "./webglSafe";
import { EDITORIAL_COLORS, EditorialPageShell, EditorialSectionTitle } from "./EditorialReportPages";

type Props = {
  projectName: string;
  projectCode: string;
  docDate: string;
  revision: string;
  totalModules: number;
  moduleWatts: number;
  moduleWidthMm: number;
  moduleHeightMm: number;
  tiltDeg: number;
  frontClearanceM: number;
  systemType: string;
  locationLabel: string;
  pageNumber?: number;
  totalPages?: number;
  titleBlock?: ReactNode;
};

/**
 * Generates a crisp, light-background high-resolution PNG snapshot of a 2P Double-Post
 * A-Frame Ground Mount bay using an offscreen Three.js WebGL renderer so PDF printing
 * never suffers from blank WebGL canvases.
 */
function renderMounting3DSnapshot(
  tiltDeg: number,
  frontClearanceM: number,
  modW: number,
  modH: number
): string | null {
  try {
    const renderer = createRendererSafe({ antialias: true, alpha: false, preserveDrawingBuffer: true });
    if (!renderer) return null;
    const width = 760;
    const height = 460;
    renderer.setSize(width, height, false);
    renderer.setPixelRatio(1);
    renderer.shadowMap.enabled = true;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#f8fafc");

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 100);
    camera.position.set(6.4, 4.1, 7.2);
    camera.lookAt(0, 1.3, 0);

    scene.add(new THREE.AmbientLight(0xffffff, 0.95));
    const sun = new THREE.DirectionalLight(0xfff7ed, 1.25);
    sun.position.set(9, 13, 8);
    sun.castShadow = true;
    scene.add(sun);

    const fill = new THREE.DirectionalLight(0xbfdbfe, 0.5);
    fill.position.set(-7, 6, -5);
    scene.add(fill);

    // Light engineering ground pad + subtle grid
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(20, 20),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.92 })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    const grid = new THREE.GridHelper(16, 16, 0x94a3b8, 0xcbd5e1);
    grid.position.y = 0.005;
    scene.add(grid);

    const steelMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.55, roughness: 0.38 });
    const railMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.65, roughness: 0.3 });
    const clampMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.25 });
    const concreteMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.9 });
    const pvFrameMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.6, roughness: 0.3 });
    const pvCellMat = new THREE.MeshStandardMaterial({ color: 0x1e40af, metalness: 0.3, roughness: 0.25 });

    const demoCols = 4;
    const rowsPerTable = 2;
    const gap = 0.025;
    const bayLength = demoCols * modW + (demoCols - 1) * gap;
    const slopeLen = rowsPerTable * modH + gap;
    const tiltRad = (Math.max(4, Math.min(30, tiltDeg)) * Math.PI) / 180;
    const horizDepth = slopeLen * Math.cos(tiltRad);
    const rise = slopeLen * Math.sin(tiltRad);
    const clearH = Math.max(0.5, frontClearanceM);

    const zFrontEdge = horizDepth / 2;
    const zRearEdge = -horizDepth / 2;
    const zFrontPost = zFrontEdge - horizDepth * 0.2;
    const zRearPost = zRearEdge + horizDepth * 0.2;
    const yAtZ = (z: number) => clearH + ((zFrontEdge - z) / Math.max(0.01, horizDepth)) * rise;

    const addBeam = (p1: THREE.Vector3, p2: THREE.Vector3, thick: number, mat: THREE.Material) => {
      const dir = new THREE.Vector3().subVectors(p2, p1);
      const len = dir.length();
      if (len < 0.01) return;
      const m = new THREE.Mesh(new THREE.BoxGeometry(thick, len, thick), mat);
      m.position.copy(p1).addScaledVector(dir, 0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      m.castShadow = true;
      scene.add(m);
    };

    const frameXs = [-bayLength * 0.34, bayLength * 0.34];
    frameXs.forEach((fx) => {
      // Concrete strip footing
      const strip = new THREE.Mesh(
        new THREE.BoxGeometry(0.42, 0.32, Math.abs(zFrontPost - zRearPost) + 0.72),
        concreteMat
      );
      strip.position.set(fx, 0.16, (zFrontPost + zRearPost) / 2);
      strip.castShadow = true;
      strip.receiveShadow = true;
      scene.add(strip);

      const baseY = 0.32;
      const yF = yAtZ(zFrontPost) - 0.07;
      const yR = yAtZ(zRearPost) - 0.07;

      // Adjustable base plates
      [zFrontPost, zRearPost].forEach((bz) => {
        const plate = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.025, 0.24), clampMat);
        plate.position.set(fx, baseY + 0.012, bz);
        scene.add(plate);
      });

      // Vertical posts, diagonal braces & rafter
      addBeam(new THREE.Vector3(fx, baseY, zFrontPost), new THREE.Vector3(fx, yF, zFrontPost), 0.075, steelMat);
      addBeam(new THREE.Vector3(fx, baseY, zRearPost), new THREE.Vector3(fx, yR, zRearPost), 0.075, steelMat);
      addBeam(new THREE.Vector3(fx, baseY + 0.16, zRearPost), new THREE.Vector3(fx, yAtZ(0) - 0.07, 0), 0.05, steelMat);
      addBeam(new THREE.Vector3(fx, baseY + 0.22, zFrontPost), new THREE.Vector3(fx, yR - 0.16, zRearPost), 0.045, steelMat);
      addBeam(
        new THREE.Vector3(fx, yAtZ(zFrontEdge) - 0.06, zFrontEdge),
        new THREE.Vector3(fx, yAtZ(zRearEdge) - 0.06, zRearEdge),
        0.075,
        steelMat
      );
    });

    // 4 Horizontal Rails
    [0.12, 0.38, 0.62, 0.88].forEach((f) => {
      const z = zFrontEdge - f * horizDepth;
      const y = clearH + f * rise - 0.025;
      const rail = new THREE.Mesh(new THREE.BoxGeometry(bayLength + 0.22, 0.048, 0.048), railMat);
      rail.position.set(0, y, z);
      rail.rotation.x = tiltRad;
      scene.add(rail);
    });

    // PV Modules (leave leftmost column open so A-Frame & rails are clearly visible)
    for (let r = 0; r < rowsPerTable; r++) {
      const f = (r * (modH + gap) + modH / 2) / slopeLen;
      const z = zFrontEdge - f * horizDepth;
      const y = clearH + f * rise + 0.025;
      for (let col = 1; col < demoCols; col++) {
        const px = -bayLength / 2 + col * (modW + gap) + modW / 2;
        const g = new THREE.Group();
        g.position.set(px, y, z);
        g.rotation.x = tiltRad;
        g.add(new THREE.Mesh(new THREE.BoxGeometry(modW, 0.032, modH), pvFrameMat));
        g.add(new THREE.Mesh(new THREE.BoxGeometry(modW - 0.04, 0.036, modH - 0.04), pvCellMat));
        scene.add(g);
      }
    }

    renderer.render(scene, camera);
    const dataUrl = renderer.domElement.toDataURL("image/png");
    releaseRenderer(renderer);
    return dataUrl;
  } catch {
    return null;
  }
}

export default function MountingReportPage({
  projectName,
  projectCode,
  docDate,
  revision,
  totalModules,
  moduleWatts,
  moduleWidthMm,
  moduleHeightMm,
  tiltDeg,
  frontClearanceM,
  systemType,
  locationLabel,
  pageNumber = 4,
  totalPages = 4,
  titleBlock,
}: Props) {
  const modW = Math.max(0.5, moduleWidthMm / 1000);
  const modH = Math.max(1.0, moduleHeightMm / 1000);
  const tilt = Math.max(5, Math.min(30, tiltDeg || 10));
  const clearM = Math.max(0.4, frontClearanceM || 1.05);

  const [snapshotUrl, setSnapshotUrl] = useState<string | null>(null);

  useEffect(() => {
    const url = renderMounting3DSnapshot(tilt, clearM, modW, modH);
    setSnapshotUrl(url);
  }, [tilt, clearM, modW, modH]);

  const m = useMemo(() => {
    const totalKw = (totalModules * moduleWatts) / 1000;
    const rowsPerTable = 2;
    const colsPerTable = totalModules === 320 ? 16 : Math.min(18, Math.max(6, Math.round(Math.sqrt(totalModules / 2) * 1.3)));
    const tableCount = totalModules === 320 ? 10 : Math.max(1, Math.ceil(totalModules / (rowsPerTable * colsPerTable)));
    const tableLenM = colsPerTable * modW + (colsPerTable - 1) * 0.025;
    const slopeLenM = rowsPerTable * modH + 0.025;
    const tiltRad = (tilt * Math.PI) / 180;
    const horizDepthM = slopeLenM * Math.cos(tiltRad);
    const rearHeightM = clearM + slopeLenM * Math.sin(tiltRad);
    const pitchM = horizDepthM + Math.max(1.5, Math.ceil(slopeLenM * Math.sin(tiltRad) * 1.85 * 2) / 2);

    const framesPerTable = Math.max(2, Math.ceil(tableLenM / 3.05) + 1);
    const totalFrames = framesPerTable * tableCount;
    const totalBasePlates = totalFrames * 2;
    const railsPerTable = rowsPerTable * 2;
    const totalRailM = railsPerTable * (tableLenM + 0.2) * tableCount * 1.05;
    const railSticks = Math.ceil(totalRailM / 4.2);
    const railSplices = Math.max(0, railSticks - railsPerTable * tableCount);
    const endClamps = railsPerTable * 2 * tableCount;
    const midClamps = railsPerTable * Math.max(0, colsPerTable - 1) * tableCount;
    const groundingLugs = railsPerTable * tableCount;
    const estSteelTon = (totalKw * 36) / 1000;

    return {
      totalKw,
      rowsPerTable,
      colsPerTable,
      tableCount,
      tableLenM,
      slopeLenM,
      horizDepthM,
      rearHeightM,
      pitchM,
      framesPerTable,
      totalFrames,
      totalBasePlates,
      totalRailM,
      railSticks,
      railSplices,
      endClamps,
      midClamps,
      groundingLugs,
      estSteelTon,
    };
  }, [totalModules, moduleWatts, modW, modH, tilt, clearM]);

  // Light-paper 2D SVG coordinates
  const svgW = 460;
  const svgH = 275;
  const scale = 50;
  const originX = 95;
  const groundY = 212;
  const pxFrontX = originX;
  const pxRearX = originX + m.horizDepthM * scale;
  const pxFrontY = groundY - clearM * scale;
  const pxRearY = groundY - m.rearHeightM * scale;
  const pxFrontPostX = originX + m.horizDepthM * 0.2 * scale;
  const pxRearPostX = originX + m.horizDepthM * 0.8 * scale;
  const pxFrontPostY = pxFrontY + (pxRearY - pxFrontY) * 0.2;
  const pxRearPostY = pxFrontY + (pxRearY - pxFrontY) * 0.8;
  const pxMidX = (pxFrontX + pxRearX) / 2;
  const pxMidY = (pxFrontY + pxRearY) / 2;

  return (
    <EditorialPageShell
      projectName={projectName}
      capacityKwp={m.totalKw}
      docNo={projectCode}
      revNo={revision}
      docDate={docDate}
      pageNumber={pageNumber}
      totalPages={totalPages}
    >
      <EditorialSectionTitle
        num="04"
        title="Desain Struktur Mounting & Fondasi"
        lead={`Konfigurasi ${m.tableCount} meja (${m.rowsPerTable}P × ${m.colsPerTable} kolom, ${totalModules} modul) menggunakan rangka A-Frame baja HDG ≥ 85 µm dan baut SUS316 mengacu pada SNI 1727:2020 (V = 32 m/s), dengan elevasi bawah ${clearM.toFixed(2)} m.`}
      />

      {/* 4 Top-Rule KPIs */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 12, marginBottom: 14 }}>
        {[
          { label: "Konfigurasi meja", val: `${m.tableCount} meja`, unit: `${m.rowsPerTable}P × ${m.colsPerTable}` },
          { label: "Rangka & base plate", val: `${m.totalFrames} set`, unit: `${m.totalBasePlates} base` },
          { label: "Rail & clamp", val: `${m.railSticks} btg`, unit: `${m.endClamps + m.midClamps} clamp` },
          { label: "Estimasi berat baja", val: `${m.estSteelTon.toFixed(2)}`, unit: "ton (36 kg/kWp)" },
        ].map((k) => (
          <div key={k.label} style={{ borderTop: `2px solid ${EDITORIAL_COLORS.borderDark}`, paddingTop: 6 }}>
            <div style={{ fontSize: 8.4, color: EDITORIAL_COLORS.muted, marginBottom: 3 }}>{k.label}</div>
            <div style={{ display: "flex", alignItems: "baseline", gap: 4, fontVariantNumeric: "tabular-nums" }}>
              <strong style={{ fontSize: 15.5, fontWeight: 800, color: EDITORIAL_COLORS.ink }}>{k.val}</strong>
              <span style={{ fontSize: 8.5, color: EDITORIAL_COLORS.muted }}>{k.unit}</span>
            </div>
          </div>
        ))}
      </div>

      {/* 2-Column Visuals: 2D Cross Section + 3D A-Frame */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, marginBottom: 14 }}>
        <div>
          <div style={{ fontSize: 9.5, fontWeight: 700, color: EDITORIAL_COLORS.ink, marginBottom: 5 }}>
            Gambar 4.1 — Potongan samping 2D A-Frame (tilt {tilt}°)
          </div>
          <div style={{ border: `1px solid ${EDITORIAL_COLORS.border}`, borderRadius: 4, overflow: "hidden", background: "#ffffff" }}>
            <svg viewBox={`0 0 ${svgW} ${svgH}`} style={{ width: "100%", height: 195, display: "block" }}>
              <rect x="0" y={groundY} width={svgW} height={svgH - groundY} fill="#f4f4f5" />
              <line x1="12" y1={groundY} x2={svgW - 12} y2={groundY} stroke="#3f3f46" strokeWidth="1.8" />

              {/* Concrete Footing / Bored Pile */}
              <rect x={pxFrontPostX - 11} y={groundY - 6} width={22} height={42} fill="#d4d4d8" stroke="#52525b" strokeWidth="1" />
              <rect x={pxRearPostX - 11} y={groundY - 6} width={22} height={42} fill="#d4d4d8" stroke="#52525b" strokeWidth="1" />
              <text x={pxMidX} y={groundY + 50} textAnchor="middle" fill="#52525b" fontSize="9" fontWeight="600">
                Kondisi I: Anchor M12/M16 (Beton) · Kondisi II: Bored Pile Ø300 / Blok Strip K-300
              </text>

              {/* Steel A-Frame Posts & Braces */}
              <line x1={pxFrontPostX} y1={groundY - 3} x2={pxFrontPostX} y2={pxFrontPostY + 5} stroke="#52525b" strokeWidth="5.5" />
              <line x1={pxRearPostX} y1={groundY - 3} x2={pxRearPostX} y2={pxRearPostY + 5} stroke="#52525b" strokeWidth="5.5" />
              <line x1={pxFrontPostX} y1={groundY - 14} x2={pxRearPostX} y2={pxRearPostY + 14} stroke="#71717a" strokeWidth="3" />
              <line x1={pxRearPostX} y1={groundY - 10} x2={pxMidX} y2={pxMidY + 6} stroke="#71717a" strokeWidth="3" />
              <rect x={pxFrontPostX - 11} y={groundY - 6} width={22} height={6} fill="#18181b" />
              <rect x={pxRearPostX - 11} y={groundY - 6} width={22} height={6} fill="#18181b" />

              {/* Rafter & 4 Rails */}
              <line x1={pxFrontX} y1={pxFrontY + 6} x2={pxRearX} y2={pxRearY + 6} stroke="#3f3f46" strokeWidth="4.5" />
              {[0.12, 0.38, 0.62, 0.88].map((f, idx) => {
                const rx = pxFrontX + (pxRearX - pxFrontX) * f;
                const ry = pxFrontY + (pxRearY - pxFrontY) * f + 2;
                return <rect key={idx} x={rx - 3} y={ry - 3} width={6} height={6} fill="#18181b" />;
              })}

              {/* PV Module 2P Stack (Olive accent!) */}
              <line x1={pxFrontX} y1={pxFrontY - 2} x2={pxRearX} y2={pxRearY - 2} stroke={EDITORIAL_COLORS.olive} strokeWidth="6.5" strokeLinecap="round" />

              {/* Dimensions */}
              <line x1={pxFrontX - 24} y1={groundY} x2={pxFrontX - 24} y2={pxFrontY} stroke={EDITORIAL_COLORS.olive} strokeWidth="1.2" strokeDasharray="3,2" />
              <text x={pxFrontX - 29} y={(groundY + pxFrontY) / 2 + 2} textAnchor="end" fill={EDITORIAL_COLORS.olive} fontSize="9.5" fontWeight="700">
                H1={clearM.toFixed(2)}m
              </text>
              <line x1={pxRearX + 24} y1={groundY} x2={pxRearX + 24} y2={pxRearY} stroke={EDITORIAL_COLORS.olive} strokeWidth="1.2" strokeDasharray="3,2" />
              <text x={pxRearX + 29} y={(groundY + pxRearY) / 2 + 2} fill={EDITORIAL_COLORS.olive} fontSize="9.5" fontWeight="700">
                H2={m.rearHeightM.toFixed(2)}m
              </text>
              <text x={pxMidX} y={pxMidY - 16} textAnchor="middle" fill="#18181b" fontSize="9.5" fontWeight="700">
                {m.rowsPerTable}P ({m.slopeLenM.toFixed(2)}m) · Tilt {tilt}° · Pitch {m.pitchM.toFixed(2)}m
              </text>
              <text x={14} y={18} fill="#71717a" fontSize="8.3" fontWeight="600">
                SNI 1727:2020 (V=32 m/s) · ISO 1461 HDG ≥ 85 µm + SUS316
              </text>
            </svg>
          </div>
        </div>

        <div>
          <div style={{ fontSize: 9.5, fontWeight: 700, color: EDITORIAL_COLORS.ink, marginBottom: 5 }}>
            Gambar 4.2 — Model 3D rangka A-Frame (1 bay representatif)
          </div>
          <div style={{ border: `1px solid ${EDITORIAL_COLORS.border}`, borderRadius: 4, overflow: "hidden", background: "#f8fafc" }}>
            {snapshotUrl ? (
              <img
                src={snapshotUrl}
                alt="3D A-Frame Mounting Structure"
                style={{ width: "100%", height: 195, objectFit: "cover", display: "block" }}
              />
            ) : (
              <div style={{ height: 195, display: "grid", placeItems: "center", fontSize: 10, color: EDITORIAL_COLORS.muted }}>
                Render 3D Struktur A-Frame
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Mounting BoQ Summary Table (Clean Editorial Style) */}
      <div style={{ marginBottom: 14 }}>
        <div style={{ fontSize: 10, fontWeight: 700, color: EDITORIAL_COLORS.ink, marginBottom: 5 }}>
          Ringkasan Bill of Quantities (BoQ) struktur mounting
        </div>
        <table style={{ width: "100%", tableLayout: "fixed", borderCollapse: "collapse", fontSize: 8.4, background: "#ffffff" }}>
          <thead style={{ background: "#ffffff" }}>
            <tr style={{ borderBottom: `1.5px solid ${EDITORIAL_COLORS.borderDark}`, background: "#ffffff", color: EDITORIAL_COLORS.subInk, textAlign: "left" }}>
              <th style={{ padding: "5px 6px 5px 0", fontWeight: 700, background: "#ffffff", color: EDITORIAL_COLORS.subInk, width: "8%" }}>Kode</th>
              <th style={{ padding: "5px 6px", fontWeight: 700, background: "#ffffff", color: EDITORIAL_COLORS.subInk, width: "40%" }}>Komponen</th>
              <th style={{ padding: "5px 6px", textAlign: "right", fontWeight: 700, background: "#ffffff", color: EDITORIAL_COLORS.subInk, width: "10%" }}>Per Meja</th>
              <th style={{ padding: "5px 6px", textAlign: "right", fontWeight: 700, background: "#ffffff", color: EDITORIAL_COLORS.subInk, width: "9%" }}>Total</th>
              <th style={{ padding: "5px 6px", fontWeight: 700, background: "#ffffff", color: EDITORIAL_COLORS.subInk, width: "8%" }}>Satuan</th>
              <th style={{ padding: "5px 0", fontWeight: 700, background: "#ffffff", color: EDITORIAL_COLORS.subInk, width: "25%" }}>Spesifikasi</th>
            </tr>
          </thead>
          <tbody>
            {[
              ["M-01", "Rangka Kaki Segitiga A-Frame (Posts + Rafter + Bracing + Jointer)", m.framesPerTable, m.totalFrames, "set", "Baja HDG ≥ 85 µm (span ~3,05 m)"],
              ["M-02", "Adjustable Base Plate (Sepatu Tiang HDG + Baut SUS316)", m.framesPerTable * 2, m.totalBasePlates, "pcs", "Pelat HDG ≥ 8 mm, 2 kaki/rangka"],
              ["M-03", "Rail / Purlin Horizontal (@ 4,2 m, incl. 5% waste)", Math.ceil(m.railSticks / m.tableCount), m.railSticks, "btg", `Total ${m.totalRailM.toFixed(0)} m · Alu 6005-T5`],
              ["M-04", "Rail Splice / Connector Kit", Math.ceil(m.railSplices / m.tableCount), m.railSplices, "pcs", "Alu 6005-T5 + SUS316"],
              ["M-05", "End Clamp Kit (Penjepit Ujung Modul)", 8, m.endClamps, "pcs", "Anodized Alu + SUS316"],
              ["M-06", "Inter / Mid Clamp Kit (Penjepit Tengah Modul)", (m.colsPerTable - 1) * 4, m.midClamps, "pcs", "Anodized Alu + grounding pin"],
              ["M-07", "Grounding Lug & Earthing Hardware", 4, m.groundingLugs, "pcs", "Tembaga tinned / SUS316"],
            ].map(([code, name, perT, tot, unit, spec]) => (
              <tr key={String(code)} style={{ borderBottom: `1px solid ${EDITORIAL_COLORS.border}` }}>
                <td style={{ padding: "4.5px 6px 4.5px 0", fontFamily: "monospace", fontWeight: 700, color: EDITORIAL_COLORS.olive }}>{code}</td>
                <td style={{ padding: "4.5px 6px", fontWeight: 500, color: EDITORIAL_COLORS.ink }}>{name}</td>
                <td style={{ padding: "4.5px 6px", textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{perT}</td>
                <td style={{ padding: "4.5px 6px", textAlign: "right", fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{tot}</td>
                <td style={{ padding: "4.5px 6px", color: EDITORIAL_COLORS.muted }}>{unit}</td>
                <td style={{ padding: "4.5px 0", color: EDITORIAL_COLORS.subInk }}>{spec}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Foundation Comparison: Kondisi I vs Kondisi II */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, fontSize: 8.6, borderTop: `1px solid ${EDITORIAL_COLORS.border}`, paddingTop: 10 }}>
        <div>
          <div style={{ fontWeight: 700, color: EDITORIAL_COLORS.ink, marginBottom: 4 }}>
            Kondisi I — Lahan Ber-beton (Pelat Eksisting)
          </div>
          <div style={{ color: EDITORIAL_COLORS.subInk, lineHeight: 1.48 }}>
            <strong>Chemical Anchor Bolt M12/M16 SUS316</strong> ({m.totalBasePlates} titik base plate) tanpa pembongkaran pelat. Syarat: verifikasi tebal pelat ≥ 15 cm &amp; mutu ≥ K-250 saat survei (alternatif: ballast beton pracetak K-300 bila tidak boleh dibor).
          </div>
        </div>
        <div>
          <div style={{ fontWeight: 700, color: EDITORIAL_COLORS.ink, marginBottom: 4 }}>
            Kondisi II — Lahan Non-Beton (Tanah Aluvial Pesisir)
          </div>
          <div style={{ color: EDITORIAL_COLORS.subInk, lineHeight: 1.48 }}>
            <strong>Bored Pile beton bertulang Ø300 mm × 1,5–2,5 m</strong> mutu K-300 tahan sulfat ({m.totalBasePlates} titik) atau {m.totalFrames} blok beton strip. Kedalaman final &amp; kekuatan struktur dikunci melalui uji tanah Sondir/CPT &amp; analisis SAP2000/STAAD.
          </div>
        </div>
      </div>

      {titleBlock ? <div style={{ display: "none" }}>{titleBlock}</div> : null}
    </EditorialPageShell>
  );
}
