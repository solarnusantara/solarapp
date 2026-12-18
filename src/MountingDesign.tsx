import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import * as api from "./api";
import { createRendererSafe, releaseRenderer, WebGLUnavailable } from "./webglSafe";
import {
  Download,
  RefreshCw,
  Layers,
  Box,
  Ruler,
  ShieldCheck,
  Wrench,
} from "lucide-react";

type Props = {
  lang: "en" | "id";
  projectId?: string | null;
  projectName?: string | null;
};

type MountSystem = "ground-2p-double" | "ground-2p-single" | "rooftop-flush";
type FoundationCondition = "concrete-anchor" | "soil-bored-pile" | "soil-strip-footing";

const pageStyle: React.CSSProperties = {
  color: "var(--text, #e8eef9)",
  display: "grid",
  gap: 16,
  paddingBottom: 24,
};

const cardStyle: React.CSSProperties = {
  background: "var(--panel, #111a17)",
  border: "1px solid var(--border, #293a33)",
  borderRadius: 14,
  padding: 18,
};

const fieldStyle: React.CSSProperties = {
  display: "grid",
  gap: 5,
  color: "var(--muted, #9eb2a8)",
  fontSize: 12,
};

const inputStyle: React.CSSProperties = {
  width: "100%",
  boxSizing: "border-box",
  padding: "8px 10px",
  borderRadius: 8,
  border: "1px solid var(--border, #35463f)",
  background: "#0c1210",
  color: "#e8eef9",
  fontSize: 13,
  fontFamily: "inherit",
};

const btnStyle: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 6,
  padding: "8px 13px",
  borderRadius: 8,
  border: "1px solid var(--border, #35463f)",
  background: "#18231e",
  color: "#e8eef9",
  cursor: "pointer",
  fontSize: 12,
  fontWeight: 600,
};

const primaryBtnStyle: React.CSSProperties = {
  ...btnStyle,
  background: "#b5f36b",
  color: "#09130d",
  border: "1px solid #b5f36b",
};

