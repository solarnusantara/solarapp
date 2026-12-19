import { useEffect, useMemo, useState, type ReactNode } from "react";
import * as THREE from "three";
import { createRendererSafe, releaseRenderer } from "./webglSafe";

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
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        minHeight: "272mm",
        color: "#0f172a",
        fontFamily: "'Inter', system-ui, sans-serif",
        boxSizing: "border-box",
      }}
    >
      {/* Top Executive Header */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-end",
          borderBottom: "2px solid #0f172a",
          paddingBottom: 8,
          marginBottom: 12,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <img
            src="/static/apps/solar-studio/brand/sonus-studio-logo.svg"
            alt="Sonus Studio"
            style={{ width: 32, height: 32, borderRadius: 6, flexShrink: 0, display: "block" }}
          />
          <div>
            <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: 1.4, color: "#0369a1", textTransform: "uppercase" }}>
              DESAIN STRUKTUR MOUNTING &amp; FONDASI ({systemType.toUpperCase()})
            </div>
            <div style={{ fontSize: 15, fontWeight: 800, color: "#0f172a", marginTop: 2 }}>{projectName}</div>
            <div style={{ fontSize: 9.5, color: "#475569" }}>{locationLabel}</div>
          </div>
        </div>
        <div style={{ textAlign: "right", fontSize: 9.5, color: "#334155", lineHeight: 1.45 }}>
          <div><strong>Doc:</strong> {projectCode} · Rev {revision}</div>
          <div><strong>Tanggal:</strong> {docDate}</div>
          <div><strong>Halaman {pageNumber} dari {totalPages}</strong></div>
        </div>
      </div>

      {/* 2-Column Visuals: 2D Cross Section + 3D A-Frame */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 12 }}>
        {/* Left: 2D Engineering Cross Section */}
        <div style={{ border: "1px solid #cbd5e1", borderRadius: 6, overflow: "hidden", background: "#ffffff" }}>
          <div style={{ background: "#f1f5f9", borderBottom: "1px solid #cbd5e1", padding: "5px 10px", fontSize: 10, fontWeight: 700, color: "#0f172a" }}>
            A. Potongan Samping 2D — Rangka A-Frame ({m.rowsPerTable}P · Tilt {tilt}°)
          </div>
          <svg viewBox={`0 0 ${svgW} ${svgH}`} style={{ width: "100%", height: 215, display: "block" }}>
            <rect x="0" y={groundY} width={svgW} height={svgH - groundY} fill="#f1f5f9" />
            <line x1="12" y1={groundY} x2={svgW - 12} y2={groundY} stroke="#334155" strokeWidth="2" />

            {/* Concrete Strip / Bored Pile */}
            <rect x={pxFrontPostX - 11} y={groundY - 6} width={22} height={44} fill="#cbd5e1" stroke="#475569" strokeWidth="1.2" />
            <rect x={pxRearPostX - 11} y={groundY - 6} width={22} height={44} fill="#cbd5e1" stroke="#475569" strokeWidth="1.2" />
            <text x={pxMidX} y={groundY + 52} textAnchor="middle" fill="#334155" fontSize="9.5" fontWeight="600">
              Kondisi I: Anchor M12/M16 (Beton) · Kondisi II: Bored Pile Ø300 / Blok Strip K-300
            </text>

            {/* Steel A-Frame Posts & Braces */}
            <line x1={pxFrontPostX} y1={groundY - 3} x2={pxFrontPostX} y2={pxFrontPostY + 5} stroke="#475569" strokeWidth="5.5" />
            <line x1={pxRearPostX} y1={groundY - 3} x2={pxRearPostX} y2={pxRearPostY + 5} stroke="#475569" strokeWidth="5.5" />
            <line x1={pxFrontPostX} y1={groundY - 14} x2={pxRearPostX} y2={pxRearPostY + 14} stroke="#64748b" strokeWidth="3" />
            <line x1={pxRearPostX} y1={groundY - 10} x2={pxMidX} y2={pxMidY + 6} stroke="#64748b" strokeWidth="3" />
            <rect x={pxFrontPostX - 11} y={groundY - 6} width={22} height={6} fill="#0f172a" />
            <rect x={pxRearPostX - 11} y={groundY - 6} width={22} height={6} fill="#0f172a" />

            {/* Rafter & 4 Rails */}
            <line x1={pxFrontX} y1={pxFrontY + 6} x2={pxRearX} y2={pxRearY + 6} stroke="#334155" strokeWidth="4.5" />
            {[0.12, 0.38, 0.62, 0.88].map((f, idx) => {
              const rx = pxFrontX + (pxRearX - pxFrontX) * f;
              const ry = pxFrontY + (pxRearY - pxFrontY) * f + 2;
              return <rect key={idx} x={rx - 3} y={ry - 3} width={6} height={6} fill="#0f172a" />;
            })}

            {/* PV Module 2P Stack */}
            <line x1={pxFrontX} y1={pxFrontY - 2} x2={pxRearX} y2={pxRearY - 2} stroke="#0284c7" strokeWidth="6.5" strokeLinecap="round" />

            {/* Dimensions */}
            <line x1={pxFrontX - 24} y1={groundY} x2={pxFrontX - 24} y2={pxFrontY} stroke="#0369a1" strokeWidth="1.2" strokeDasharray="3,2" />
            <text x={pxFrontX - 29} y={(groundY + pxFrontY) / 2 + 2} textAnchor="end" fill="#0369a1" fontSize="9.5" fontWeight="700">
              H1={clearM.toFixed(2)}m
            </text>
            <line x1={pxRearX + 24} y1={groundY} x2={pxRearX + 24} y2={pxRearY} stroke="#0369a1" strokeWidth="1.2" strokeDasharray="3,2" />
            <text x={pxRearX + 29} y={(groundY + pxRearY) / 2 + 2} fill="#0369a1" fontSize="9.5" fontWeight="700">
              H2={m.rearHeightM.toFixed(2)}m
            </text>
            <text x={pxMidX} y={pxMidY - 16} textAnchor="middle" fill="#0f172a" fontSize="9.5" fontWeight="700">
              {m.rowsPerTable}P ({m.slopeLenM.toFixed(2)}m) · Tilt {tilt}° · Pitch {m.pitchM.toFixed(2)}m
            </text>
            <text x={14} y={20} fill="#475569" fontSize="8.5" fontWeight="600">
              Beban Angin SNI 1727:2020 (V=32 m/s) · Proteksi Pesisir HDG ≥ 85 µm + SUS316
            </text>
          </svg>
        </div>

        {/* Right: 3D A-Frame Snapshot */}
        <div style={{ border: "1px solid #cbd5e1", borderRadius: 6, overflow: "hidden", background: "#f8fafc" }}>
          <div style={{ background: "#f1f5f9", borderBottom: "1px solid #cbd5e1", padding: "5px 10px", fontSize: 10, fontWeight: 700, color: "#0f172a" }}>
            B. Visualisasi 3D Struktur Mounting (1 Bay Representatif)
          </div>
          {snapshotUrl ? (
            <img
              src={snapshotUrl}
              alt="3D A-Frame Mounting Structure"
              style={{ width: "100%", height: 215, objectFit: "cover", display: "block" }}
            />
          ) : (
            <div style={{ height: 215, display: "grid", placeItems: "center", fontSize: 11, color: "#64748b" }}>
              Render 3D Struktur A-Frame
            </div>
          )}
        </div>
      </div>

      {/* Mounting BoQ Summary Table */}
      <div style={{ marginBottom: 12 }}>
        <div style={{ fontSize: 10.5, fontWeight: 800, color: "#0f172a", marginBottom: 6, textTransform: "uppercase", letterSpacing: 0.5 }}>
          1. Ringkasan Bill of Quantities (BoQ) Struktur Mounting — {m.tableCount} Meja ({m.rowsPerTable}P × {m.colsPerTable} Kolom = {totalModules} Modul / {m.totalKw.toFixed(2)} kWp)
        </div>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 9.5 }}>
          <thead>
            <tr style={{ background: "#f1f5f9", borderTop: "1.5px solid #334155", borderBottom: "1.5px solid #334155" }}>
              <th style={{ padding: "5px 6px", textAlign: "left" }}>Kode</th>
              <th style={{ padding: "5px 6px", textAlign: "left" }}>Komponen Mounting</th>
              <th style={{ padding: "5px 6px", textAlign: "right" }}>Per Meja</th>
              <th style={{ padding: "5px 6px", textAlign: "right" }}>Total</th>
              <th style={{ padding: "5px 6px", textAlign: "left" }}>Satuan</th>
              <th style={{ padding: "5px 6px", textAlign: "left" }}>Spesifikasi Teknis</th>
            </tr>
          </thead>
          <tbody>
            {[
              ["M-01", "Rangka Kaki Segitiga A-Frame (Posts + Rafter + Bracing + Jointer)", m.framesPerTable, m.totalFrames, "set", "Baja HDG ≥ 85 µm / Zn-Al-Mg (Span ~3,05 m)"],
              ["M-02", "Adjustable Base Plate (Sepatu Tiang HDG + Baut SUS316)", m.framesPerTable * 2, m.totalBasePlates, "pcs", "Pelat baja HDG ≥ 8 mm, 2 kaki/rangka"],
              ["M-03", "Rail / Purlin Horizontal (@ 4,2 m, incl. 5% waste)", Math.ceil(m.railSticks / m.tableCount), m.railSticks, "btg", `Total ${m.totalRailM.toFixed(0)} m · Alu 6005-T5 Anodized`],
              ["M-04", "Rail Splice / Connector Kit", Math.ceil(m.railSplices / m.tableCount), m.railSplices, "pcs", "Alu 6005-T5 + baut SUS316"],
              ["M-05", "End Clamp Kit (Penjepit Ujung Modul)", 8, m.endClamps, "pcs", "Anodized Alu + baut SUS316"],
              ["M-06", "Inter / Mid Clamp Kit (Penjepit Tengah Modul)", (m.colsPerTable - 1) * 4, m.midClamps, "pcs", "Anodized Alu + grounding pin"],
              ["M-07", "Grounding Lug & Earthing Hardware", 4, m.groundingLugs, "pcs", "Tembaga tinned / SUS316"],
            ].map(([code, name, perT, tot, unit, spec]) => (
              <tr key={String(code)} style={{ borderBottom: "1px solid #e2e8f0" }}>
                <td style={{ padding: "4.5px 6px", fontWeight: 700, color: "#0369a1" }}>{code}</td>
                <td style={{ padding: "4.5px 6px", fontWeight: 600 }}>{name}</td>
                <td style={{ padding: "4.5px 6px", textAlign: "right" }}>{perT}</td>
                <td style={{ padding: "4.5px 6px", textAlign: "right", fontWeight: 700 }}>{tot}</td>
                <td style={{ padding: "4.5px 6px" }}>{unit}</td>
                <td style={{ padding: "4.5px 6px", color: "#475569" }}>{spec}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Foundation Comparison: Kondisi I vs Kondisi II */}
      <div style={{ marginBottom: 10 }}>
        <div style={{ fontSize: 10.5, fontWeight: 800, color: "#0f172a", marginBottom: 6, textTransform: "uppercase", letterSpacing: 0.5 }}>
          2. Metode Fondasi &amp; Proteksi Korosi Pesisir (Estimasi Berat Struktur: ~{m.estSteelTon.toFixed(2)} Ton / 36 kg per kWp)
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, fontSize: 9.5 }}>
          <div style={{ border: "1px solid #cbd5e1", borderRadius: 6, padding: "8px 10px", background: "#f8fafc" }}>
            <div style={{ fontWeight: 800, color: "#0f172a", marginBottom: 4 }}>Kondisi I: Lahan Ber-beton (Pelat Eksisting)</div>
            <ul style={{ margin: 0, paddingLeft: 14, lineHeight: 1.45, color: "#334155" }}>
              <li><strong>Metode:</strong> Chemical Anchor Bolt M12/M16 SUS316 ({m.totalBasePlates} titik base plate), tanpa pembongkaran pelat.</li>
              <li><strong>Syarat:</strong> Verifikasi ketebalan pelat ≥ 15 cm &amp; mutu ≥ K-250 saat survei.</li>
              <li><strong>Alternatif:</strong> Ballast beton pracetak K-300 jika pelat tidak diizinkan dibor.</li>
            </ul>
          </div>
          <div style={{ border: "1px solid #cbd5e1", borderRadius: 6, padding: "8px 10px", background: "#f8fafc" }}>
            <div style={{ fontWeight: 800, color: "#0f172a", marginBottom: 4 }}>Kondisi II: Lahan Non-Beton (Tanah Aluvial Pesisir)</div>
            <ul style={{ margin: 0, paddingLeft: 14, lineHeight: 1.45, color: "#334155" }}>
              <li><strong>Metode Utama:</strong> Bored Pile beton bertulang Ø300 mm × kedalaman 1,5–2,5 m, mutu K-300 tahan sulfat ({m.totalBasePlates} titik) atau {m.totalFrames} blok beton strip.</li>
              <li><strong>Genangan:</strong> Elevasi tepi bawah modul {clearM.toFixed(2)} m di atas muka tanah.</li>
              <li><strong>Validasi:</strong> Kedalaman final dikunci setelah uji tanah Sondir/CPT.</li>
            </ul>
          </div>
        </div>
      </div>

      {/* Bottom-pinned A4 Footer / Official CAD Kop Gambar */}
      <div style={{ flex: 1 }} />
      {titleBlock ? (
        titleBlock
      ) : (
        <div
          style={{
            borderTop: "1px solid #cbd5e1",
            paddingTop: 6,
            display: "flex",
            justifyContent: "space-between",
            fontSize: 8.5,
            color: "#64748b",
          }}
        >
          <span>Sonus Studio · PT Solar Nusantara Indonesia — Pra-Desain Struktur Mounting &amp; Fondasi (SNI 1727:2020)</span>
          <span>Halaman {pageNumber} dari {totalPages}</span>
        </div>
      )}
    </div>
  );
}