function Mounting3DPreview({
  mountSystem,
  foundation,
  tiltDeg,
  frontClearanceM,
  modW,
  modH,
  rowsPerTable,
  postSpanM,
  corrosionSpec,
}: {
  mountSystem: MountSystem;
  foundation: FoundationCondition;
  tiltDeg: number;
  frontClearanceM: number;
  modW: number;
  modH: number;
  rowsPerTable: number;
  postSpanM: number;
  corrosionSpec: string;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [webglError, setWebglError] = useState(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    setWebglError(false);

    const w = el.clientWidth || 640;
    const h = el.clientHeight || 420;
    const renderer = createRendererSafe({ antialias: true, alpha: false, preserveDrawingBuffer: true });
    if (!renderer) {
      setWebglError(true);
      return;
    }
    renderer.setSize(w, h);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    el.innerHTML = "";
    el.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#0b1318");

    const camera = new THREE.PerspectiveCamera(40, w / h, 0.1, 120);
    camera.position.set(6.8, 4.4, 7.6);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.target.set(0, 1.35, 0);
    controls.update();

    // Lighting
    scene.add(new THREE.AmbientLight(0xdbeafe, 0.85));
    const sun = new THREE.DirectionalLight(0xfff7ed, 1.45);
    sun.position.set(10, 14, 8);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    scene.add(sun);

    const fill = new THREE.DirectionalLight(0x93c5fd, 0.45);
    fill.position.set(-8, 6, -6);
    scene.add(fill);

    // Ground plane & grid
    const isConcrete = foundation === "concrete-anchor";
    const groundMat = new THREE.MeshStandardMaterial({
      color: isConcrete ? 0x64748b : 0x3b4d3b,
      roughness: 0.9,
      metalness: 0.05,
    });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(24, 24), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    const grid = new THREE.GridHelper(18, 18, 0x334155, 0x1e293b);
    grid.position.y = 0.005;
    scene.add(grid);

    // Materials
    const steelMat = new THREE.MeshStandardMaterial({
      color: corrosionSpec.includes("Aluminium") ? 0xd1d5db : 0x94a3b8,
      metalness: 0.65,
      roughness: 0.35,
    });
    const railMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      metalness: 0.72,
      roughness: 0.28,
    });
    const clampMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      metalness: 0.8,
      roughness: 0.2,
    });
    const concreteMat = new THREE.MeshStandardMaterial({
      color: 0x9ca3af,
      roughness: 0.88,
      metalness: 0.05,
    });
    const pvFrameMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      metalness: 0.7,
      roughness: 0.3,
    });

    // Procedural PV cell texture
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 512;
    const ctx = c.getContext("2d");
    if (ctx) {
      ctx.fillStyle = "#0f294d";
      ctx.fillRect(0, 0, 256, 512);
      ctx.strokeStyle = "#2b5c9e";
      ctx.lineWidth = 2;
      for (let i = 1; i < 6; i++) {
        ctx.beginPath();
        ctx.moveTo((256 / 6) * i, 0);
        ctx.lineTo((256 / 6) * i, 512);
        ctx.stroke();
      }
      for (let j = 1; j < 22; j++) {
        ctx.beginPath();
        ctx.moveTo(0, (512 / 22) * j);
        ctx.lineTo(256, (512 / 22) * j);
        ctx.stroke();
      }
      ctx.strokeStyle = "#94a3b8";
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(0, 256);
      ctx.lineTo(256, 256);
      ctx.stroke();
    }
    const pvTex = new THREE.CanvasTexture(c);
    const pvCellMat = new THREE.MeshStandardMaterial({
      map: pvTex,
      metalness: 0.35,
      roughness: 0.22,
    });

    // Representative bay geometry: 4 columns × rowsPerTable (default 2P)
    const demoCols = 4;
    const gap = 0.025;
    const bayLength = demoCols * modW + (demoCols - 1) * gap; // ~4.6m
    const slopeLen = rowsPerTable * modH + (rowsPerTable - 1) * gap; // ~4.79m for 2P
    const tiltRad = (Math.max(2, Math.min(35, tiltDeg)) * Math.PI) / 180;
    const horizDepth = slopeLen * Math.cos(tiltRad);
    const rise = slopeLen * Math.sin(tiltRad);
    const clearH = mountSystem === "rooftop-flush" ? 0.18 : Math.max(0.4, frontClearanceM);

    // Z coordinates: Front = +horizDepth/2 (lower edge), Rear = -horizDepth/2 (upper edge)
    const zFrontEdge = horizDepth / 2;
    const zRearEdge = -horizDepth / 2;

    // 2 A-frame leg sets spaced along X (representative of postSpanM)
    const frameSpan = Math.min(postSpanM, bayLength * 0.72);
    const frameXs = [-frameSpan / 2, frameSpan / 2];

    const zFrontPost = zFrontEdge - horizDepth * 0.2;
    const zRearPost = zRearEdge + horizDepth * 0.2;
    const yAtZ = (z: number) => {
      const fracFromFront = (zFrontEdge - z) / Math.max(0.01, horizDepth);
      return clearH + fracFromFront * rise;
    };

    const yFrontPostTop = yAtZ(zFrontPost) - 0.08;
    const yRearPostTop = yAtZ(zRearPost) - 0.08;

    const addBeam = (p1: THREE.Vector3, p2: THREE.Vector3, thick: number, mat: THREE.Material) => {
      const dir = new THREE.Vector3().subVectors(p2, p1);
      const len = dir.length();
      if (len < 0.01) return;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(thick, len, thick), mat);
      mesh.position.copy(p1).addScaledVector(dir, 0.5);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      scene.add(mesh);
    };

    if (mountSystem === "rooftop-flush") {
      // Metal roof deck underneath
      const roof = new THREE.Mesh(
        new THREE.BoxGeometry(bayLength + 1.2, 0.08, horizDepth + 1.2),
        new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.6, metalness: 0.3 })
      );
      roof.position.set(0, 0.04, 0);
      roof.receiveShadow = true;
      scene.add(roof);
    } else {
      frameXs.forEach((fx) => {
        // Foundation under each leg set
        if (foundation === "soil-strip-footing") {
          const strip = new THREE.Mesh(
            new THREE.BoxGeometry(0.45, 0.34, Math.abs(zFrontPost - zRearPost) + 0.75),
            concreteMat
          );
          strip.position.set(fx, 0.17, (zFrontPost + zRearPost) / 2);
          strip.castShadow = true;
          strip.receiveShadow = true;
          scene.add(strip);
        } else if (foundation === "soil-bored-pile") {
          const postZs = mountSystem === "ground-2p-single" ? [0] : [zFrontPost, zRearPost];
          postZs.forEach((pz) => {
            const pile = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.35, 18), concreteMat);
            pile.position.set(fx, 0.175, pz);
            pile.castShadow = true;
            pile.receiveShadow = true;
            scene.add(pile);
          });
        }

        const baseY = foundation === "concrete-anchor" ? 0.01 : 0.34;

        // Adjustable Base Plates
        const baseZs = mountSystem === "ground-2p-single" ? [0] : [zFrontPost, zRearPost];
        baseZs.forEach((bz) => {
          const plate = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.025, 0.24), clampMat);
          plate.position.set(fx, baseY + 0.012, bz);
          scene.add(plate);
          const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.12, 0.11), steelMat);
          bracket.position.set(fx, baseY + 0.07, bz);
          scene.add(bracket);
        });

        // Vertical posts + Diagonal bracing
        if (mountSystem === "ground-2p-single") {
          const midTopY = yAtZ(0) - 0.08;
          addBeam(new THREE.Vector3(fx, baseY, 0), new THREE.Vector3(fx, midTopY, 0), 0.1, steelMat);
          addBeam(
            new THREE.Vector3(fx, baseY + 0.35, 0),
            new THREE.Vector3(fx, yFrontPostTop - 0.04, zFrontPost),
            0.055,
            steelMat
          );
          addBeam(
            new THREE.Vector3(fx, baseY + 0.35, 0),
            new THREE.Vector3(fx, yRearPostTop - 0.04, zRearPost),
            0.055,
            steelMat
          );
        } else {
          // Double-post A-Frame (matches user reference diagram!)
          addBeam(
            new THREE.Vector3(fx, baseY, zFrontPost),
            new THREE.Vector3(fx, yFrontPostTop, zFrontPost),
            0.075,
            steelMat
          );
          addBeam(
            new THREE.Vector3(fx, baseY, zRearPost),
            new THREE.Vector3(fx, yRearPostTop, zRearPost),
            0.075,
            steelMat
          );
          // Diagonal brace from rear base to mid-rafter + front base to rear top
          addBeam(
            new THREE.Vector3(fx, baseY + 0.15, zRearPost),
            new THREE.Vector3(fx, yAtZ(0) - 0.08, 0),
            0.05,
            steelMat
          );
          addBeam(
            new THREE.Vector3(fx, baseY + 0.25, zFrontPost),
            new THREE.Vector3(fx, yRearPostTop - 0.18, zRearPost),
            0.045,
            steelMat
          );
          // Triangle jointer gusset at rear top
          const jointer = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.16, 0.16), clampMat);
          jointer.position.set(fx, yRearPostTop - 0.03, zRearPost);
          scene.add(jointer);
        }

        // Inclined Rafter Beam
        addBeam(
          new THREE.Vector3(fx, yAtZ(zFrontEdge) - 0.07, zFrontEdge),
          new THREE.Vector3(fx, yAtZ(zRearEdge) - 0.07, zRearEdge),
          0.075,
          steelMat
        );
      });
    }

    // Horizontal Purlins / Rails (2 rails per module row => 4 rails for 2P)
    const railFractions: number[] = [];
    for (let r = 0; r < rowsPerTable; r++) {
      const rowStart = (r * (modH + gap)) / slopeLen;
      const rowSpan = modH / slopeLen;
      railFractions.push(rowStart + rowSpan * 0.22);
      railFractions.push(rowStart + rowSpan * 0.78);
    }

    railFractions.forEach((f) => {
      const z = zFrontEdge - f * horizDepth;
      const y = clearH + f * rise - 0.03;
      const rail = new THREE.Mesh(new THREE.BoxGeometry(bayLength + 0.24, 0.048, 0.048), railMat);
      rail.position.set(0, y, z);
      rail.rotation.x = tiltRad;
      rail.castShadow = true;
      scene.add(rail);

      // End clamps (left & right)
      [-bayLength / 2 - 0.02, bayLength / 2 + 0.02].forEach((cx) => {
        const endC = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.06, 0.06), clampMat);
        endC.position.set(cx, y + 0.025, z);
        endC.rotation.x = tiltRad;
        scene.add(endC);
      });

      // Mid clamps between columns
      for (let col = 1; col < demoCols; col++) {
        const mx = -bayLength / 2 + col * (modW + gap) - gap / 2;
        const midC = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.06, 0.06), clampMat);
        midC.position.set(mx, y + 0.025, z);
        midC.rotation.x = tiltRad;
        scene.add(midC);
      }
    });

    // PV Modules (leave 2 left columns semi-transparent or offset? No — show 3 columns solid + 1 column exposed skeleton on the left so user can clearly see the A-frame & rails just like the reference image!)
    const solidStartCol = 1; // Leave col 0 open to expose A-frame, triangle jointer, rails & clamps!
    for (let r = 0; r < rowsPerTable; r++) {
      const slopeCenter = r * (modH + gap) + modH / 2;
      const f = slopeCenter / slopeLen;
      const z = zFrontEdge - f * horizDepth;
      const y = clearH + f * rise + 0.025;
      for (let col = solidStartCol; col < demoCols; col++) {
        const px = -bayLength / 2 + col * (modW + gap) + modW / 2;
        const panelGroup = new THREE.Group();
        panelGroup.position.set(px, y, z);
        panelGroup.rotation.x = tiltRad;

        const frame = new THREE.Mesh(new THREE.BoxGeometry(modW, 0.032, modH), pvFrameMat);
        frame.castShadow = true;
        panelGroup.add(frame);

        const glass = new THREE.Mesh(new THREE.BoxGeometry(modW - 0.04, 0.036, modH - 0.04), pvCellMat);
        panelGroup.add(glass);

        scene.add(panelGroup);
      }
    }

    let animId = 0;
    const animate = () => {
      animId = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    const onResize = () => {
      if (!el) return;
      const nw = el.clientWidth || 640;
      const nh = el.clientHeight || 420;
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
    };
    window.addEventListener("resize", onResize);

    return () => {
      window.removeEventListener("resize", onResize);
      cancelAnimationFrame(animId);
      controls.dispose();
      pvTex.dispose();
      releaseRenderer(renderer);
    };
  }, [mountSystem, foundation, tiltDeg, frontClearanceM, modW, modH, rowsPerTable, postSpanM, corrosionSpec]);

  if (webglError) {
    return <WebGLUnavailable />;
  }

  return (
    <div style={{ position: "relative", width: "100%", height: 420, borderRadius: 12, overflow: "hidden", border: "1px solid #263630" }}>
      <div ref={containerRef} style={{ width: "100%", height: "100%" }} />
      <div
        style={{
          position: "absolute",
          left: 12,
          bottom: 12,
          background: "rgba(9, 15, 22, 0.85)",
          border: "1px solid #334155",
          borderRadius: 8,
          padding: "6px 10px",
          fontSize: 11,
          color: "#cbd5e1",
          pointerEvents: "none",
        }}
      >
        Drag untuk orbit 3D · Scroll untuk zoom · Sisi kiri dibuka 1 kolom agar rangka A-Frame, Triangle Jointer & Rail terlihat jelas
      </div>
    </div>
  );
}

export default function MountingDesign({ lang, projectId = null, projectName = null }: Props) {
  const isId = lang === "id";
  const [syncing, setSyncing] = useState(false);
  const [syncSource, setSyncSource] = useState<string>("Manual");
  const [activeView, setActiveView] = useState<"both" | "2d" | "3d">("both");

  // Engineering Parameters (auto-synced from active project)
  const [mountSystem, setMountSystem] = useState<MountSystem>("ground-2p-double");
  const [foundation, setFoundation] = useState<FoundationCondition>("soil-bored-pile");
  const [panels, setPanels] = useState<number>(320);
  const [moduleWatts, setModuleWatts] = useState<number>(625);
  const [panelWidthM, setPanelWidthM] = useState<number>(1.134);
  const [panelHeightM, setPanelHeightM] = useState<number>(2.382);
  const [tiltDeg, setTiltDeg] = useState<number>(10);
  const [frontClearanceM, setFrontClearanceM] = useState<number>(1.05);
  const [tableCount, setTableCount] = useState<number>(10);
  const [rowsPerTable, setRowsPerTable] = useState<number>(2); // 2P
  const [colsPerTable, setColsPerTable] = useState<number>(16);
  const [postSpanM, setPostSpanM] = useState<number>(3.05);
  const [railStockM, setRailStockM] = useState<number>(4.2);
  const [wastePct, setWastePct] = useState<number>(5);
  const [windSpeedMs, setWindSpeedMs] = useState<number>(32);
  const [corrosionSpec, setCorrosionSpec] = useState<string>("Baja HDG ≥ 85 µm + Rail Alu 6005-T5 + Baut SUS316");

  // Auto-sync from active project in PostgreSQL
  const loadFromProject = async () => {
    if (!projectId) return;
    setSyncing(true);
    try {
      const ld: any = (await api.fetchProjectLayout(projectId)) || {};
      const settings = ld.settings || {};
      const segs: any[] = Array.isArray(ld.segments) ? ld.segments : [];
      const allPanels: any[] =
        segs.length > 0
          ? segs.filter((s) => s.visible !== false).flatMap((s) => s.panels || [])
          : Array.isArray(ld.panels)
          ? ld.panels
          : [];

      const totalMods = allPanels.length > 0 ? allPanels.length : 0;
      if (totalMods > 0) setPanels(totalMods);

      const wp = Number(segs[0]?.moduleWatts || settings.watts || settings.panelWatts || 625);
      if (wp > 0) setModuleWatts(wp);

      const mw = Number(segs[0]?.moduleWidth || settings.moduleWidth || 1134);
      const mh = Number(segs[0]?.moduleHeight || settings.moduleHeight || 2382);
      const isLandscape = (segs[0]?.orientation || settings.orientation) === "landscape";
      const effW = (isLandscape ? mh : mw) / 1000;
      const effH = (isLandscape ? mw : mh) / 1000;
      if (effW > 0.3 && effW < 3) setPanelWidthM(Number(effW.toFixed(3)));
      if (effH > 0.3 && effH < 3) setPanelHeightM(Number(effH.toFixed(3)));

      const t = Number(segs[0]?.tilt ?? settings.tilt ?? 10);
      if (t >= 0 && t <= 45) setTiltDeg(t);

      const isGround = settings.system === "Ground-mounted";
      setMountSystem(isGround ? "ground-2p-double" : "rooftop-flush");

      if (settings.roof3d?.wallHeightM && isGround) {
        setFrontClearanceM(Number(settings.roof3d.wallHeightM));
      }

      // Infer clean table layout
      if (totalMods === 320 && isGround) {
        setRowsPerTable(2);
        setColsPerTable(16);
        setTableCount(10);
      } else if (totalMods > 0) {
        const rpt = isGround ? 2 : 1;
        const cpt = Math.min(20, Math.max(4, Math.round(Math.sqrt(totalMods / rpt) * 1.4)));
        const tc = Math.max(1, Math.ceil(totalMods / (rpt * cpt)));
        setRowsPerTable(rpt);
        setColsPerTable(cpt);
        setTableCount(tc);
      }

      setSyncSource(projectName || projectId);
    } catch {
      setSyncSource("Fallback Manual");
    } finally {
      setSyncing(false);
    }
  };

  useEffect(() => {
    loadFromProject();
  }, [projectId]);

  // Core Engineering Calculations
  const calc = useMemo(() => {
    const gapM = 0.025;
    const totalKw = (panels * moduleWatts) / 1000;
    const tableLenM = colsPerTable * panelWidthM + Math.max(0, colsPerTable - 1) * gapM;
    const slopeLenM = rowsPerTable * panelHeightM + Math.max(0, rowsPerTable - 1) * gapM;
    const tiltRad = (tiltDeg * Math.PI) / 180;
    const horizDepthM = slopeLenM * Math.cos(tiltRad);
    const riseM = slopeLenM * Math.sin(tiltRad);
    const clearM = mountSystem === "rooftop-flush" ? 0.15 : frontClearanceM;
    const rearHeightM = clearM + riseM;

    // Inter-row spacing (anti-shading solstice 21 Jun 09:00 at ~6.4° LS)
    const minShadowGapM = Number((riseM * 1.85).toFixed(2));
    const recommendedRowGapM = Math.max(1.5, Math.ceil(minShadowGapM * 2) / 2);
    const pitchM = horizDepthM + recommendedRowGapM;

    // Frames / Legs
    const baysPerTable = Math.max(1, Math.ceil(tableLenM / Math.max(1.5, postSpanM)));
    const framesPerTable = baysPerTable + 1;
    const totalFrames = mountSystem === "rooftop-flush" ? 0 : framesPerTable * tableCount;
    const postsPerFrame = mountSystem === "ground-2p-double" ? 2 : mountSystem === "ground-2p-single" ? 1 : 0;
    const totalFoundationPoints = totalFrames * postsPerFrame;
    const stripBlocks = foundation === "soil-strip-footing" ? totalFrames : totalFoundationPoints;

    // Rails & Clamps
    const railsPerTable = rowsPerTable * 2;
    const railPerTableM = railsPerTable * (tableLenM + 0.2);
    const totalRailNetM = railPerTableM * tableCount;
    const totalRailWithWasteM = totalRailNetM * (1 + Math.max(0, wastePct) / 100);
    const railSticks = Math.ceil(totalRailWithWasteM / Math.max(1, railStockM));
    const railSplices = Math.max(0, railSticks - railsPerTable * tableCount);

    const endClampsPerTable = railsPerTable * 2;
    const totalEndClamps = endClampsPerTable * tableCount;
    const midClampsPerTable = railsPerTable * Math.max(0, colsPerTable - 1);
    const totalMidClamps = midClampsPerTable * tableCount;
    const groundingLugs = railsPerTable * tableCount;

    // Steel weight estimate (coastal ground-mount 2P = ~34–38 kg/kWp; rooftop = ~10 kg/kWp)
    const kgPerKwp = mountSystem === "ground-2p-double" ? 36 : mountSystem === "ground-2p-single" ? 32 : 10;
    const totalSteelKg = Math.round(totalKw * kgPerKwp);
    const totalModuleAreaM2 = panels * panelWidthM * panelHeightM;

    // Wind pressure q = 0.613 * V^2 (SNI 1727:2020 simplified velocity pressure in N/m2 -> kN/m2)
    const windPressureKnM2 = (0.613 * windSpeedMs * windSpeedMs) / 1000;

    return {
      totalKw,
      tableLenM,
      slopeLenM,
      horizDepthM,
      riseM,
      clearM,
      rearHeightM,
      recommendedRowGapM,
      pitchM,
      baysPerTable,
      framesPerTable,
      totalFrames,
      postsPerFrame,
      totalFoundationPoints,
      stripBlocks,
      railsPerTable,
      totalRailNetM,
      totalRailWithWasteM,
      railSticks,
      railSplices,
      totalEndClamps,
      totalMidClamps,
      groundingLugs,
      kgPerKwp,
      totalSteelKg,
      totalModuleAreaM2,
      windPressureKnM2,
    };
  }, [
    panels,
    moduleWatts,
    panelWidthM,
    panelHeightM,
    tiltDeg,
    frontClearanceM,
    tableCount,
    rowsPerTable,
    colsPerTable,
    postSpanM,
    railStockM,
    wastePct,
    windSpeedMs,
    mountSystem,
    foundation,
  ]);

  const boqRows = useMemo(() => {
    const foundationLabel =
      foundation === "concrete-anchor"
        ? "Chemical Anchor Bolt M12/M16 SUS316 (Kondisi I: Pelat Beton)"
        : foundation === "soil-bored-pile"
        ? "Bored Pile Beton Bertulang Ø300mm × 2,0m K-300 (Kondisi II: Tanah Aluvial)"
        : "Blok Beton Strip Pracetak/Cor K-300 (Kondisi II: Tanah Non-Beton)";

    return [
      {
        code: "M-01",
        item:
          mountSystem === "ground-2p-double"
            ? "Rangka Kaki Segitiga A-Frame (Kaki Depan/Belakang + Rafter + Bracing + Triangle Jointer)"
            : mountSystem === "ground-2p-single"
            ? "Rangka Single-Post H-Pile + Diagonal Bracing + Rafter"
            : "Roof Hook / L-Foot Bracket Atap",
        unit: "set",
        perTable: mountSystem === "rooftop-flush" ? Math.ceil((colsPerTable + 1) * rowsPerTable * 2) : calc.framesPerTable,
        total: mountSystem === "rooftop-flush" ? Math.ceil((colsPerTable + 1) * rowsPerTable * 2 * tableCount) : calc.totalFrames,
        spec: corrosionSpec,
      },
      {
        code: "M-02",
        item: "Adjustable Base Plate (Sepatu Tiang HDG + Baut SUS316)",
        unit: "pcs",
        perTable: calc.framesPerTable * calc.postsPerFrame,
        total: calc.totalFoundationPoints,
        spec: "HDG ≥ 85 µm, tebal pelat ≥ 8 mm",
      },
      {
        code: "M-03",
        item: foundationLabel,
        unit: foundation === "soil-strip-footing" ? "blok" : "titik",
        perTable: foundation === "soil-strip-footing" ? calc.framesPerTable : calc.framesPerTable * calc.postsPerFrame,
        total: calc.stripBlocks,
        spec: foundation === "concrete-anchor" ? "Verifikasi tebal pelat ≥ 15 cm" : "Verifikasi uji Sondir / CPT",
      },
      {
        code: "M-04",
        item: `Rail / Purlin Horizontal (Batang @ ${railStockM} m, incl. ${wastePct}% waste)`,
        unit: "btg",
        perTable: Math.ceil(calc.railSticks / Math.max(1, tableCount)),
        total: calc.railSticks,
        spec: `Total ${calc.totalRailWithWasteM.toFixed(1)} m (${calc.railsPerTable} jalur/meja)`,
      },
      {
        code: "M-05",
        item: "Rail Splice / Connector Kit",
        unit: "pcs",
        perTable: Math.ceil(calc.railSplices / Math.max(1, tableCount)),
        total: calc.railSplices,
        spec: "Alu 6005-T5 + baut SUS316",
      },
      {
        code: "M-06",
        item: "End Clamp Kit (Penjepit Ujung Modul)",
        unit: "pcs",
        perTable: calc.railsPerTable * 2,
        total: calc.totalEndClamps,
        spec: "Anodized Alu + baut SUS316",
      },
      {
        code: "M-07",
        item: "Inter / Mid Clamp Kit (Penjepit Tengah Modul)",
        unit: "pcs",
        perTable: calc.railsPerTable * Math.max(0, colsPerTable - 1),
        total: calc.totalMidClamps,
        spec: "Anodized Alu + grounding pin",
      },
      {
        code: "M-08",
        item: "Grounding Lug & Earthing Clip",
        unit: "pcs",
        perTable: calc.railsPerTable,
        total: calc.groundingLugs,
        spec: "Tembaga tinned / SUS316",
      },
    ];
  }, [calc, foundation, mountSystem, tableCount, colsPerTable, rowsPerTable, railStockM, wastePct, corrosionSpec]);

  const exportCsv = () => {
    const header = ["Kode", "Komponen Mounting", "Satuan", "Per Meja", "Total Proyek", "Spesifikasi"];
    const lines = [
      header.join(","),
      ...boqRows.map((r) => [r.code, `"${r.item}"`, r.unit, r.perTable, r.total, `"${r.spec}"`].join(",")),
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `SonusStudio_Mounting_BoQ_${Math.round(calc.totalKw)}kWp.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const exportCrossSectionDxf = () => {
    // Clean R12 ASCII DXF of the 2D A-Frame Cross Section (coordinates in meters)
    const d = calc.horizDepthM;
    const h1 = calc.clearM;
    const h2 = calc.rearHeightM;
    const xFrontPost = d * 0.2;
    const xRearPost = d * 0.8;
    const yFrontPost = h1 + (h2 - h1) * 0.2;
    const yRearPost = h1 + (h2 - h1) * 0.8;
    const line = (x1: number, y1: number, x2: number, y2: number, layer: string) =>
      `0\nLINE\n8\n${layer}\n10\n${x1.toFixed(3)}\n20\n${y1.toFixed(3)}\n30\n0\n11\n${x2.toFixed(3)}\n21\n${y2.toFixed(3)}\n31\n0\n`;

    let entities = "";
    entities += line(-1.0, 0, d + 1.0, 0, "GROUND");
    entities += line(0, h1, d, h2, "PV_MODULE");
    entities += line(0, h1 - 0.08, d, h2 - 0.08, "RAFTER");
    entities += line(xFrontPost, 0, xFrontPost, yFrontPost - 0.08, "POST_STEEL");
    entities += line(xRearPost, 0, xRearPost, yRearPost - 0.08, "POST_STEEL");
    entities += line(xFrontPost, 0.2, xRearPost, yRearPost - 0.15, "BRACING");
    entities += line(xRearPost, 0.2, d * 0.5, (h1 + h2) / 2 - 0.08, "BRACING");

    const dxf = `0\nSECTION\n2\nENTITIES\n${entities}0\nENDSEC\n0\nEOF\n`;
    const blob = new Blob([dxf], { type: "application/dxf" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `SonusStudio_Mounting_2D_Section_${Math.round(calc.totalKw)}kWp.dxf`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  // 2D Cross-Section SVG coordinates
  const svgW = 640;
  const svgH = 420;
  const scale = 72; // px per meter
  const originX = 120;
  const groundY = 325;
  const pxFrontX = originX;
  const pxRearX = originX + calc.horizDepthM * scale;
  const pxFrontY = groundY - calc.clearM * scale;
  const pxRearY = groundY - calc.rearHeightM * scale;
  const pxFrontPostX = originX + calc.horizDepthM * 0.2 * scale;
  const pxRearPostX = originX + calc.horizDepthM * 0.8 * scale;
  const pxFrontPostY = pxFrontY + (pxRearY - pxFrontY) * 0.2;
  const pxRearPostY = pxFrontY + (pxRearY - pxFrontY) * 0.8;
  const pxMidX = (pxFrontX + pxRearX) / 2;
  const pxMidY = (pxFrontY + pxRearY) / 2;

  return (
    <div style={pageStyle}>
      {/* Header */}
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
        <div>
          <div style={{ color: "#b5f36b", fontSize: 11, fontWeight: 800, letterSpacing: 2 }}>
            MOUNTING &amp; FOUNDATION ENGINEERING
          </div>
          <h1 style={{ fontSize: 26, margin: "6px 0 4px" }}>
            {isId ? "Desain Struktur Mounting 2D & 3D" : "2D & 3D Mounting Structure Design"}
          </h1>
          <p style={{ margin: 0, color: "var(--muted, #9eb2a8)", fontSize: 13 }}>
            {projectId
              ? `Tersinkronisasi otomatis dengan proyek aktif: ${syncSource} (${panels} modul · ${calc.totalKw.toFixed(2)} kWp DC)`
              : "Kalkulator potongan 2D A-Frame, preview 3D rangka mounting & BoQ fondasi."}
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {projectId && (
            <button style={btnStyle} onClick={loadFromProject} disabled={syncing}>
              <RefreshCw size={14} /> {syncing ? "Menyinkronkan..." : "Sync Proyek"}
            </button>
          )}
          <button style={btnStyle} onClick={exportCrossSectionDxf}>
            <Download size={14} /> Export DXF (2D)
          </button>
          <button style={primaryBtnStyle} onClick={exportCsv}>
            <Download size={14} /> Export CSV (BoQ)
          </button>
        </div>
      </header>

      {/* Top KPI Strip */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))", gap: 12 }}>
        <div style={{ ...cardStyle, padding: 14 }}>
          <div style={{ fontSize: 11, color: "#9eb2a8", textTransform: "uppercase" }}>Konfigurasi Meja</div>
          <strong style={{ display: "block", fontSize: 22, marginTop: 4, color: "#b5f36b" }}>
            {tableCount} Meja ({rowsPerTable}P × {colsPerTable})
          </strong>
          <small style={{ color: "#9eb2a8" }}>{panels} modul · {calc.totalKw.toFixed(2)} kWp</small>
        </div>
        <div style={{ ...cardStyle, padding: 14 }}>
          <div style={{ fontSize: 11, color: "#9eb2a8", textTransform: "uppercase" }}>Rangka &amp; Base Plate</div>
          <strong style={{ display: "block", fontSize: 22, marginTop: 4 }}>
            {calc.totalFrames} Set / {calc.totalFoundationPoints} Base
          </strong>
          <small style={{ color: "#9eb2a8" }}>Span {postSpanM} m ({calc.framesPerTable} rangka/meja)</small>
        </div>
        <div style={{ ...cardStyle, padding: 14 }}>
          <div style={{ fontSize: 11, color: "#9eb2a8", textTransform: "uppercase" }}>Total Rail &amp; Clamp</div>
          <strong style={{ display: "block", fontSize: 22, marginTop: 4 }}>
            {calc.railSticks} btg · {calc.totalEndClamps + calc.totalMidClamps} clamp
          </strong>
          <small style={{ color: "#9eb2a8" }}>{calc.totalRailWithWasteM.toFixed(0)} m rail · {calc.totalEndClamps} End / {calc.totalMidClamps} Mid</small>
        </div>
        <div style={{ ...cardStyle, padding: 14 }}>
          <div style={{ fontSize: 11, color: "#9eb2a8", textTransform: "uppercase" }}>Est. Berat Baja &amp; Angin</div>
          <strong style={{ display: "block", fontSize: 22, marginTop: 4 }}>
            {(calc.totalSteelKg / 1000).toFixed(2)} ton
          </strong>
          <small style={{ color: "#9eb2a8" }}>~{calc.kgPerKwp} kg/kWp · q={calc.windPressureKnM2.toFixed(2)} kN/m²</small>
        </div>
      </div>

      {/* Controls Row */}
      <section style={cardStyle}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14, flexWrap: "wrap", gap: 10 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Wrench size={16} color="#b5f36b" />
            <strong style={{ fontSize: 15 }}>Parameter Struktur &amp; Kondisi Lahan</strong>
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            {(["both", "2d", "3d"] as const).map((v) => (
              <button
                key={v}
                style={{
                  ...btnStyle,
                  background: activeView === v ? "#b5f36b" : "#18231e",
                  color: activeView === v ? "#09130d" : "#e8eef9",
                  borderColor: activeView === v ? "#b5f36b" : "#35463f",
                }}
                onClick={() => setActiveView(v)}
              >
                {v === "both" ? "2D + 3D" : v === "2d" ? "Potongan 2D" : "Preview 3D"}
              </button>
            ))}
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(165px, 1fr))", gap: 12 }}>
          <label style={fieldStyle}>
            Tipe Struktur Mounting
            <select style={inputStyle} value={mountSystem} onChange={(e) => setMountSystem(e.target.value as MountSystem)}>
              <option value="ground-2p-double">Ground Mount 2P Double-Post (A-Frame)</option>
              <option value="ground-2p-single">Ground Mount 2P Single-Post + Brace</option>
              <option value="rooftop-flush">Rooftop Flush Rail</option>
            </select>
          </label>

          <label style={fieldStyle}>
            Kondisi Lahan &amp; Fondasi (RFQ)
            <select style={inputStyle} value={foundation} onChange={(e) => setFoundation(e.target.value as FoundationCondition)}>
              <option value="concrete-anchor">Kondisi I: Pelat Beton + Chemical Anchor</option>
              <option value="soil-bored-pile">Kondisi II: Tanah Aluvial + Bored Pile Ø300</option>
              <option value="soil-strip-footing">Kondisi II: Tanah + Blok Beton Strip</option>
            </select>
          </label>

          <label style={fieldStyle}>
            Jumlah Meja (Tables)
            <input style={inputStyle} type="number" min={1} value={tableCount} onChange={(e) => setTableCount(Math.max(1, Number(e.target.value)))} />
          </label>

          <label style={fieldStyle}>
            Susunan Baris / Meja (1P / 2P)
            <input style={inputStyle} type="number" min={1} max={4} value={rowsPerTable} onChange={(e) => setRowsPerTable(Math.max(1, Number(e.target.value)))} />
          </label>

          <label style={fieldStyle}>
            Kolom Modul / Meja
            <input style={inputStyle} type="number" min={2} max={40} value={colsPerTable} onChange={(e) => setColsPerTable(Math.max(2, Number(e.target.value)))} />
          </label>

          <label style={fieldStyle}>
            Sudut Kemiringan / Tilt (°)
            <input style={inputStyle} type="number" min={0} max={35} value={tiltDeg} onChange={(e) => setTiltDeg(Number(e.target.value))} />
          </label>

          <label style={fieldStyle}>
            Elevasi Tepi Bawah (m)
            <input style={inputStyle} type="number" step="0.05" min={0.2} max={2.5} value={frontClearanceM} onChange={(e) => setFrontClearanceM(Number(e.target.value))} />
          </label>

          <label style={fieldStyle}>
            Jarak Antar Rangka / Span (m)
            <input style={inputStyle} type="number" step="0.1" min={1.8} max={4.5} value={postSpanM} onChange={(e) => setPostSpanM(Number(e.target.value))} />
          </label>

          <label style={fieldStyle}>
            Kecepatan Angin SNI 1727 (m/s)
            <input style={inputStyle} type="number" min={15} max={55} value={windSpeedMs} onChange={(e) => setWindSpeedMs(Number(e.target.value))} />
          </label>

          <label style={fieldStyle}>
            Material &amp; Proteksi Korosi
            <select style={inputStyle} value={corrosionSpec} onChange={(e) => setCorrosionSpec(e.target.value)}>
              <option value="Baja HDG ≥ 85 µm + Rail Alu 6005-T5 + Baut SUS316">Pesisir: HDG ≥ 85 µm + Alu 6005-T5 + SUS316</option>
              <option value="Baja Zn-Al-Mg (PosMAC) + Rail Alu 6005-T5 + SUS316">Pesisir: Zn-Al-Mg (PosMAC) + SUS316</option>
              <option value="Full Aluminium 6005-T5 Anodized + Baut SUS304">Inland: Full Aluminium 6005-T5 + SUS304</option>
            </select>
          </label>
        </div>
      </section>

      {/* 2D Cross-Section + 3D Structure Preview */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: activeView === "both" ? "repeat(auto-fit, minmax(460px, 1fr))" : "1fr",
          gap: 16,
        }}
      >
        {(activeView === "both" || activeView === "2d") && (
          <section style={cardStyle}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <Ruler size={16} color="#38bdf8" />
                <strong style={{ fontSize: 14 }}>Gambar Potongan Samping 2D (Cross-Section)</strong>
              </div>
              <span style={{ fontSize: 11, color: "#94a3b8" }}>
                Meja {calc.tableLenM.toFixed(2)}m × {calc.slopeLenM.toFixed(2)}m · Tilt {tiltDeg}°
              </span>
            </div>

            <div style={{ background: "#0b1318", borderRadius: 12, border: "1px solid #263630", overflow: "hidden" }}>
              <svg viewBox={`0 0 ${svgW} ${svgH}`} style={{ width: "100%", height: 420, display: "block" }}>
                <defs>
                  <pattern id="soilHatch" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                    <line x1="0" y1="0" x2="0" y2="12" stroke="#1e293b" strokeWidth="2" />
                  </pattern>
                </defs>

                {/* Ground / Concrete slab */}
                <rect
                  x="0"
                  y={groundY}
                  width={svgW}
                  height={svgH - groundY}
                  fill={foundation === "concrete-anchor" ? "#334155" : "url(#soilHatch)"}
                />
                <line x1="20" y1={groundY} x2={svgW - 20} y2={groundY} stroke="#64748b" strokeWidth="2.5" />

                {/* Foundation representation */}
                {mountSystem !== "rooftop-flush" && foundation === "soil-bored-pile" && (
                  <>
                    <rect x={pxFrontPostX - 13} y={groundY - 10} width={26} height={74} rx={3} fill="#64748b" stroke="#cbd5e1" strokeWidth="1.2" />
                    <rect x={pxRearPostX - 13} y={groundY - 10} width={26} height={74} rx={3} fill="#64748b" stroke="#cbd5e1" strokeWidth="1.2" />
                    <text x={pxRearPostX + 20} y={groundY + 34} fill="#cbd5e1" fontSize="11">Bored Pile Ø300mm</text>
                    <text x={pxRearPostX + 20} y={groundY + 49} fill="#94a3b8" fontSize="10">Kedalaman 1,5–2,5 m (K-300)</text>
                  </>
                )}
                {mountSystem !== "rooftop-flush" && foundation === "soil-strip-footing" && (
                  <>
                    <rect
                      x={pxFrontPostX - 28}
                      y={groundY - 18}
                      width={pxRearPostX - pxFrontPostX + 56}
                      height={36}
                      rx={3}
                      fill="#64748b"
                      stroke="#cbd5e1"
                      strokeWidth="1.4"
                    />
                    <text x={pxMidX} y={groundY + 34} textAnchor="middle" fill="#cbd5e1" fontSize="11">
                      Blok Beton Strip K-300 ({calc.stripBlocks} blok total)
                    </text>
                  </>
                )}
                {mountSystem !== "rooftop-flush" && foundation === "concrete-anchor" && (
                  <>
                    <line x1={pxFrontPostX} y1={groundY} x2={pxFrontPostX} y2={groundY + 26} stroke="#facc15" strokeWidth="3" strokeDasharray="4,2" />
                    <line x1={pxRearPostX} y1={groundY} x2={pxRearPostX} y2={groundY + 26} stroke="#facc15" strokeWidth="3" strokeDasharray="4,2" />
                    <text x={pxMidX} y={groundY + 42} textAnchor="middle" fill="#fde047" fontSize="11">
                      Kondisi I: Pelat Beton Eksisting + Chemical Anchor Bolt M12/M16 SUS316
                    </text>
                  </>
                )}

                {/* Steel Posts & Bracing */}
                {mountSystem !== "rooftop-flush" && (
                  <>
                    {mountSystem === "ground-2p-double" ? (
                      <>
                        {/* Front & Rear Posts */}
                        <line x1={pxFrontPostX} y1={groundY - 4} x2={pxFrontPostX} y2={pxFrontPostY + 6} stroke="#94a3b8" strokeWidth="7" />
                        <line x1={pxRearPostX} y1={groundY - 4} x2={pxRearPostX} y2={pxRearPostY + 6} stroke="#94a3b8" strokeWidth="7" />
                        {/* Diagonal Braces */}
                        <line x1={pxFrontPostX} y1={groundY - 22} x2={pxRearPostX} y2={pxRearPostY + 18} stroke="#64748b" strokeWidth="4" />
                        <line x1={pxRearPostX} y1={groundY - 14} x2={pxMidX} y2={pxMidY + 8} stroke="#64748b" strokeWidth="4" />
                        {/* Triangle Jointer */}
                        <polygon
                          points={`${pxRearPostX - 10},${pxRearPostY + 18} ${pxRearPostX + 6},${pxRearPostY + 4} ${pxRearPostX + 6},${pxRearPostY + 24}`}
                          fill="#e2e8f0"
                        />
                        {/* Adjustable Base Plates */}
                        <rect x={pxFrontPostX - 14} y={groundY - 8} width={28} height={8} fill="#e2e8f0" />
                        <rect x={pxRearPostX - 14} y={groundY - 8} width={28} height={8} fill="#e2e8f0" />
                      </>
                    ) : (
                      <>
                        <line x1={pxMidX} y1={groundY - 4} x2={pxMidX} y2={pxMidY + 6} stroke="#94a3b8" strokeWidth="9" />
                        <line x1={pxMidX} y1={groundY - 30} x2={pxFrontPostX} y2={pxFrontPostY + 6} stroke="#64748b" strokeWidth="4.5" />
                        <line x1={pxMidX} y1={groundY - 30} x2={pxRearPostX} y2={pxRearPostY + 6} stroke="#64748b" strokeWidth="4.5" />
                        <rect x={pxMidX - 16} y={groundY - 8} width={32} height={8} fill="#e2e8f0" />
                      </>
                    )}
                  </>
                )}

                {/* Inclined Rafter */}
                <line x1={pxFrontX} y1={pxFrontY + 8} x2={pxRearX} y2={pxRearY + 8} stroke="#cbd5e1" strokeWidth="6" />

                {/* 4 Rail cross-sections (small squares along rafter) */}
                {[0.12, 0.38, 0.62, 0.88].map((f, idx) => {
                  const rx = pxFrontX + (pxRearX - pxFrontX) * f;
                  const ry = pxFrontY + (pxRearY - pxFrontY) * f + 3;
                  return <rect key={idx} x={rx - 4} y={ry - 4} width={8} height={8} fill="#f8fafc" stroke="#0f172a" strokeWidth="1" />;
                })}

                {/* PV Module Stack (2P) */}
                <line x1={pxFrontX} y1={pxFrontY - 2} x2={pxRearX} y2={pxRearY - 2} stroke="#38bdf8" strokeWidth="8" strokeLinecap="round" />
                <line x1={pxFrontX} y1={pxFrontY - 2} x2={pxRearX} y2={pxRearY - 2} stroke="#1d4ed8" strokeWidth="4" />

                {/* Dimension Lines: Front Clearance */}
                <line x1={pxFrontX - 36} y1={groundY} x2={pxFrontX - 36} y2={pxFrontY} stroke="#b5f36b" strokeWidth="1.5" strokeDasharray="3,3" />
                <text x={pxFrontX - 42} y={(groundY + pxFrontY) / 2} textAnchor="end" fill="#b5f36b" fontSize="11" fontWeight="700">
                  H1 = {calc.clearM.toFixed(2)} m
                </text>
                <text x={pxFrontX - 42} y={(groundY + pxFrontY) / 2 + 13} textAnchor="end" fill="#9eb2a8" fontSize="9.5">
                  (Anti-Genangan)
                </text>

                {/* Dimension Lines: Rear Peak Height */}
                <line x1={pxRearX + 34} y1={groundY} x2={pxRearX + 34} y2={pxRearY} stroke="#38bdf8" strokeWidth="1.5" strokeDasharray="3,3" />
                <text x={pxRearX + 42} y={(groundY + pxRearY) / 2} fill="#38bdf8" fontSize="11" fontWeight="700">
                  H2 = {calc.rearHeightM.toFixed(2)} m
                </text>

                {/* Slope & Tilt Callout */}
                <text x={pxMidX} y={pxMidY - 22} textAnchor="middle" fill="#e2e8f0" fontSize="11.5" fontWeight="700">
                  {rowsPerTable}P Modul ({calc.slopeLenM.toFixed(2)} m) · Tilt {tiltDeg}°
                </text>

                {/* Horizontal Depth Callout */}
                <line x1={pxFrontX} y1={pxRearY - 48} x2={pxRearX} y2={pxRearY - 48} stroke="#94a3b8" strokeWidth="1.2" />
                <text x={pxMidX} y={pxRearY - 54} textAnchor="middle" fill="#cbd5e1" fontSize="11">
                  Lebar Proyeksi: {calc.horizDepthM.toFixed(2)} m · Rekomendasi Pitch Antar Baris: {calc.pitchM.toFixed(2)} m
                </text>

                {/* Callout labels */}
                <text x={24} y={32} fill="#b5f36b" fontSize="12" fontWeight="800">
                  POTONGAN MELINTANG RANGKA MOUNTING (SKALA PROPORSIONAL)
                </text>
                <text x={24} y={48} fill="#94a3b8" fontSize="10.5">
                  Beban Angin SNI 1727:2020 (V = {windSpeedMs} m/s) · {corrosionSpec}
                </text>
              </svg>
            </div>
          </section>
        )}

        {(activeView === "both" || activeView === "3d") && (
          <section style={cardStyle}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <Box size={16} color="#b5f36b" />
                <strong style={{ fontSize: 14 }}>Preview 3D Rangka A-Frame, Rail &amp; Fondasi</strong>
              </div>
              <span style={{ fontSize: 11, color: "#94a3b8" }}>
                1 Bay Representatif ({rowsPerTable}P × 4 Kolom)
              </span>
            </div>
            <Mounting3DPreview
              mountSystem={mountSystem}
              foundation={foundation}
              tiltDeg={tiltDeg}
              frontClearanceM={frontClearanceM}
              modW={panelWidthM}
              modH={panelHeightM}
              rowsPerTable={rowsPerTable}
              postSpanM={postSpanM}
              corrosionSpec={corrosionSpec}
            />
          </section>
        )}
      </div>

      {/* Detailed Mounting BoQ Table */}
      <section style={cardStyle}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, flexWrap: "wrap", gap: 8 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Layers size={16} color="#b5f36b" />
            <strong style={{ fontSize: 15 }}>Bill of Quantities (BoQ) Struktur Mounting &amp; Fondasi</strong>
          </div>
          <span style={{ fontSize: 12, color: "#9eb2a8" }}>
            Basis: {tableCount} meja × ({rowsPerTable}P × {colsPerTable} kolom) = {panels} modul ({calc.totalKw.toFixed(2)} kWp)
          </span>
        </div>

        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead>
              <tr style={{ borderBottom: "1px solid #293a33", color: "#9eb2a8", textAlign: "left" }}>
                <th style={{ padding: "10px 8px" }}>Kode</th>
                <th style={{ padding: "10px 8px" }}>Komponen Struktur</th>
                <th style={{ padding: "10px 8px", textAlign: "right" }}>Per Meja</th>
                <th style={{ padding: "10px 8px", textAlign: "right" }}>Total Proyek</th>
                <th style={{ padding: "10px 8px" }}>Satuan</th>
                <th style={{ padding: "10px 8px" }}>Spesifikasi Teknis</th>
              </tr>
            </thead>
            <tbody>
              {boqRows.map((row) => (
                <tr key={row.code} style={{ borderBottom: "1px solid #1d2b25" }}>
                  <td style={{ padding: "10px 8px", fontFamily: "monospace", color: "#b5f36b" }}>{row.code}</td>
                  <td style={{ padding: "10px 8px", fontWeight: 600 }}>{row.item}</td>
                  <td style={{ padding: "10px 8px", textAlign: "right", color: "#cbd5e1" }}>{row.perTable}</td>
                  <td style={{ padding: "10px 8px", textAlign: "right", fontWeight: 700, color: "#f8fafc" }}>{row.total}</td>
                  <td style={{ padding: "10px 8px", color: "#9eb2a8" }}>{row.unit}</td>
                  <td style={{ padding: "10px 8px", color: "#9eb2a8", fontSize: 12 }}>{row.spec}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Engineering Verification Note */}
      <section style={{ ...cardStyle, borderColor: "#335443", background: "#112219", display: "flex", gap: 12, alignItems: "flex-start" }}>
        <ShieldCheck size={20} color="#b5f36b" style={{ flexShrink: 0, marginTop: 2 }} />
        <div style={{ fontSize: 12.5, color: "#cbd5e1", lineHeight: 1.55 }}>
          <strong style={{ color: "#b5f36b", display: "block", marginBottom: 4 }}>
            Catatan Engineering &amp; Validasi Survei (SNI 1727:2020)
          </strong>
          Estimasi BoQ dan potongan 2D/3D ini adalah <strong>pra-desain indikatif</strong> untuk penawaran budgetary (Skema A &amp; Skema B).
          Dimensi final profil baja, kedalaman <em>bored pile</em> (Kondisi II), dan kapasitas tarik <em>chemical anchor</em> (Kondisi I) wajib
          divalidasi melalui <strong>uji tanah (Sondir/CPT)</strong> atau <strong>verifikasi ketebalan pelat beton eksisting</strong> saat survei lapangan.
        </div>
      </section>
    </div>
  );
}
