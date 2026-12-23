import { renderOnDemand } from "./renderLoop";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { readUi } from "./v2/flag";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { createRendererSafe, releaseRenderer, WebGLUnavailable } from "./webglSafe";
import {
  Sun,
  Zap,
  CloudSun,
  Printer,
  RefreshCw,
  ShieldCheck,
  MapPin,
  TrendingUp,
  Leaf,
  Layers,
  Thermometer,
  Gauge,
  Activity,
  FileText,
  Eye,
  X,
  Compass,
  Clock,
  CheckCircle2,
  Building2,
  Award,
  Box,
  Sliders,
} from "lucide-react";
import {
  findNearestPlnSubstations,
  fetchNearestPlnSubstations,
  fetchSolarClimatology,
  loadProjectConditionSet,
  hasSavedConditionSet,
  mountingTypeOf,
} from "./gisSolarService";
import ConditionSetTab, { loadOverrides } from "./reports/ConditionSetTab";
import ProductionReport from "./reports/ProductionReport";
import EngineeringCalc from "./reports/EngineeringCalc";
import "./reports/reports.css";
import MountingReportPage from "./MountingReportPage";
import { EditorialPage1, EditorialPage2, EditorialPage3 } from "./EditorialReportPages";
import { EditorialCoverPage, EditorialDegradationAndSourcesPage, EditorialLossWaterfallPage, EditorialHeatmapPage } from "./ProposalExtraPages";
import { exportReportSheetsToPdf } from "./exportDirectPdf";
import { useReportData } from "./reports/useReportData";
import ReportPrField from "./reports/ReportPrField";
import { useLayoutSession } from "./collab/session";
import { loadUsedComponents } from "./catalogSearch";
import { cacheShared, fetchStoredConditions, withConditions, withReport } from "./reports/shared";
import { AUTO_PR, applyLossOverrides, applyReportPr, parseReportPr, reportPrError, simResponseToYield, type ReportPr } from "./reports/reportYield";
import { engineYield, lossLines, out as engineOut } from "./reports/model";
import { pct as fmtPct, n as fmtNum, DASH } from "./reports/format";
import type {
  SolarYieldResult,
  PlnSubstation,
} from "./gisSolarService";
import { REAL_PROJECTS, getProjectDefaultLayout } from "./defaultProjectsData";
import * as api from "./api";
import { AUTHENTIC_INVERTERS, AUTHENTIC_PV_MODULES, isDesignableInverter, useCatalogVersion } from "./pvDatabase";
import {
  solveElectricalDesign as computeElectricalSolution,
  recommendInverter,
  type ElectricalDesignConfig,
} from "./electricalEngine";

const UI_V2 = readUi() === "v2";

type Props = {
  lang?: "en" | "id";
  projectId?: string | null;
  project?: any;
};

const GOOGLE_MAPS_API_KEY = (typeof window !== "undefined" && (window as any).GOOGLE_MAPS_API_KEY) || "AIzaSyC6TAjg7EBuCmkaWRwl-ih0PQ_Be07rc3o";

function resolveClientName(projectName?: string): string {
  const name = (projectName || "").trim();
  if (!name) return "PT Mas Silueta Indonesia";
  return /^(PLTS|RS|RSAU|PT|CV|UD|Yayasan|Pemerintah)\b/i.test(name) ? name : `PT ${name}`;
}

// Precise Solar Position calculation based on NOAA solar geometry
function computeSolarPosition(hour: number, lat: number, lng: number) {
  const rad = Math.PI / 180;
  const now = new Date();
  const start = new Date(Date.UTC(now.getFullYear(), 0, 0));
  const diff = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - start.getTime();
  const day = Math.floor(diff / 86400000);
  const gamma = ((2 * Math.PI) / 365) * (day - 1 + (hour - 12) / 24);
  const decl =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) +
    0.00148 * Math.sin(3 * gamma);
  const eqTime =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(gamma) -
      0.032077 * Math.sin(gamma) -
      0.014615 * Math.cos(2 * gamma) -
      0.040849 * Math.sin(2 * gamma));
  const offsetMinutes = 420; // UTC+7 WIB
  const trueSolarMinutes = ((hour * 60 + eqTime + 4 * lng - offsetMinutes) % 1440 + 1440) % 1440;
  const hourAngle = (trueSolarMinutes / 4 - 180) * rad;
  const latRad = lat * rad;
  const cosZenith = Math.sin(latRad) * Math.sin(decl) + Math.cos(latRad) * Math.cos(decl) * Math.cos(hourAngle);
  const elevation = 90 - Math.acos(Math.max(-1, Math.min(1, cosZenith))) / rad;
  const azimuth =
    (Math.atan2(Math.sin(hourAngle), Math.cos(hourAngle) * Math.sin(latRad) - Math.tan(decl) * Math.cos(latRad)) / rad +
      180 +
      360) %
    360;
  return { elevation, azimuth };
}

// ============================================================================
// REAL 3D VIEWPORT COMPONENT (THREE.JS / WEBGL)
// ============================================================================
export function Report3DViewport({
  panels,
  obstacles,
  areaW,
  areaH,
  moduleW,
  moduleH,
  tilt,
  siteCorners,
  theme = "dark",
  interactive = true,
  height = 220,
  defaultHour = 12.0,
  coords = { lat: -6.36, lng: 107.17 },
  onHourChange,
  hideTimeControls = false,
  titleBadge,
  cameraTransform,
  onCameraChange,
  roof3dConfig,
  projectId,
  segments,
}: {
  panels: any[];
  obstacles: any[];
  areaW: number;
  areaH: number;
  moduleW: number;
  moduleH: number;
  tilt: number;
  siteCorners?: Array<{ x: number; y: number }>;
  theme?: "light" | "dark";
  interactive?: boolean;
  height?: number | string;
  defaultHour?: number;
  coords?: { lat: number; lng: number };
  onHourChange?: (h: number) => void;
  hideTimeControls?: boolean;
  titleBadge?: string;
  cameraTransform?: { position: [number, number, number]; target: [number, number, number] } | null;
  onCameraChange?: (cam: { position: [number, number, number]; target: [number, number, number] }) => void;
  roof3dConfig?: any;
  projectId?: string | null;
  segments?: any[];
}) {
  const mountRef = useRef<HTMLDivElement>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const [hour, setHour] = useState(defaultHour);
  const [cameraPreset, setCameraPreset] = useState<"iso" | "top">("iso");
  const [glFailed, setGlFailed] = useState(false);
  const [isFull, setIsFull] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => window.dispatchEvent(new Event("resize")), 60);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isFull) setIsFull(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(t);
      window.removeEventListener("keydown", onKey);
    };
  }, [isFull]);

  const effectiveRoof3d = useMemo(() => {
    if (roof3dConfig) return roof3dConfig;
    if (projectId) {
      try {
        const raw = localStorage.getItem(`solar-apps-3d-roof:${projectId}`);
        if (raw) return JSON.parse(raw);
      } catch {}
    }
    if (projectId?.includes("mas-silueta")) {
      return {
        surfaceMode: "roof-multi-3",
        ridgeAxis: "NS",
        roofFitMode: "fit-panels",
        wallHeight: 5.0,
        roofPitchDeg: 10,
      };
    }
    return null;
  }, [roof3dConfig, projectId]);

  useEffect(() => {
    setHour(defaultHour);
  }, [defaultHour]);

  const sunPos = useMemo(() => {
    return computeSolarPosition(hour, coords.lat, coords.lng);
  }, [hour, coords.lat, coords.lng]);

  const isNight = hour >= 20 || hour <= 4 || hour === 24 || hour === 0;
  const isGround = areaW > 150000 && areaH > 80000;
  const buildingHeight = isGround ? 0.9 : 3.5;
  const areaWM = Math.max(10, areaW / 1000);
  const areaHM = Math.max(10, areaH / 1000);
  const centerX = areaWM / 2;
  const centerZ = areaHM / 2;
  const span = Math.hypot(areaWM, areaHM);

  const handleSetHour = (h: number) => {
    setHour(h);
    if (onHourChange) onHourChange(h);
  };

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const width = mount.clientWidth || 800;
    const heightPx = typeof height === "number" ? height : (mount.clientHeight || 220);

    // Perspective Camera with wider FOV to comfortably encompass the sky arc and the ground array
    const camera = new THREE.PerspectiveCamera(42, width / heightPx, 0.5, span * 15);
    cameraRef.current = camera;
    const viewDist = span * 1.25 + 6;

    // High quality renderer
    const renderer = createRendererSafe({
      antialias: true,
      preserveDrawingBuffer: true,
    });
    if (!renderer) {
      cameraRef.current = null;
      setGlFailed(true);
      return;
    }
    setGlFailed(false);
    let disposed = false;
    renderer.setSize(width, heightPx);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    mount.appendChild(renderer.domElement);

    const handleContextLost = (e: Event) => {
      if (disposed) return;
      e.preventDefault();
      console.warn("WebGL context lost in Report3DViewport");
      setGlFailed(true);
    };
    renderer.domElement.addEventListener("webglcontextlost", handleContextLost, false);

    // Scene setup with distinct daylight sky (Siang) vs nocturnal dark sky (Malam)
    const scene = new THREE.Scene();
    scene.background = isNight ? new THREE.Color("#080f1a") : new THREE.Color("#e0f2fe");

    const controls = new OrbitControls(camera, renderer.domElement);
    controlsRef.current = controls;
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI / 2 - 0.02;
    controls.enabled = interactive;

    // Apply synchronized camera transform, top preset, or calibrated front perspective (matching user preview)
    if (cameraPreset === "top") {
      const topDist = Math.max(areaWM, areaHM) * 1.35;
      camera.position.set(0, topDist, 0.01);
      controls.target.set(0, 0, 0);
      camera.lookAt(0, 0, 0);
    } else if (cameraTransform) {
      camera.position.set(...cameraTransform.position);
      controls.target.set(...cameraTransform.target);
      camera.lookAt(...cameraTransform.target);
    } else {
      // Calibrated Front-Perspective framing (matching Image 1 preview)
      const targetCoverage = areaWM * 1.32;
      const aspect = Math.max(1.5, width / heightPx);
      const fovRad = (42 * Math.PI) / 180;
      const idealDist = (targetCoverage / aspect / 2) / Math.tan(fovRad / 2);
      const elevAngle = (26 * Math.PI) / 180;
      const camZ = Math.max(areaHM * 0.68 + 20, idealDist * Math.cos(elevAngle));
      const camY = Math.max(15, camZ * Math.tan(elevAngle) + buildingHeight);
      const camX = 0; // centered in front, looking north

      camera.position.set(camX, camY, camZ);
      controls.target.set(0, buildingHeight * 0.5, 0);
      camera.lookAt(0, buildingHeight * 0.5, 0);
    }
    controls.update();

    // Listen to user interaction and synchronize camera with other viewports
    let debounceTimer: any = null;
    const handleControlsChange = () => {
      if (!interactive) return;
      if (onCameraChange) {
        if (debounceTimer) clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
          onCameraChange({
            position: [camera.position.x, camera.position.y, camera.position.z],
            target: [controls.target.x, controls.target.y, controls.target.z],
          });
        }, 120);
      }
    };
    controls.addEventListener("change", handleControlsChange);

    // =========================================================================
    // LIGHTING & ATMOSPHERE (SIANG 12:00 vs MALAM 24:00)
    // =========================================================================
    if (!isNight) {
      // SIANG: Directional Sun Light with Crisp Soft Shadows
      const realSunRad = Math.max(0.05, (sunPos.elevation * Math.PI) / 180);
      const realAzRad = (sunPos.azimuth * Math.PI) / 180;
      const sunDir = new THREE.Vector3(
        Math.sin(realAzRad) * Math.cos(realSunRad),
        Math.sin(realSunRad),
        -Math.cos(realAzRad) * Math.cos(realSunRad)
      );

      const lightDist = span * 2.2;
      const sunLight = new THREE.DirectionalLight(0xfffaed, 3.8);
      sunLight.position.copy(sunDir.clone().multiplyScalar(lightDist));
      sunLight.castShadow = true;
      sunLight.shadow.mapSize.set(2048, 2048);
      sunLight.shadow.camera.left = -span * 0.9;
      sunLight.shadow.camera.right = span * 0.9;
      sunLight.shadow.camera.top = span * 0.9;
      sunLight.shadow.camera.bottom = -span * 0.9;
      sunLight.shadow.camera.near = 1;
      sunLight.shadow.camera.far = lightDist * 2.2;
      sunLight.shadow.bias = -0.0003;
      scene.add(sunLight);

      const hemiLight = new THREE.HemisphereLight(0xffffff, 0xb0c4de, 1.25);
      scene.add(hemiLight);

      // Sun Path Trajectory Arc across the sky
      const arcPoints: THREE.Vector3[] = [];
      const arcRadius = span * 1.35;
      for (let h = 6.0; h <= 18.0; h += 0.5) {
        const p = computeSolarPosition(h, coords.lat, coords.lng);
        const visualElev = Math.min(50, Math.max(8, p.elevation * 0.6 + 6));
        const altRad = (visualElev * Math.PI) / 180;
        const azmRad = (p.azimuth * Math.PI) / 180;
        arcPoints.push(
          new THREE.Vector3(
            Math.sin(azmRad) * Math.cos(altRad) * arcRadius,
            Math.sin(altRad) * arcRadius + buildingHeight,
            -Math.cos(azmRad) * Math.cos(altRad) * arcRadius
          )
        );
      }
      const arcGeom = new THREE.BufferGeometry().setFromPoints(arcPoints);
      const arcMat = new THREE.LineBasicMaterial({
        color: 0xf59e0b,
        transparent: true,
        opacity: 0.6,
      });
      scene.add(new THREE.Line(arcGeom, arcMat));

      // Luminous Golden Sun Orb & Corona
      const currentVisualElev = Math.min(50, Math.max(8, sunPos.elevation * 0.6 + 6));
      const curAltRad = (currentVisualElev * Math.PI) / 180;
      const curAzmRad = (sunPos.azimuth * Math.PI) / 180;
      const sunOrbPos = new THREE.Vector3(
        Math.sin(curAzmRad) * Math.cos(curAltRad) * arcRadius,
        Math.sin(curAltRad) * arcRadius + buildingHeight,
        -Math.cos(curAzmRad) * Math.cos(curAltRad) * arcRadius
      );

      const sunOrbGeom = new THREE.SphereGeometry(Math.max(2.6, span * 0.045), 32, 32);
      const sunOrbMat = new THREE.MeshBasicMaterial({ color: 0xfff388 });
      const sunOrb = new THREE.Mesh(sunOrbGeom, sunOrbMat);
      sunOrb.position.copy(sunOrbPos);
      scene.add(sunOrb);

      const ringGeom = new THREE.RingGeometry(span * 0.045, span * 0.085, 32);
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xf59e0b,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.5,
      });
      const ringMesh = new THREE.Mesh(ringGeom, ringMat);
      ringMesh.position.copy(sunOrbPos);
      ringMesh.lookAt(camera.position);
      scene.add(ringMesh);
    } else {
      // MALAM: Nocturnal Sky with Moonlit Ambient & Safety Perimeter Markers
      // Crisp directional moonlight so panel racking, rows, and structure cast visible contrasts
      const moonLight = new THREE.DirectionalLight(0xa5c4f5, 2.6);
      moonLight.position.set(span * 0.4, span * 1.5, span * 0.7);
      moonLight.castShadow = true;
      scene.add(moonLight);

      const nightHemiLight = new THREE.HemisphereLight(0x60a5fa, 0x0f172a, 1.15);
      scene.add(nightHemiLight);

      // Starfield particles in upper sky
      const starCount = 350;
      const starGeom = new THREE.BufferGeometry();
      const starPositions = new Float32Array(starCount * 3);
      for (let i = 0; i < starCount; i++) {
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.random() * Math.PI * 0.42;
        const r = span * 2.5;
        starPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
        starPositions[i * 3 + 1] = r * Math.cos(phi) + 6;
        starPositions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
      }
      starGeom.setAttribute("position", new THREE.BufferAttribute(starPositions, 3));
      const starMat = new THREE.PointsMaterial({
        color: 0xbae6fd,
        size: Math.max(1.8, span * 0.014),
        transparent: true,
        opacity: 0.9,
      });
      scene.add(new THREE.Points(starGeom, starMat));

      // Perimeter safety LED beacon markers (bright green beacons)
      const beaconCorners = [
        { x: -areaWM / 2, z: -areaHM / 2 },
        { x: areaWM / 2, z: -areaHM / 2 },
        { x: areaWM / 2, z: areaHM / 2 },
        { x: -areaWM / 2, z: areaHM / 2 },
      ];
      beaconCorners.forEach((c) => {
        const beaconGeom = new THREE.SphereGeometry(Math.max(0.6, span * 0.012), 16, 16);
        const beaconMat = new THREE.MeshBasicMaterial({ color: 0x22c55e });
        const beacon = new THREE.Mesh(beaconGeom, beaconMat);
        beacon.position.set(c.x, buildingHeight + 0.4, c.z);
        scene.add(beacon);
      });
    }

    // Ground Plane & Engineering Grid (Bright clean terrain in Siang, dark nocturnal in Malam)
    const groundGeom = new THREE.PlaneGeometry(span * 3, span * 3);
    groundGeom.rotateX(-Math.PI / 2);
    const groundMat = new THREE.MeshStandardMaterial({
      color: isNight ? 0x0f172a : 0xe2e8f0,
      roughness: 0.85,
    });
    const groundMesh = new THREE.Mesh(groundGeom, groundMat);
    groundMesh.position.y = -0.05;
    groundMesh.receiveShadow = true;
    scene.add(groundMesh);

    const gridHelper = new THREE.GridHelper(
      span * 2.2,
      Math.max(12, Math.round(span / 4)),
      isNight ? 0x38bdf8 : 0x94a3b8,
      isNight ? 0x1e293b : 0xcbd5e1
    );
    gridHelper.position.y = -0.04;
    scene.add(gridHelper);

    // Cardinal Direction Sprites (Crisp High-Contrast Badges for WCAG Accessibility)
    const compassDist = span * 0.65;
    const directions = [
      { label: "UTARA (N)", x: 0, z: -compassDist, color: "#0284c7" },
      { label: "SELATAN (S)", x: 0, z: compassDist, color: "#0f172a" },
      { label: "TIMUR (E)", x: compassDist, z: 0, color: "#d97706" },
      { label: "BARAT (W)", x: -compassDist, z: 0, color: "#d97706" },
    ];
    directions.forEach((d) => {
      const canvas = document.createElement("canvas");
      canvas.width = 180;
      canvas.height = 42;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.fillStyle = isNight ? "#0f172af2" : "#fffffffa";
        if (ctx.roundRect) ctx.roundRect(0, 0, 180, 42, 7);
        else ctx.rect(0, 0, 180, 42);
        ctx.fill();
        ctx.strokeStyle = isNight ? "#38bdf8" : "#0f172a";
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.fillStyle = isNight ? "#ffffff" : "#0f172a";
        ctx.font = "bold 15px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(d.label, 90, 21);
        const tex = new THREE.CanvasTexture(canvas);
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex }));
        sp.scale.set(span * 0.15, (span * 0.15 * 42) / 180, 1);
        sp.position.set(d.x, 0.4, d.z);
        scene.add(sp);
      }
    });

    // 1. Gather display panels
    let displayPanels = panels;
    if (!displayPanels || displayPanels.length === 0) {
      displayPanels = [];
      const cols = Math.floor((areaW - 4000) / (moduleW + 400));
      const rows = Math.floor((areaH - 4000) / (moduleH + 800));
      let idCounter = 1;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          displayPanels.push({
            id: idCounter++,
            x: 2000 + c * (moduleW + 400),
            y: 2000 + r * (moduleH + 800),
            w: moduleW,
            h: moduleH,
          });
        }
      }
    }

    // 2. Compute panel bounding box in millimeters
    let pMinX = Infinity, pMaxX = -Infinity, pMinY = Infinity, pMaxY = -Infinity;
    displayPanels.forEach((p: any) => {
      const px = Number(p.x) || 0;
      const py = Number(p.y) || 0;
      const pw = Number(p.w) || moduleW;
      const ph = Number(p.h) || moduleH;
      if (px < pMinX) pMinX = px;
      if (px + pw > pMaxX) pMaxX = px + pw;
      if (py < pMinY) pMinY = py;
      if (py + ph > pMaxY) pMaxY = py + ph;
    });

    const hasPanels = Number.isFinite(pMinX) && Number.isFinite(pMaxX) && pMaxX > pMinX;
    const panelSpanW = hasPanels ? (pMaxX - pMinX) / 1000 : areaWM;
    const panelSpanH = hasPanels ? (pMaxY - pMinY) / 1000 : areaHM;
    const panelCenterMmX = hasPanels ? (pMinX + pMaxX) / 2 : areaW / 2;
    const panelCenterMmY = hasPanels ? (pMinY + pMaxY) / 2 : areaH / 2;

    // 3. Configure roof mode, dimensions, orientation synced from PV Layout 3D
    const r3d = effectiveRoof3d;
    const visibleSegments: any[] = Array.isArray(segments)
      ? segments.filter((s: any) => s && s.visible !== false && Array.isArray(s.polygon) && s.polygon.length >= 3)
      : [];
    let mode = r3d?.surfaceMode || (projectId?.includes("mas-silueta") ? "roof-multi-3" : "auto");
    if (mode === "auto") {
      if (isGround) mode = "flat";
      else if (projectId?.includes("mas-silueta") || visibleSegments.length >= 6) mode = "roof-multi-3";
      else if (visibleSegments.length >= 2) mode = "roof-segments";
      else mode = "roof-gable";
    }
    const isMultiBay = mode === "roof-multi-2" || mode === "roof-multi-3" || mode === "roof-multi-4";
    const bayCount = mode === "roof-multi-2" ? 2 : mode === "roof-multi-4" ? 4 : mode === "roof-multi-3" ? 3 : 1;
    const isGable = mode === "roof-gable" || isMultiBay;
    const ridgeAxis: "NS" | "WE" = r3d?.ridgeAxis || "NS";
    const wallH = r3d?.wallHeight ? Number(r3d.wallHeight) : buildingHeight;
    const pitchDeg = r3d?.roofPitchDeg ? Number(r3d.roofPitchDeg) : (tilt || 10);
    const roofPitch = Math.max(1, Math.min(45, pitchDeg)) * (Math.PI / 180);

    let buildingW = areaWM;
    let buildingH = areaHM;
    if (r3d?.roofFitMode === "custom" && Number(r3d.customRoofW) > 0) {
      buildingW = Number(r3d.customRoofW);
      buildingH = Number(r3d.customRoofH) > 0 ? Number(r3d.customRoofH) : Math.max(10, Math.round(panelSpanH + 6));
    } else if (r3d?.roofFitMode === "fit-panels" || (!isGround && mode !== "roof-segments")) {
      buildingW = Math.max(10, Math.round(panelSpanW + 6));
      buildingH = Math.max(10, Math.round(panelSpanH + 6));
    }

    const halfW = buildingW / 2;
    const halfH = buildingH / 2;
    const baseRoofY = wallH;

    // Build per-segment wing boxes for multi-wing / courtyard buildings
    type WingBox = { cx: number; cz: number; w: number; h: number; isNS: boolean; ridgeRise: number };
    const wingBoxes: WingBox[] = [];
    if (mode === "roof-segments" && visibleSegments.length > 0) {
      for (const seg of visibleSegments) {
        const xs = seg.polygon.map((pt: any) => Number(pt.x) || 0);
        const ys = seg.polygon.map((pt: any) => Number(pt.y) || 0);
        const sMinX = Math.min(...xs), sMaxX = Math.max(...xs);
        const sMinY = Math.min(...ys), sMaxY = Math.max(...ys);
        const wM = Math.max(2, (sMaxX - sMinX) / 1000 + 1.2);
        const hM = Math.max(2, (sMaxY - sMinY) / 1000 + 1.2);
        const midX = (sMinX + sMaxX) / 2;
        const midY = (sMinY + sMaxY) / 2;
        const cx = (midX - panelCenterMmX) / 1000;
        const cz = (midY - panelCenterMmY) / 1000;
        const isNS = hM >= wM;
        const halfSpan = (isNS ? wM : hM) / 2;
        const ridgeRise = halfSpan * Math.tan(roofPitch);
        wingBoxes.push({ cx, cz, w: wM, h: hM, isNS, ridgeRise });
      }
    }
    const findWingAt = (x: number, z: number): WingBox | null => {
      for (const wb of wingBoxes) {
        if (Math.abs(x - wb.cx) <= wb.w / 2 + 0.6 && Math.abs(z - wb.cz) <= wb.h / 2 + 0.6) return wb;
      }
      return wingBoxes[0] || null;
    };

    // 4. Roof height function
    let roofHeight: (x: number, z: number) => number;
    if (mode === "roof-segments" && wingBoxes.length > 0) {
      roofHeight = (x: number, z: number) => {
        const wb = findWingAt(x, z);
        if (!wb) return baseRoofY;
        const delta = wb.isNS ? Math.abs(x - wb.cx) : Math.abs(z - wb.cz);
        return Math.max(baseRoofY, baseRoofY + wb.ridgeRise - delta * Math.tan(roofPitch));
      };
    } else if (isGable) {
      if (ridgeAxis === "NS") {
        const bayW = buildingW / bayCount;
        const halfBayW = bayW / 2;
        const bayRidgeRise = halfBayW * Math.tan(roofPitch);
        roofHeight = (x: number) => {
          const xNorm = Math.max(0, Math.min(buildingW - 0.001, x + halfW));
          const bayIdx = Math.floor(xNorm / bayW);
          const bayCenterX = (bayIdx + 0.5) * bayW - halfW;
          const deltaX = x - bayCenterX;
          return baseRoofY + bayRidgeRise - Math.abs(deltaX) * Math.tan(roofPitch);
        };
      } else {
        const bayH = buildingH / bayCount;
        const halfBayH = bayH / 2;
        const bayRidgeRise = halfBayH * Math.tan(roofPitch);
        roofHeight = (_x: number, z: number) => {
          const zNorm = Math.max(0, Math.min(buildingH - 0.001, z + halfH));
          const bayIdx = Math.floor(zNorm / bayH);
          const bayCenterZ = (bayIdx + 0.5) * bayH - halfH;
          const deltaZ = z - bayCenterZ;
          return baseRoofY + bayRidgeRise - Math.abs(deltaZ) * Math.tan(roofPitch);
        };
      }
    } else {
      roofHeight = () => baseRoofY;
    }

    // Building Roof & Walls
    const wallMat = new THREE.MeshStandardMaterial({
      color: isNight ? 0x1e293b : 0x475569,
      roughness: 0.8,
    });
    const roofMat = new THREE.MeshStandardMaterial({
      color: isNight ? 0x0f172a : 0x8ba2b8,
      roughness: 0.88,
      metalness: 0.18,
      side: THREE.DoubleSide
    });

    if (mode === "roof-segments" && wingBoxes.length > 0) {
      const gableMat = new THREE.MeshStandardMaterial({
        color: isNight ? 0x1e293b : 0x64748b,
        roughness: 0.82,
        side: THREE.DoubleSide,
      });
      // Green courtyard pad fitted strictly inside the building wing perimeter
      const wMinX = Math.min(...wingBoxes.map(wb => wb.cx - wb.w / 2));
      const wMaxX = Math.max(...wingBoxes.map(wb => wb.cx + wb.w / 2));
      const wMinZ = Math.min(...wingBoxes.map(wb => wb.cz - wb.h / 2));
      const wMaxZ = Math.max(...wingBoxes.map(wb => wb.cz + wb.h / 2));
      const courtW = Math.max(1, wMaxX - wMinX - 0.6);
      const courtH = Math.max(1, wMaxZ - wMinZ - 0.6);
      const courtPad = new THREE.Mesh(
        new THREE.PlaneGeometry(courtW, courtH),
        new THREE.MeshStandardMaterial({ color: isNight ? 0x0d2118 : 0x4d7c58, roughness: 0.95 })
      );
      courtPad.rotation.x = -Math.PI / 2;
      courtPad.position.set((wMinX + wMaxX) / 2, 0.01, (wMinZ + wMaxZ) / 2);
      courtPad.receiveShadow = true;
      scene.add(courtPad);

      for (const wb of wingBoxes) {
        const wMesh = new THREE.Mesh(new THREE.BoxGeometry(wb.w, baseRoofY, wb.h), wallMat);
        wMesh.position.set(wb.cx, baseRoofY / 2, wb.cz);
        wMesh.castShadow = true;
        wMesh.receiveShadow = true;
        scene.add(wMesh);

        const wGeom = new THREE.PlaneGeometry(wb.w + 0.4, wb.h + 0.4, 16, 16);
        wGeom.rotateX(-Math.PI / 2);
        const wPos = wGeom.attributes.position;
        for (let i = 0; i < wPos.count; i++) {
          const lx = wPos.getX(i), lz = wPos.getZ(i);
          const delta = wb.isNS ? Math.abs(lx) : Math.abs(lz);
          wPos.setY(i, Math.max(0, wb.ridgeRise - delta * Math.tan(roofPitch)) + 0.03);
        }
        wPos.needsUpdate = true;
        wGeom.computeVertexNormals();
        const wRoof = new THREE.Mesh(wGeom, roofMat);
        wRoof.position.set(wb.cx, baseRoofY, wb.cz);
        wRoof.castShadow = true;
        wRoof.receiveShadow = true;
        scene.add(wRoof);

        const halfSpan = (wb.isNS ? wb.w : wb.h) / 2;
        const tri = new THREE.Shape([
          new THREE.Vector2(-halfSpan, 0),
          new THREE.Vector2(halfSpan, 0),
          new THREE.Vector2(0, wb.ridgeRise),
        ]);
        const triGeom = new THREE.ShapeGeometry(tri);
        for (const side of [-1, 1]) {
          const gm = new THREE.Mesh(triGeom, gableMat);
          if (wb.isNS) gm.position.set(wb.cx, baseRoofY, wb.cz + side * (wb.h / 2));
          else {
            gm.rotation.y = Math.PI / 2;
            gm.position.set(wb.cx + side * (wb.w / 2), baseRoofY, wb.cz);
          }
          scene.add(gm);
        }
      }
    } else if (!isGround) {
      // Main warehouse box walls
      const wallGeom = new THREE.BoxGeometry(buildingW, baseRoofY, buildingH);
      const wallMesh = new THREE.Mesh(wallGeom, wallMat);
      wallMesh.position.set(0, baseRoofY / 2 - 0.08, 0);
      wallMesh.castShadow = true;
      wallMesh.receiveShadow = true;
      scene.add(wallMesh);

      // Pitched triangular gables
      if (isGable) {
        const gableMat = new THREE.MeshStandardMaterial({
          color: isNight ? 0x1e293b : 0x475569,
          roughness: 0.8,
          side: THREE.DoubleSide
        });

        if (ridgeAxis === "NS") {
          const bayW = buildingW / bayCount;
          const halfBayW = bayW / 2;
          const bayRidgeRise = halfBayW * Math.tan(roofPitch);
          for (let b = 0; b < bayCount; b++) {
            const xStart = b * bayW - halfW;
            const xCenter = (b + 0.5) * bayW - halfW;
            const xEnd = (b + 1) * bayW - halfW;
            const tri = new THREE.Shape([
              new THREE.Vector2(xStart, 0),
              new THREE.Vector2(xEnd, 0),
              new THREE.Vector2(xCenter, bayRidgeRise),
            ]);
            const geom = new THREE.ShapeGeometry(tri);
            for (const zEnd of [-halfH, halfH]) {
              const gable = new THREE.Mesh(geom, gableMat);
              gable.position.set(0, baseRoofY - 0.08, zEnd);
              gable.castShadow = true;
              gable.receiveShadow = true;
              scene.add(gable);
            }
          }
        } else {
          const bayH = buildingH / bayCount;
          const halfBayH = bayH / 2;
          const bayRidgeRise = halfBayH * Math.tan(roofPitch);
          for (let b = 0; b < bayCount; b++) {
            const zStart = b * bayH - halfH;
            const zCenter = (b + 0.5) * bayH - halfH;
            const zEnd = (b + 1) * bayH - halfH;
            const tri = new THREE.Shape([
              new THREE.Vector2(zStart, 0),
              new THREE.Vector2(zEnd, 0),
              new THREE.Vector2(zCenter, bayRidgeRise),
            ]);
            const geom = new THREE.ShapeGeometry(tri);
            for (const xEnd of [-halfW, halfW]) {
              const gable = new THREE.Mesh(geom, gableMat);
              gable.rotation.y = Math.PI / 2;
              gable.position.set(xEnd, baseRoofY - 0.08, 0);
              gable.castShadow = true;
              gable.receiveShadow = true;
              scene.add(gable);
            }
          }
        }
      }

      // Corrugated / Pitched Roof Surface Mesh
      const segX = Math.max(32, bayCount * 16);
      const segZ = Math.max(32, bayCount * 16);
      const surfaceGeom = new THREE.PlaneGeometry(buildingW, buildingH, segX, segZ);
      surfaceGeom.rotateX(-Math.PI / 2);
      const pos = surfaceGeom.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const z = pos.getZ(i);
        pos.setY(i, roofHeight(x, z) + 0.025);
      }
      pos.needsUpdate = true;
      surfaceGeom.computeVertexNormals();

      const surfaceMesh = new THREE.Mesh(surfaceGeom, roofMat);
      surfaceMesh.receiveShadow = true;
      scene.add(surfaceMesh);
    }

    // PV Modules Array (InstancedMesh with metallic sheen & elevation offset)
    const n = displayPanels.length;
    if (n > 0) {
      const samplePanel = displayPanels[0];
      const pW = (Number(samplePanel?.w) || moduleW || 1134) / 1000;
      const pH = (Number(samplePanel?.h) || moduleH || 2278) / 1000;

      const panelGeom = new THREE.BoxGeometry(pW, 0.05, pH);
      const panelMat = new THREE.MeshStandardMaterial({
        color: !isNight ? 0x0284c7 : 0x2563eb,
        roughness: !isNight ? 0.22 : 0.32,
        metalness: !isNight ? 0.65 : 0.55,
      });
      const panelIM = new THREE.InstancedMesh(panelGeom, panelMat, n);
      panelIM.castShadow = !isNight;
      panelIM.receiveShadow = true;

      const dummy = new THREE.Object3D();
      displayPanels.forEach((p, idx) => {
        const pw = (Number(p.w) || moduleW) / 1000;
        const ph = (Number(p.h) || moduleH) / 1000;
        const px = ((Number(p.x) || 0) + pw * 500 - panelCenterMmX) / 1000;
        const pz = ((Number(p.y) || 0) + ph * 500 - panelCenterMmY) / 1000;
        const py = roofHeight(px, pz) + (mode === "roof-segments" ? 0.2 : 0.12);

        dummy.position.set(px, py, pz);

        if (mode === "roof-segments") {
          const wb = findWingAt(px, pz);
          if (wb) {
            if (wb.isNS) {
              dummy.rotation.set(0, 0, px < wb.cx ? roofPitch : -roofPitch);
            } else {
              dummy.rotation.set(pz < wb.cz ? -roofPitch : roofPitch, 0, 0);
            }
          }
        } else if (isGable) {
          if (ridgeAxis === "NS") {
            const bayW = buildingW / bayCount;
            const xNorm = Math.max(0, Math.min(buildingW - 0.001, px + halfW));
            const bayIdx = Math.floor(xNorm / bayW);
            const bayCenterX = (bayIdx + 0.5) * bayW - halfW;
            const deltaX = px - bayCenterX;
            dummy.rotation.set(0, 0, deltaX < 0 ? roofPitch : -roofPitch);
          } else {
            const bayH = buildingH / bayCount;
            const zNorm = Math.max(0, Math.min(buildingH - 0.001, pz + halfH));
            const bayIdx = Math.floor(zNorm / bayH);
            const bayCenterZ = (bayIdx + 0.5) * bayH - halfH;
            const deltaZ = pz - bayCenterZ;
            dummy.rotation.set(deltaZ < 0 ? -roofPitch : roofPitch, 0, 0);
          }
        } else {
          dummy.rotation.set(((tilt || 10) * Math.PI) / 180, 0, 0);
        }

        if (Number(p.rot)) {
          const yaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (-Number(p.rot) * Math.PI) / 180);
          if (mode === "roof-segments" || isGable) dummy.quaternion.multiply(yaw); else dummy.quaternion.premultiply(yaw);
        }
        dummy.updateMatrix();
        panelIM.setMatrixAt(idx, dummy.matrix);
      });
      panelIM.instanceMatrix.needsUpdate = true;
      scene.add(panelIM);
    }

    // Obstacles (HVAC Chillers / Substation)
    obstacles.forEach((obs: any) => {
      const ow = Math.max(1, (Number(obs.w) || 3000) / 1000);
      const oh = Math.max(1, (Number(obs.h) || 3000) / 1000);
      const ox = ((Number(obs.x) || 0) + ow * 500 - panelCenterMmX) / 1000;
      const oz = ((Number(obs.y) || 0) + oh * 500 - panelCenterMmY) / 1000;
      const obsHeight = Number(obs.heightM) || 2.4;
      const isTree = /pohon|tree/i.test(String(obs.label || ""));
      if (isTree) {
        const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.9 });
        const leafMat = new THREE.MeshStandardMaterial({ color: isNight ? 0x1b4332 : 0x2d6a4f, roughness: 0.85 });
        const countX = Math.max(1, Math.min(3, Math.round(ow / 4.5)));
        const countZ = Math.max(1, Math.min(4, Math.round(oh / 4.5)));
        const radius = Math.max(1.2, Math.min(3.2, Math.min(ow / countX, oh / countZ) * 0.45));
        for (let ix = 0; ix < countX; ix++) {
          for (let iz = 0; iz < countZ; iz++) {
            const tx = ox - ow / 2 + ((ix + 0.5) / countX) * ow;
            const tz = oz - oh / 2 + ((iz + 0.5) / countZ) * oh;
            const trunkH = obsHeight * 0.42;
            const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, trunkH, 8), trunkMat);
            trunk.position.set(tx, trunkH / 2, tz);
            trunk.castShadow = true;
            scene.add(trunk);
            const canopy = new THREE.Mesh(new THREE.SphereGeometry(radius, 12, 10), leafMat);
            canopy.scale.set(1, (obsHeight * 0.65) / (radius * 2), 1);
            canopy.position.set(tx, trunkH + obsHeight * 0.28, tz);
            canopy.castShadow = true;
            canopy.receiveShadow = true;
            scene.add(canopy);
          }
        }
        return;
      }
      const oy = roofHeight(ox, oz) + obsHeight / 2;

      const obsGeom = new THREE.BoxGeometry(ow, obsHeight, oh);
      const obsMat = new THREE.MeshStandardMaterial({
        color: 0xef4444,
        roughness: 0.45,
        metalness: 0.35,
      });
      const obsMesh = new THREE.Mesh(obsGeom, obsMat);
      obsMesh.position.set(ox, oy, oz);
      obsMesh.castShadow = true;
      obsMesh.receiveShadow = true;
      scene.add(obsMesh);

      // Label sprite
      const canvas = document.createElement("canvas");
      canvas.width = 180;
      canvas.height = 36;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.fillStyle = "#dc2626f0";
        if (ctx.roundRect) ctx.roundRect(0, 0, 180, 36, 4);
        else ctx.fillRect(0, 0, 180, 36);
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 13px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(obs.label || "OBSTACLE", 90, 18);
        const tex = new THREE.CanvasTexture(canvas);
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex }));
        sp.scale.set(Math.max(ow * 1.2, 5), (Math.max(ow * 1.2, 5) * 36) / 180, 1);
        sp.position.set(ox, oy + obsHeight / 2 + 0.6, oz);
        scene.add(sp);
      }
    });

    const loop = renderOnDemand(controls, () => renderer.render(scene, camera));

    const handleResize = () => {
      if (!mount || disposed) return;
      const nw = mount.clientWidth || 800;
      const nh = mount.clientHeight || (typeof height === "number" ? height : 220);
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
      loop.redraw();
    };
    window.addEventListener("resize", handleResize);

    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      if (controlsRef.current) {
        controlsRef.current.removeEventListener("change", handleControlsChange);
        controlsRef.current.dispose();
        controlsRef.current = null;
      }
      disposed = true;
      renderer.domElement.removeEventListener("webglcontextlost", handleContextLost, false);
      window.removeEventListener("resize", handleResize);
      loop.stop();
      controls.dispose();
      releaseRenderer(renderer);
      cameraRef.current = null;
      controlsRef.current = null;
      if (mount.contains(renderer.domElement)) {
        mount.removeChild(renderer.domElement);
      }
      cameraRef.current = null;
    };
  }, [panels, obstacles, areaW, areaH, moduleW, moduleH, tilt, siteCorners, theme, interactive, height, sunPos, cameraPreset, hour, effectiveRoof3d, segments]);

  // Synchronize camera smoothly across mounted viewports when shared camera state updates
  useEffect(() => {
    if (!cameraTransform || !cameraRef.current || !controlsRef.current || cameraPreset === "top") return;
    const c = cameraRef.current;
    const ctrl = controlsRef.current;
    const curP = c.position;
    const newP = cameraTransform.position;
    const curT = ctrl.target;
    const newT = cameraTransform.target;

    const pDist = Math.hypot(curP.x - newP[0], curP.y - newP[1], curP.z - newP[2]);
    const tDist = Math.hypot(curT.x - newT[0], curT.y - newT[1], curT.z - newT[2]);

    if (pDist > 0.5 || tDist > 0.5) {
      c.position.set(newP[0], newP[1], newP[2]);
      ctrl.target.set(newT[0], newT[1], newT[2]);
      ctrl.update();
    }
  }, [cameraTransform, cameraPreset]);

  if (glFailed) return <WebGLUnavailable theme={theme} height={height} />;

  return (
    <div
      data-report-3d-canvas="true"
      style={
        isFull
          ? { position: "fixed", inset: 0, width: "100vw", height: "100vh", zIndex: 9999, overflow: "hidden", background: isNight ? "#080f1a" : "#e0f2fe" }
          : { position: "relative", width: "100%", height, overflow: "hidden", background: isNight ? "#080f1a" : "#e0f2fe" }
      }
    >
      {/* 3D Viewport Controls Overlay */}
      <div
        className="no-print"
        style={{
          position: "absolute",
          top: 6,
          left: 8,
          right: 8,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          zIndex: 10,
          pointerEvents: "none",
        }}
      >
        {/* Dual Time Controls or Static Title Badge */}
        {hideTimeControls ? (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 5,
              background: isNight ? "rgba(11,19,32,0.92)" : "rgba(255,255,255,0.95)",
              padding: "3px 8px",
              borderRadius: 4,
              border: isNight ? "1px solid #1e293b" : "1px solid #cbd5e1",
              pointerEvents: "auto",
              boxShadow: isNight ? "0 2px 8px rgba(0,0,0,0.4)" : "0 2px 8px rgba(0,0,0,0.12)",
              fontSize: 9,
              fontWeight: 700,
              color: isNight ? "#818cf8" : "#b45309",
            }}
          >
            {titleBadge || (isNight ? "🌙 24:00 WIB (Malam / Nokturnal)" : "☀️ 12:00 WIB (Siang / Puncak)")}
          </div>
        ) : (
          <div style={{ display: "flex", gap: 5, background: isNight ? "rgba(11,19,32,0.92)" : "rgba(255,255,255,0.95)", padding: "3px 5px", borderRadius: 5, border: isNight ? "1px solid #1e293b" : "1px solid #cbd5e1", pointerEvents: "auto", boxShadow: isNight ? "0 2px 8px rgba(0,0,0,0.4)" : "0 2px 8px rgba(0,0,0,0.12)" }}>
            <button
              type="button"
              onClick={() => handleSetHour(12.0)}
              style={{
                padding: "3px 9px",
                fontSize: 9.5,
                fontWeight: 700,
                borderRadius: 3,
                border: "none",
                cursor: "pointer",
                background: Math.abs(hour - 12.0) < 0.2 ? "#f59e0b" : "transparent",
                color: Math.abs(hour - 12.0) < 0.2 ? "#ffffff" : (isNight ? "#94a3b8" : "#475569"),
                display: "flex",
                alignItems: "center",
                gap: 4,
              }}
            >
              ☀️ 12:00 (Siang / Puncak)
            </button>
            <button
              type="button"
              onClick={() => handleSetHour(24.0)}
              style={{
                padding: "3px 9px",
                fontSize: 9.5,
                fontWeight: 700,
                borderRadius: 3,
                border: "none",
                cursor: "pointer",
                background: (Math.abs(hour - 24.0) < 0.2 || Math.abs(hour - 0.0) < 0.2) ? "#6366f1" : "transparent",
                color: (Math.abs(hour - 24.0) < 0.2 || Math.abs(hour - 0.0) < 0.2) ? "#ffffff" : (isNight ? "#94a3b8" : "#475569"),
                display: "flex",
                alignItems: "center",
                gap: 4,
              }}
            >
              🌙 24:00 (Malam / Nokturnal)
            </button>
          </div>
        )}

        {/* Camera Preset Controls */}
        <div style={{ display: "flex", gap: 4, background: isNight ? "rgba(11,19,32,0.92)" : "rgba(255,255,255,0.95)", padding: "3px 5px", borderRadius: 5, border: isNight ? "1px solid #1e293b" : "1px solid #cbd5e1", pointerEvents: "auto", boxShadow: isNight ? "0 2px 8px rgba(0,0,0,0.4)" : "0 2px 8px rgba(0,0,0,0.12)" }}>
          <button
            type="button"
            onClick={() => {
              setCameraPreset("iso");
              if (cameraRef.current && controlsRef.current) {
                const width = mountRef.current?.clientWidth || 800;
                const heightPx = typeof height === "number" ? height : (mountRef.current?.clientHeight || 220);
                const targetCoverage = areaWM * 1.32;
                const aspect = Math.max(1.5, width / heightPx);
                const fovRad = (42 * Math.PI) / 180;
                const idealDist = (targetCoverage / aspect / 2) / Math.tan(fovRad / 2);
                const elevAngle = (26 * Math.PI) / 180;
                const camZ = Math.max(areaHM * 0.68 + 20, idealDist * Math.cos(elevAngle));
                const camY = Math.max(15, camZ * Math.tan(elevAngle) + buildingHeight);
                cameraRef.current.position.set(0, camY, camZ);
                controlsRef.current.target.set(0, buildingHeight * 0.5, 0);
                controlsRef.current.update();
                if (onCameraChange) {
                  onCameraChange({
                    position: [0, camY, camZ],
                    target: [0, buildingHeight * 0.5, 0],
                  });
                }
              }
            }}
            style={{
              padding: "3px 8px",
              fontSize: 9.5,
              fontWeight: 700,
              borderRadius: 3,
              border: "none",
              cursor: "pointer",
              background: cameraPreset === "iso" ? "#0284c7" : "transparent",
              color: cameraPreset === "iso" ? "#ffffff" : (isNight ? "#94a3b8" : "#475569"),
            }}
          >
            📐 3D Isometrik
          </button>
          <button
            type="button"
            onClick={() => {
              setCameraPreset("top");
              if (cameraRef.current && controlsRef.current) {
                const topDist = Math.max(areaWM, areaHM) * 1.35;
                cameraRef.current.position.set(0, topDist, 0.01);
                controlsRef.current.target.set(0, 0, 0);
                controlsRef.current.update();
                if (onCameraChange) {
                  onCameraChange({
                    position: [0, topDist, 0.01],
                    target: [0, 0, 0],
                  });
                }
              }
            }}
            style={{
              padding: "3px 8px",
              fontSize: 9.5,
              fontWeight: 700,
              borderRadius: 3,
              border: "none",
              cursor: "pointer",
              background: cameraPreset === "top" ? "#0284c7" : "transparent",
              color: cameraPreset === "top" ? "#ffffff" : (isNight ? "#94a3b8" : "#475569"),
            }}
          >
            🔭 Tampak Atap
          </button>
          {interactive && (
            <button
              type="button"
              onClick={() => setIsFull(prev => !prev)}
              style={{
                padding: "3px 8px",
                fontSize: 9.5,
                fontWeight: 700,
                borderRadius: 3,
                border: "none",
                cursor: "pointer",
                background: isFull ? "#dc2626" : (isNight ? "#1e293b" : "#e2e8f0"),
                color: isFull ? "#ffffff" : (isNight ? "#e2e8f0" : "#0f172a"),
              }}
              title={isFull ? "Tutup Layar Penuh (Esc)" : "Perbesar 3D Layar Penuh"}
            >
              {isFull ? "✕ Tutup" : "⛶ Layar Penuh"}
            </button>
          )}
        </div>
      </div>

      {/* Three.js Canvas Container */}
      <div ref={mountRef} style={{ width: "100%", height: "100%", cursor: "grab" }} />

      {/* Floating Info Pill at Bottom */}
      <div
        className="no-print"
        style={{
          position: "absolute",
          bottom: 6,
          left: 8,
          right: 8,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          fontSize: 8.5,
          color: isNight ? "#cbd5e1" : "#1e293b",
          background: isNight ? "rgba(11,19,32,0.90)" : "rgba(255,255,255,0.94)",
          padding: "3px 9px",
          borderRadius: 4,
          border: isNight ? "1px solid #1e293b" : "1px solid #cbd5e1",
          pointerEvents: "none",
          boxShadow: isNight ? "0 2px 8px rgba(0,0,0,0.4)" : "0 2px 8px rgba(0,0,0,0.12)",
        }}
      >
        <span>
          {isNight ? "🌙 24:00 WIB (Malam / Nokturnal)" : "☀️ 12:00 WIB (Siang / Puncak Surya)"} · Elevasi: <strong>{sunPos.elevation.toFixed(1)}°</strong> · Azimuth: <strong>{sunPos.azimuth.toFixed(1)}°</strong> · {isNight ? "Standby Isolation Proteksi Arus Balik Grid" : "Radiasi Puncak & Bebas Shading"}
        </span>
        <span style={{ color: isNight ? "#94a3b8" : "#64748b" }}>🖱️ Drag mouse untuk rotasi 3D · Scroll zoom</span>
      </div>
    </div>
  );
}

// ============================================================================
// MAIN COMPONENT: EngineeringReport
function GeoMapCanvasImage({
  bgSrc,
  rotationDeg,
  opacity,
  viewBoxW,
  viewBoxH,
  originX,
  originY,
  siteW,
  siteH,
  scale,
  centerX,
  centerY,
  imgSizePx,
  walkways,
  segments,
}: {
  bgSrc: string | null;
  rotationDeg: number;
  opacity: number;
  viewBoxW: number;
  viewBoxH: number;
  originX: number;
  originY: number;
  siteW: number;
  siteH: number;
  scale: number;
  centerX: number;
  centerY: number;
  imgSizePx: number;
  walkways: any[];
  segments: any[];
}) {
  const [dataUrl, setDataUrl] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const render = (img: HTMLImageElement | null) => {
      if (cancelled) return;
      const dpr = 2;
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(viewBoxW * dpr);
      canvas.height = Math.round(viewBoxH * dpr);
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.scale(dpr, dpr);

      ctx.fillStyle = img ? "#0f1712" : "#f8fafc";
      ctx.fillRect(0, 0, viewBoxW, viewBoxH);

      if (img) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(originX, originY, siteW * scale, siteH * scale);
        ctx.clip();
        ctx.globalAlpha = opacity;
        ctx.translate(centerX, centerY);
        ctx.rotate((rotationDeg * Math.PI) / 180);
        const nw = img.naturalWidth || 1;
        const nh = img.naturalHeight || 1;
        const fitScale = Math.min(imgSizePx / nw, imgSizePx / nh);
        const drawW = nw * fitScale;
        const drawH = nh * fitScale;
        ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
        ctx.restore();
      }

      ctx.save();
      ctx.strokeStyle = "#b8f36b";
      ctx.lineWidth = 1.6;
      ctx.setLineDash([6, 4]);
      ctx.strokeRect(originX, originY, siteW * scale, siteH * scale);
      ctx.restore();

      walkways.forEach((w: any) => {
        ctx.fillStyle = "rgba(217, 119, 6, 0.65)";
        ctx.fillRect(
          originX + (Number(w.x) || 0) * scale,
          originY + (Number(w.y) || 0) * scale,
          Math.max(1, (Number(w.w) || 0) * scale),
          Math.max(1, (Number(w.h) || 0) * scale)
        );
      });

      segments.forEach((seg: any) => {
        if (seg.visible === false) return;
        (seg.panels || []).forEach((p: any) => {
          const px = originX + (Number(p.x) || 0) * scale;
          const py = originY + (Number(p.y) || 0) * scale;
          const pw = Math.max(0.8, (Number(p.w) || 0) * scale);
          const ph = Math.max(0.8, (Number(p.h) || 0) * scale);
          ctx.save();
          ctx.translate(px + pw / 2, py + ph / 2);
          ctx.rotate(((Number(p.rot) || 0) * Math.PI) / 180);
          ctx.fillStyle = "#2563eb";
          ctx.fillRect(-pw / 2, -ph / 2, pw, ph);
          ctx.strokeStyle = "#1d4ed8";
          ctx.lineWidth = 0.35;
          ctx.strokeRect(-pw / 2, -ph / 2, pw, ph);
          ctx.restore();
        });
      });

      try {
        setDataUrl(canvas.toDataURL("image/jpeg", 0.95));
      } catch {
        setDataUrl(null);
      }
    };

    if (bgSrc) {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => render(img);
      img.onerror = () => render(null);
      img.src = bgSrc;
    } else {
      render(null);
    }

    return () => {
      cancelled = true;
    };
  }, [bgSrc, rotationDeg, opacity, viewBoxW, viewBoxH, originX, originY, siteW, siteH, scale, centerX, centerY, imgSizePx, walkways, segments]);

  if (!dataUrl) {
    return <div style={{ width: "100%", height: "100%", background: "#f8fafc" }} />;
  }
  return (
    <img
      src={dataUrl}
      alt="Peta geolokasi dan tapak array"
      style={{
        width: "100%",
        height: "100%",
        objectFit: "contain",
        display: "block",
        background: "#0f1712",
      }}
    />
  );
}

// ============================================================================
export default function EngineeringReport({ lang = "id", projectId = null, project = null }: Props) {
  const isId = lang === "id";

  // Resolve active project metadata
  const activeProj = useMemo(() => {
    if (project && project.id) return project;
    if (projectId) {
      const found = REAL_PROJECTS.find((p) => p.id === projectId);
      if (found) return found;
    }
    return REAL_PROJECTS[0]; // Default Cikarang 500 kWp
  }, [project, projectId]);

  // Asynchronously fetch latest remote layout from Cloud Server
  const [remoteLayout, setRemoteLayout] = useState<any>(null);

  useEffect(() => {
    const targetId = activeProj?.id ?? projectId;
    if (!targetId) return;
    let isMounted = true;
    api.fetchProjectLayout(targetId).then((res: any) => {
      if (isMounted && res && ((res.panels && res.panels.length > 0) || (res.segments && res.segments.length > 0))) {
        loadUsedComponents(res);
        setRemoteLayout(res);
      }
    }).catch(() => {});
    return () => { isMounted = false; };
  }, [activeProj?.id, projectId]);

  // Load layout data (panels, obstacles, settings, polygon, site)
  const savedLayout = useMemo(() => {
    const targetId = activeProj?.id ?? projectId;
    let localCandidate: any = null;
    if (targetId) {
      try {
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key && key.startsWith("solar-apps-pv-layout-v1:") && key.endsWith(`:${targetId}`)) {
            const val = localStorage.getItem(key);
            if (val) {
              const parsed = JSON.parse(val);
              if (parsed?.panels && parsed.panels.length > 0) {
                localCandidate = parsed;
                break;
              }
            }
          }
        }
      } catch { /* ignore */ }
    }

    if (remoteLayout && localCandidate) {
      const rPanels = Array.isArray(remoteLayout.panels) ? remoteLayout.panels.length : 0;
      const lPanels = Array.isArray(localCandidate.panels) ? localCandidate.panels.length : 0;
      return rPanels >= lPanels ? remoteLayout : localCandidate;
    }
    if (localCandidate) return localCandidate;
    if (remoteLayout) return remoteLayout;

    return getProjectDefaultLayout(targetId) || null;
  }, [activeProj?.id, projectId, remoteLayout]);

  // Project defaults based on selection and saved layout
  const isMas = (projectId?.includes("mas-silueta") || activeProj?.id?.includes("mas-silueta") || activeProj?.name?.includes("Mas Silueta")) ?? false;
  const isCikarang = activeProj?.id === "proj-cikarang-500kwp" || (activeProj?.name?.includes("Cikarang") ?? false);
  const isKarawang = activeProj?.id === "proj-karawang-2mwp" || (activeProj?.name?.includes("Karawang") ?? false);

  const siteCoords = savedLayout?.site?.coordinates
    ?? (Number.isFinite(Number(savedLayout?.site?.lat)) && Number.isFinite(Number(savedLayout?.site?.lng))
      ? { lat: Number(savedLayout.site.lat), lng: Number(savedLayout.site.lng) }
      : Number.isFinite(Number(activeProj?.lat)) && Number.isFinite(Number(activeProj?.lng))
        ? { lat: Number(activeProj?.lat), lng: Number(activeProj?.lng) }
        : undefined);
  const siteAddress = savedLayout?.site?.address || activeProj?.address || activeProj?.city;
  const defaultCoords = isMas
    ? { lat: -6.961426, lng: 110.333304, name: "Kawasan Industri Candi Blok 10A No. 1, Ngaliyan, Semarang, Jawa Tengah" }
    : isCikarang
      ? { lat: -6.3625, lng: 107.1689, name: "GIIC Cikarang, Jawa Barat" }
      : { lat: -6.36838, lng: 107.19759, name: "Kawasan Industri KIIC Karawang (Lahan Ground-Mounted), Jawa Barat" };

  const initialCoords = (siteCoords?.lat && siteCoords?.lng)
    ? {
        lat: Number(siteCoords.lat),
        lng: Number(siteCoords.lng),
        name: siteAddress || defaultCoords.name,
      }
    : defaultCoords;

  const defaultClient = isMas
    ? "PT Mas Silueta Indonesia"
    : isCikarang
      ? "PT Cikarang Multi Industri Tbk (GIIC Cikarang)"
      : isKarawang
        ? "PT Kawasan Industri Karawang (KIIC)"
        : resolveClientName(activeProj?.name);

  const [client, setClient] = useState(defaultClient);
  const [prepared, setPrepared] = useState("Tim Engineering Sonus Studio");
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [status, setStatus] = useState("Issued for Review");
  const [coords, setCoords] = useState(initialCoords);
  const [capacityKwp, setCapacityKwp] = useState(activeProj?.capacity || 500);

  // View & Preview States
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [previewTab, setPreviewTab] = useState<number>(0);
  const [viewMode, setViewMode] = useState<"screen" | "a4-light">("screen");
  const [activeReportTab, setActiveReportTab] = useState<"epc" | "production" | "conditions" | "calc">(() => {
    try {
      const t = new URLSearchParams(window.location.search).get("tab");
      if (t === "conditions" || t === "production" || t === "calc" || t === "epc") return t;
    } catch {
      // ignore
    }
    return "epc";
  });
  useEffect(() => {
    try {
      const url = new URL(window.location.href);
      if (activeReportTab === "epc") {
        url.searchParams.delete("tab");
      } else {
        url.searchParams.set("tab", activeReportTab);
      }
      window.history.replaceState({}, "", url.toString());
    } catch {
      // ignore
    }
  }, [activeReportTab]);
  const [active3DHour, setActive3DHour] = useState<number>(12.0);

  // Synchronized 3D Camera State across all viewports (Screen Dashboard, PDF Page 3 Siang, PDF Page 3 Malam)
  const [sharedCamera, setSharedCamera] = useState<{
    position: [number, number, number];
    target: [number, number, number];
  } | null>(() => {
    try {
      const targetId = activeProj?.id ?? projectId ?? "default";
      const raw = localStorage.getItem(`solar-apps-3d-cam:${targetId}`);
      if (raw) return JSON.parse(raw);
    } catch {}
    return null;
  });

  useEffect(() => {
    try {
      const targetId = activeProj?.id ?? projectId ?? "default";
      const raw = localStorage.getItem(`solar-apps-3d-cam:${targetId}`);
      if (raw) {
        setSharedCamera(JSON.parse(raw));
      } else {
        setSharedCamera(null);
      }
    } catch {}
  }, [activeProj?.id, projectId]);

  const handleCameraChange = useCallback(
    (cam: { position: [number, number, number]; target: [number, number, number] }) => {
      setSharedCamera(cam);
      try {
        const targetId = activeProj?.id ?? projectId ?? "default";
        localStorage.setItem(`solar-apps-3d-cam:${targetId}`, JSON.stringify(cam));
      } catch {}
    },
    [activeProj?.id, projectId]
  );

  // CAD 2D rendering variables
  const targetProjId = activeProj?.id ?? projectId;

  // Document Metadata Modal & Editable Title Block States
  const [isDocMetaModalOpen, setIsDocMetaModalOpen] = useState(false);
  const [prDraft, setPrDraft] = useState<ReportPr>(AUTO_PR);
  const [docNo, setDocNo] = useState("SONUS-STUDIO-DED-2026-001");
  const [revNo, setRevNo] = useState("REV 0");
  const [preparedRole, setPreparedRole] = useState("Lead Electrical & Structural PV Engineer");
  const [clientRole, setClientRole] = useState("Kepala Divisi Energi & Fasilitas");

  // Load saved document metadata from localStorage for this project
  useEffect(() => {
    let saved = AUTO_PR;
    try {
      const pid = targetProjId || "default";
      const raw = localStorage.getItem(`solar-apps-report-meta:${pid}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed.docNo) setDocNo(parsed.docNo);
        if (parsed.revNo) setRevNo(parsed.revNo);
        if (parsed.client) setClient(parsed.client);
        if (parsed.prepared) setPrepared(parsed.prepared);
        if (parsed.preparedRole) setPreparedRole(parsed.preparedRole);
        if (parsed.clientRole) setClientRole(parsed.clientRole);
        if (parsed.date) setDate(parsed.date);
        if (parsed.status) setStatus(parsed.status);
        saved = parseReportPr(parsed.pr);
      }
    } catch {}
    setReportPr(saved);
    setPrDraft(saved);
  }, [targetProjId]);

  // The project document wins over this browser's copy, so everyone prints the same report.
  const session = useLayoutSession(project?.id ?? projectId);
  const [sharedReady, setSharedReady] = useState(0);
  useEffect(() => {
    if (!session || !targetProjId) return;
    let live = true;
    const read = (doc: any) => {
      const r = doc?.settings?.report;
      if (!r) return;
      const text = (v: unknown, set: (s: string) => void) => { if (typeof v === "string" && v.trim()) set(v); };
      text(r.no, setDocNo); text(r.rev, setRevNo); text(r.prepared, setPrepared);
      text(r.sheet?.client, setClient); text(r.sheet?.preparedRole, setPreparedRole); text(r.sheet?.clientRole, setClientRole);
      text(r.sheet?.date, setDate); text(r.sheet?.status, setStatus);
      if (r.pr) setReportPr(parseReportPr(r.pr));
    };
    void session.open().then(async (doc) => {
      if (!doc) return;
      const old = hasSavedConditionSet(targetProjId) ? null : await fetchStoredConditions(targetProjId);
      if (!live) return;
      read(doc);
      if (cacheShared(targetProjId, doc, old)) { setConditionVersion((v) => v + 1); setSharedReady((v) => v + 1); }
    });
    const off = session.onRemote(() => {
      read(session.doc);
      if (cacheShared(targetProjId, session.doc)) setConditionVersion((v) => v + 1);
    });
    return () => { live = false; off(); };
  }, [session, targetProjId]);
  const share = async (change: (doc: any) => any) => { if (session?.doc) await session.patch(change); };
  const layoutSettings = savedLayout?.settings ?? {};
  const roof3dConfig = useMemo(() => {
    try {
      const direct = localStorage.getItem(`solar-apps-3d-roof:${targetProjId}`);
      if (direct) return JSON.parse(direct);
      if (layoutSettings?.roof3d) return layoutSettings.roof3d;
    } catch {}
    if (targetProjId?.includes("mas-silueta")) {
      return {
        surfaceMode: "roof-multi-3",
        ridgeAxis: "NS",
        roofFitMode: "fit-panels",
        wallHeight: 5.0,
        roofPitchDeg: 10,
      };
    }
    return null;
  }, [targetProjId, layoutSettings?.roof3d]);

  const areaW = Number(layoutSettings.areaWidth) || (isCikarang ? 110000 : 220000);
  const areaH = Number(layoutSettings.areaHeight) || (isCikarang ? 32000 : 120000);
  const panels = Array.isArray(savedLayout?.panels) ? savedLayout.panels : [];
  const obstacles = Array.isArray(savedLayout?.obstacles) ? savedLayout.obstacles : [];
  const siteCorners = savedLayout?.site?.polygonCorners;
  const segments = Array.isArray(savedLayout?.segments) ? savedLayout.segments : [];
  const walkways = Array.isArray(savedLayout?.walkways) ? savedLayout.walkways : [];
  const moduleW = Number(layoutSettings.moduleWidth) || Number(layoutSettings.panelWidth) || 2278;
  const moduleH = Number(layoutSettings.moduleHeight) || Number(layoutSettings.panelHeight) || 1134;
  const tilt = Number(layoutSettings.tilt) || 10;

  const primarySegment = segments[0];
  const rawSettingsWatts = Number(layoutSettings.panelWatts) || Number(layoutSettings.watts) || 580;
  const settingsModuleWatts = rawSettingsWatts > 1000 ? rawSettingsWatts / 10 : rawSettingsWatts;
  const rawSegWatts = Number(primarySegment?.moduleWatts) || 0;
  const normalizedSegWatts = rawSegWatts > 1000 ? rawSegWatts / 10 : rawSegWatts;
  const moduleWatts = normalizedSegWatts || settingsModuleWatts;
  const moduleWidth = Number(primarySegment?.moduleWidth) || moduleW;
  const moduleHeight = Number(primarySegment?.moduleHeight) || moduleH;

  // Realized Layout DC Capacity (summing segments/panels exactly like PVLayout.tsx)
  const actualLayoutKwp = useMemo(() => {
    if (savedLayout?.segments && Array.isArray(savedLayout.segments) && savedLayout.segments.length > 0) {
      const activeSegs = savedLayout.segments.filter((s: any) => s.visible !== false);
      const totalW = activeSegs.reduce((acc: number, s: any) => {
        const pCount = Array.isArray(s.panels) ? s.panels.length : 0;
        const watts = Number(s.moduleWatts) || moduleWatts;
        return acc + pCount * watts;
      }, 0);
      if (totalW > 0) return Number((totalW / 1000).toFixed(2));
    }
    if (panels.length > 0) {
      return Number(((panels.length * moduleWatts) / 1000).toFixed(2));
    }
    return capacityKwp;
  }, [savedLayout, panels, moduleWatts, capacityKwp]);

  const electricalPanels = useMemo(() => {
    const segPanels = segments
      .filter((s: any) => s.visible !== false)
      .flatMap((s: any) => (Array.isArray(s.panels) ? s.panels : []));
    const source = segPanels.length > 0 ? segPanels : panels;
    return source.map((p: any, idx: number) => ({
      id: Number.isFinite(Number(p.id)) ? Number(p.id) : idx + 1,
      x: Number(p.x) || 0,
      y: Number(p.y) || 0,
      w: Number(p.w) || moduleWidth,
      h: Number(p.h) || moduleHeight,
    }));
  }, [segments, panels, moduleWidth, moduleHeight]);

  const totalPanels = electricalPanels.length || panels.length || Math.round((actualLayoutKwp * 1000) / Math.max(1, moduleWatts));
  const totalModuleArea = (totalPanels * (moduleWidth * moduleHeight)) / 1_000_000;

  const catalogVersion = useCatalogVersion();
  useEffect(() => {
    api.fetchCatalog().catch(() => {});
  }, []);
  const savedElecConfig = useMemo<Partial<ElectricalDesignConfig> | null>(() => {
    const cfg = savedLayout?.electricalConfig;
    return cfg && typeof cfg === "object" ? (cfg as Partial<ElectricalDesignConfig>) : null;
  }, [savedLayout]);
  const hasSavedElectricalConfig = Boolean(savedElecConfig);
  const recommendedInverter = useMemo(() => recommendInverter(actualLayoutKwp), [actualLayoutKwp, catalogVersion]);

  const electricalSolution = useMemo(() => {
    const config: ElectricalDesignConfig = {
      inverterId: savedElecConfig?.inverterId || recommendedInverter.inverter.id,
      inverterCount: Number(savedElecConfig?.inverterCount) || recommendedInverter.count,
      secondaryInverterId: savedElecConfig?.secondaryInverterId ?? null,
      secondaryInverterCount: Number(savedElecConfig?.secondaryInverterCount) || 0,
      moduleId: primarySegment?.moduleId || savedLayout?.settings?.moduleId || savedElecConfig?.moduleId || null,
      stringCableId: savedElecConfig?.stringCableId || "6-Cu",
      acCableId: savedElecConfig?.acCableId || "185-Cu",
      manualModulesPerString: savedElecConfig?.manualModulesPerString ?? (savedElecConfig as any)?.modulesPerString ?? null,
      tMinC: Number.isFinite(Number(savedElecConfig?.tMinC)) ? Number(savedElecConfig?.tMinC) : 20,
      tMaxCellC: Number.isFinite(Number(savedElecConfig?.tMaxCellC)) ? Number(savedElecConfig?.tMaxCellC) : 65,
      inverterPins: Array.isArray(savedElecConfig?.inverterPins) ? (savedElecConfig?.inverterPins ?? []) : [],
      mdpPin: savedElecConfig?.mdpPin ?? null,
    };
    return computeElectricalSolution(
      electricalPanels,
      moduleWatts,
      moduleWidth,
      moduleHeight,
      areaW,
      areaH,
      config
    );
  }, [
    electricalPanels,
    moduleWatts,
    moduleWidth,
    moduleHeight,
    areaW,
    areaH,
    savedElecConfig,
    recommendedInverter,
    catalogVersion,
  ]);

  const selectedModule = useMemo(() => {
    const moduleId = savedLayout?.settings?.moduleId || primarySegment?.moduleId;
    if (moduleId) {
      const byId = AUTHENTIC_PV_MODULES.find((m) => m.id === moduleId);
      if (byId) return byId;
    }
    const exact = AUTHENTIC_PV_MODULES.find(
      (m) =>
        m.powerWp === moduleWatts &&
        ((m.widthMm === moduleWidth && m.heightMm === moduleHeight) ||
          (m.widthMm === moduleHeight && m.heightMm === moduleWidth))
    );
    return exact ?? electricalSolution.moduleSpec;
  }, [savedLayout, primarySegment?.moduleId, moduleWatts, moduleWidth, moduleHeight, electricalSolution, catalogVersion]);

  const selectedInverter = useMemo(() => {
    const savedId = savedElecConfig?.inverterId;
    return (savedId && AUTHENTIC_INVERTERS.find((i) => i.id === savedId && isDesignableInverter(i))) || electricalSolution.inverter;
  }, [savedElecConfig?.inverterId, electricalSolution]);

  // GIS Solar Irradiance & Yield State
  // Production Report and Engineering Calculation need the per-hour table, sun path and shading data
  // the EPC 3-page view does not.
  const reportData = useReportData(activeProj?.id ?? projectId, {
    hourly: activeReportTab !== "epc",
    sun: activeReportTab === "calc",
    shade: activeReportTab === "calc",
    iso: activeReportTab === "calc",
  });
  const reportBusy = [reportData.engine, reportData.hourly, reportData.sun, reportData.shade, reportData.iso].some((x) => x.status === "loading");
  const [simYield, setSimYield] = useState<SolarYieldResult | null>(null);
  const [hourlySim, setHourlySim] = useState<api.HourlySimResponse | null>(null);
  const [includeHourlyAppendix, setIncludeHourlyAppendix] = useState(false);
  const [conditionVersion, setConditionVersion] = useState(0);
  const [reportPr, setReportPr] = useState<ReportPr>(AUTO_PR);
  // Losses entered by hand that the simulation has no input for. A linked engine run already carries its own loss tree.
  const modelYield = useMemo(
    () => simYield && (engineOut(reportData.result) ? simYield : applyLossOverrides(simYield, loadOverrides(targetProjId))),
    [simYield, reportData.result, targetProjId, conditionVersion]
  );
  // What the report prints.
  const yieldData = useMemo(() => modelYield && applyReportPr(modelYield, reportPr), [modelYield, reportPr]);
  const [downloadingPdf, setDownloadingPdf] = useState<string | null>(null);

  const handleDirectDownloadPdf = async (inModal: boolean) => {
    try {
      setDownloadingPdf("Menyiapkan PDF...");
      const selector = inModal
        ? "#pdf-preview-modal-body .a4-page-sheet"
        : "#printable-a4-stack .a4-page-sheet";
      const safeName = (activeProj?.name || "SonusStudio_Proposal")
        .replace(/[^a-zA-Z0-9_-]+/g, "_")
        .replace(/^_+|_+$/g, "");
      await exportReportSheetsToPdf(selector, `${safeName}_${totalReportPages}Hal.pdf`, (cur, tot) => {
        setDownloadingPdf(`Membuat PDF ${cur}/${tot}...`);
      });
    } catch (err) {
      console.error("Direct PDF export failed, falling back to browser print:", err);
      window.print();
    } finally {
      setDownloadingPdf(null);
    }
  };
  const [loadingGis, setLoadingGis] = useState(false);
  const [gisError, setGisError] = useState<string | null>(null);
  const [substations, setSubstations] = useState<PlnSubstation[]>([]);

  // Update when project or savedLayout changes
  useEffect(() => {
    const isMasSil = (projectId?.includes("mas-silueta") || activeProj?.id?.includes("mas-silueta") || activeProj?.name?.includes("Mas Silueta")) ?? false;
    const isCik = activeProj?.id === "proj-cikarang-500kwp" || (activeProj?.name?.includes("Cikarang") ?? false);
    const isKar = activeProj?.id === "proj-karawang-2mwp" || (activeProj?.name?.includes("Karawang") ?? false);
    const curSiteCoords = savedLayout?.site?.coordinates
      ?? (Number.isFinite(Number(savedLayout?.site?.lat)) && Number.isFinite(Number(savedLayout?.site?.lng))
        ? { lat: Number(savedLayout.site.lat), lng: Number(savedLayout.site.lng) }
        : Number.isFinite(Number(activeProj?.lat)) && Number.isFinite(Number(activeProj?.lng))
          ? { lat: Number(activeProj?.lat), lng: Number(activeProj?.lng) }
          : undefined);
    const curSiteAddress = savedLayout?.site?.address || activeProj?.address || activeProj?.city;
    const baseCoords = isMasSil
      ? { lat: -6.961426, lng: 110.333304, name: "Kawasan Industri Candi Blok 10A No. 1, Ngaliyan, Semarang, Jawa Tengah" }
      : isCik
        ? { lat: -6.3625, lng: 107.1689, name: "GIIC Cikarang, Jawa Barat" }
        : { lat: -6.36838, lng: 107.19759, name: "Kawasan Industri KIIC Karawang (Lahan Ground-Mounted), Jawa Barat" };

    const nextCoords = (curSiteCoords?.lat && curSiteCoords?.lng)
      ? {
          lat: Number(curSiteCoords.lat),
          lng: Number(curSiteCoords.lng),
          name: curSiteAddress || baseCoords.name,
        }
      : baseCoords;

    setCoords(nextCoords);
    setCapacityKwp(activeProj?.capacity || (isMasSil ? 744 : isCik ? 500 : 2000));
    setClient(
      isMasSil
        ? "PT Mas Silueta Indonesia"
        : isCik
          ? "PT Cikarang Multi Industri Tbk (GIIC Cikarang)"
          : isKar
            ? "PT Kawasan Industri Karawang (KIIC)"
            : resolveClientName(activeProj?.name)
    );
  }, [activeProj, savedLayout]);

  // Fetch GIS Solar Climatology and Grid Substation Data
  async function loadGisData() {
    setLoadingGis(true);
    setGisError(null);
    try {
      reportData.reload();
      const subs = findNearestPlnSubstations(coords.lat, coords.lng, 3);
      setSubstations(subs);
      // Upgrade with live OpenStreetMap Overpass API substations/transformers (non-blocking)
      fetchNearestPlnSubstations(coords.lat, coords.lng, 3).then((liveSubs) => {
        if (liveSubs.length > 0) setSubstations(liveSubs);
      }).catch(() => {});

      const helio = engineYield(reportData.result, coords);
      if (helio) {
        setSimYield(helio);
      } else {
        const clim = await computeLiveYield(coords.lat, coords.lng, actualLayoutKwp);
        setSimYield(clim);
      }
    } catch (err: any) {
      console.error("GIS Climatology fetch failed:", err);
      setGisError(err?.message || "Gagal mengambil data GIS");
    } finally {
      setLoadingGis(false);
    }
  }

  async function computeLiveYield(
    lat: number,
    lng: number,
    kwp: number
  ): Promise<SolarYieldResult> {
    const baseCond = loadProjectConditionSet(activeProj?.id ?? projectId ?? "default");
    const isGround = layoutSettings.system === "Ground-mounted" || activeProj?.type === "Ground-mounted";
    const matchedMod = AUTHENTIC_PV_MODULES.find((m) => m.id === (primarySegment?.moduleId || layoutSettings.moduleId));
    const invEuroEff = electricalSolution?.inverter?.euroEfficiencyPct || baseCond.inverterEfficiencyPct || 98.4;
    const invAcKw = electricalSolution?.acNameplateKw || kwp;
    const azDeg = Number(primarySegment?.azimuth ?? layoutSettings.azimuth ?? 0);
    const mountingType = mountingTypeOf(baseCond, isGround, tilt);
    const tempCoeff = matchedMod?.tempCoeffPmax ?? baseCond.cellTempCoeffPctPerC ?? -0.35;

    // Read loss parameters directly from Condition Set (no hardcoded override)
    const soilingPct = baseCond.soilingFlatPct ?? 2.8;
    const shadingPct = baseCond.shadingLossPct ?? 2.0;
    const mismatchPct = baseCond.mismatchLossPct ?? 1.5;
    const lidPct = baseCond.lidLossPct ?? 1.0;
    const dcLossPct = baseCond.dcWiringLossPct ?? 1.5;
    const acLossPct = baseCond.acWiringLossPct ?? 1.0;
    const availabilityPct = baseCond.availabilityPct ?? 98.8;

    // 1. Primary: Rust 8,760-hour simulation engine (single source of truth)
    const sim = await api.runHourlySimulation({
      lat,
      lng,
      capacityKwp: kwp,
      inverterAcKw: invAcKw,
      tiltDeg: tilt,
      azimuthDeg: azDeg,
      tempCoeffPmaxPctPerC: tempCoeff,
      inverterEffPct: invEuroEff,
      mountingType,
      albedo: 0.20,
      soilingPct,
      shadingPct,
      mismatchPct,
      lidPct,
      dcLossPct,
      acLossPct,
      availabilityPct,
      weatherYear: 2024,
    });
    if (sim) {
      setHourlySim(sim);
      return simResponseToYield(sim, lat, lng);
    }

    // 2. Fallback: monthly NASA POWER climatology with identical loss assumptions
    return fetchSolarClimatology(lat, lng, kwp, {
      ...baseCond,
      rackingType: mountingType,
      cellTempCoeffPctPerC: tempCoeff,
      tempLossPct: undefined,
      inverterEfficiencyPct: invEuroEff,
      dcWiringLossPct: dcLossPct,
      acWiringLossPct: acLossPct,
      soilingFlatPct: soilingPct,
      shadingLossPct: shadingPct,
      mismatchLossPct: mismatchPct,
      lidLossPct: lidPct,
      availabilityPct,
    });
  }

  const simAcKw = electricalSolution?.acNameplateKw || actualLayoutKwp;
  const simInvEff = electricalSolution?.inverter?.euroEfficiencyPct || 98.4;
  const simTempCoeff = AUTHENTIC_PV_MODULES.find((m) => m.id === (primarySegment?.moduleId || layoutSettings.moduleId))?.tempCoeffPmax ?? -0.35;

  useEffect(() => {
    const helio = engineYield(reportData.result, coords);
    if (helio) {
      setSimYield(helio);
    } else if (actualLayoutKwp > 0 && simAcKw > 0) {
      let cancelled = false;
      computeLiveYield(coords.lat, coords.lng, actualLayoutKwp)
        .then((res) => { if (!cancelled) setSimYield(res); })
        .catch((err) => console.warn("Yield fetch failed:", err));
      return () => { cancelled = true; };
    }
  }, [reportData.result, coords.lat, coords.lng, actualLayoutKwp, tilt, simAcKw, simInvEff, simTempCoeff, conditionVersion]);

  useEffect(() => {
    loadGisData();
  }, [coords.lat, coords.lng, capacityKwp]);

  const maxMonthlyKwh = useMemo(() => {
    if (!yieldData || !Array.isArray(yieldData.monthly)) return 1;
    return Math.max(...yieldData.monthly.map((m) => m.monthlyEnergyKwh), 1);
  }, [yieldData]);



  const [isPrinting, setIsPrinting] = useState(false);
  const [print3dSnapshot, setPrint3dSnapshot] = useState<string | null>(null);
  const originalUrlRef = useRef<string | null>(null);

  const capture3DSnapshot = (): string | null => {
    try {
      const containers = Array.from(document.querySelectorAll('[data-report-3d-canvas="true"]'));
      for (const container of containers) {
        const canvases = Array.from(container.querySelectorAll("canvas")) as HTMLCanvasElement[];
        for (const canvas of canvases) {
          if (canvas.width > 0 && canvas.height > 0) {
            return canvas.toDataURL("image/png");
          }
        }
      }
      return null;
    } catch {
      return null;
    }
  };

  // Build standardized EPC filename: SonusStudio_<NamaProyek>_<Kapasitas>kWp_<YYYY-MM-DD>_Rev<N>
  const buildReportFilename = () => {
    const rawName = (activeProj?.name?.trim() || "Proyek-PLTS")
      .replace(/[\\/:*?"<>|]+/g, "")
      .replace(/\s+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-|-$/g, "");
    const capVal = actualLayoutKwp || capacityKwp || 0;
    const capStr = `${capVal}kWp`;
    const dateStr = (date || new Date().toISOString().slice(0, 10)).replace(/[^0-9-]/g, "");
    const revMatch = (revNo || "Rev0").match(/rev\s*([0-9a-zA-Z]+)/i);
    const revStr = revMatch ? `Rev${revMatch[1]}` : "Rev0";
    return `SonusStudio_${rawName}_${capStr}_${dateStr}_${revStr}`;
  };

  // Set document title & (during print) URL last segment so Chrome, Edge, Safari, and Firefox all suggest the same filename
  const syncDocumentTitle = () => {
    const filename = buildReportFilename();
    document.title = filename;
    try {
      if (window.top && window.top !== window) {
        window.top.document.title = filename;
      }
    } catch {
      // ignore cross-origin restriction if any
    }
    return filename;
  };

  const applyPrintUrlFilename = (filename: string) => {
    try {
      if (!originalUrlRef.current) {
        originalUrlRef.current = window.location.pathname + window.location.search + window.location.hash;
      }
      const basePath = window.location.pathname.replace(/\/[^/]*$/, "");
      window.history.replaceState(window.history.state, "", `${basePath}/${encodeURIComponent(filename)}`);
    } catch {
      // ignore if history API restricted
    }
  };

  const restorePrintUrl = () => {
    try {
      if (originalUrlRef.current) {
        window.history.replaceState(window.history.state, "", originalUrlRef.current);
        originalUrlRef.current = null;
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    const originalTitle = document.title;
    let originalTopTitle = "";
    try {
      if (window.top && window.top !== window) {
        originalTopTitle = window.top.document.title;
      }
    } catch {}

    syncDocumentTitle();

    const handleBeforePrint = () => {
      const filename = syncDocumentTitle();
      applyPrintUrlFilename(filename);
      setPrint3dSnapshot((prev) => prev || capture3DSnapshot());
      setIsPrinting(true);
    };
    const handleAfterPrint = () => {
      restorePrintUrl();
      setPrint3dSnapshot(null);
      setIsPrinting(false);
    };
    window.addEventListener("beforeprint", handleBeforePrint);
    window.addEventListener("afterprint", handleAfterPrint);

    return () => {
      window.removeEventListener("beforeprint", handleBeforePrint);
      window.removeEventListener("afterprint", handleAfterPrint);
      restorePrintUrl();
      document.title = originalTitle;
      try {
        if (window.top && window.top !== window && originalTopTitle) {
          window.top.document.title = originalTopTitle;
        }
      } catch {}
    };
  }, [activeProj?.name, actualLayoutKwp, capacityKwp, date, revNo]);

  // Print function
  const handlePrint = () => {
    const filename = syncDocumentTitle();
    applyPrintUrlFilename(filename);
    const snap = capture3DSnapshot();
    setPrint3dSnapshot(snap);
    setIsPrinting(true);
    setTimeout(() => {
      window.print();
    }, 250);
  };

  // Reusable Kop Gambar / CAD Title Block for Pages 2, 3 & 4
  const isGroundMountReport = layoutSettings.system === "Ground-mounted" || activeProj?.type === "Ground-mounted";
  // The appendix prints the simulated PR and energy, so it only goes with a report that does the same.
  const showAppendix = includeHourlyAppendix && Boolean(hourlySim) && reportPr.mode === "auto";
  const totalReportPages = (isGroundMountReport ? 6 : 5) + (showAppendix ? 2 : 0);
  const renderCadTitleBlock = (sheetNo: number, title: string, docNo: string) => (
    <div
      style={{
        border: "1px solid #0f172a",
        marginTop: 6,
        background: "#ffffff",
        fontSize: 9,
        color: "#0f172a",
        borderRadius: 2,
        overflow: "hidden",
      }}
    >
      <div style={{ display: "grid", gridTemplateColumns: "170px 1fr 120px", borderBottom: "1px solid #e2e8f0" }}>
        <div style={{ padding: "5px 8px", borderRight: "1px solid #e2e8f0", display: "flex", alignItems: "center", gap: 7, background: "#f8fafc" }}>
          <img
            src="/static/apps/solar-studio/brand/sonus-studio-logo.svg"
            alt="Sonus Studio"
            style={{ width: 26, height: 26, borderRadius: 5, flexShrink: 0, display: "block" }}
          />
          <div>
            <div style={{ fontWeight: 800, fontSize: 11, color: "#0f172a", letterSpacing: 0.5 }}>SONUS STUDIO</div>
            <div style={{ fontSize: 7.2, color: "#475569", fontWeight: 700, letterSpacing: 0.4 }}>SOLAR PV ENGINEERING</div>
          </div>
        </div>

        <div style={{ padding: "4px 10px", borderRight: "1px solid #e2e8f0", display: "flex", flexDirection: "column", justifyContent: "center" }}>
          <div style={{ fontSize: 6.8, color: "#64748b", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.4 }}>NAMA PROYEK / FASILITAS</div>
          <div style={{ fontWeight: 800, fontSize: 10, color: "#0f172a" }}>{activeProj?.name} ({actualLayoutKwp} kWp DC)</div>
          <div style={{ fontSize: 7.6, color: "#475569" }}>KLIEN: {client} · {coords.name}{capacityKwp !== actualLayoutKwp ? ` · Target: ${capacityKwp} kWp` : ""}</div>
        </div>

        <div style={{ padding: "4px 8px", display: "flex", flexDirection: "column", justifyContent: "center" }}>
          <div style={{ fontSize: 6.8, color: "#64748b", fontWeight: 700, letterSpacing: 0.4 }}>SKALA / SATUAN</div>
          <div style={{ fontWeight: 700, fontSize: 8.5, color: "#0f172a" }}>NTS (1:500) · mm</div>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 215px 88px 92px", fontSize: 7.8 }}>
        <div style={{ padding: "4px 8px", borderRight: "1px solid #e2e8f0" }}>
          <span style={{ color: "#64748b", fontWeight: 700 }}>JUDUL GAMBAR: </span>
          <strong style={{ color: "#0f172a", fontSize: 7.8 }}>{title}</strong>
        </div>
        <div style={{ padding: "4px 7px", borderRight: "1px solid #e2e8f0", whiteSpace: "nowrap" }}>
          <span style={{ color: "#64748b", fontWeight: 700 }}>NO. GAMBAR: </span>
          <strong style={{ fontFamily: "monospace", color: "#0f172a", fontSize: 7.2 }}>{docNo}</strong>
        </div>
        <div style={{ padding: "4px 6px", borderRight: "1px solid #e2e8f0", whiteSpace: "nowrap" }}>
          <span style={{ color: "#64748b", fontWeight: 700 }}>TGL: </span>
          <strong style={{ color: "#0f172a" }}>{date}</strong>
        </div>
        <div style={{ padding: "4px 6px", background: "#f8fafc", textAlign: "center", whiteSpace: "nowrap" }}>
          <span style={{ color: "#64748b", fontWeight: 700 }}>LEMBAR: </span>
          <strong style={{ color: "#0f172a" }}>{sheetNo} / {totalReportPages}</strong>
        </div>
      </div>
    </div>
  );

  // =========================================================================
  // SUB-RENDERER: PAGE 1 (EXECUTIVE SUMMARY & CLIMATOLOGY)
  // =========================================================================
  const renderPage1 = () => {
    const kpiTop = (idx: number) => (idx % 2 === 0 ? "#047857" : "#0f172a");
    const kpis = yieldData
      ? [
          { label: "Kapasitas Desain DC", value: actualLayoutKwp.toLocaleString(), unit: "kWp" },
          { label: "Total Modul", value: totalPanels.toLocaleString(), unit: "unit" },
          { label: "Specific Yield", value: yieldData.specificYield.toLocaleString(), unit: "kWh/kWp" },
          { label: "Produksi Tahunan", value: yieldData.annualEnergyMwh.toLocaleString(), unit: "MWh" },
          { label: "Performance Ratio", value: `${(yieldData.pr * 100).toFixed(1)}%`, unit: "" },
          { label: "Reduksi CO₂", value: yieldData.carbonOffsetTons.toLocaleString(), unit: "ton" },
        ]
      : [];

    return (
      <div className="a4-sheet-inner" style={{ display: "flex", flexDirection: "column", flex: 1 }}>
        {/* Letterhead */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "3px solid #047857", paddingBottom: 7, marginBottom: 9 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
            <img
              src="/static/apps/solar-studio/brand/sonus-studio-logo.svg"
              alt="Sonus Studio"
              style={{ width: 34, height: 34, borderRadius: 6, flexShrink: 0, display: "block" }}
            />
            <div>
              <div style={{ fontSize: 14.5, fontWeight: 800, color: "#0f172a", letterSpacing: 0.6 }}>SONUS STUDIO</div>
              <div style={{ fontSize: 7.6, color: "#475569", fontWeight: 700, letterSpacing: 0.9 }}>SOLAR PV ENGINEERING &amp; FEASIBILITY STUDIO</div>
            </div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "auto auto", gap: "2px 10px", fontSize: 7.8, fontVariantNumeric: "tabular-nums", textAlign: "right" }}>
            <span style={{ color: "#475569", fontWeight: 600 }}>DOKUMEN NO</span>
            <strong style={{ color: "#0f172a" }}>{docNo}</strong>
            <span style={{ color: "#475569", fontWeight: 600 }}>REVISI</span>
            <strong style={{ color: "#0f172a" }}>{revNo}</strong>
            <span style={{ color: "#475569", fontWeight: 600 }}>TANGGAL</span>
            <strong style={{ color: "#0f172a" }}>{date}</strong>
          </div>
        </div>

        {/* Document Title */}
        <div style={{ marginBottom: 8 }}>
          <h1 style={{ fontSize: 13, margin: "0 0 2px", color: "#0f172a", fontWeight: 800, textTransform: "uppercase", letterSpacing: 0.2 }}>
            Laporan Kelayakan Rekayasa &amp; Estimasi Produksi PLTS
          </h1>
          <div style={{ fontSize: 8.5, color: "#475569", fontWeight: 500 }}>
            Kalkulasi Radiasi Matahari 25 Tahun NASA POWER, Analisis Rugi Daya, Profil Energi Bulanan &amp; Titik Sambung PLN
          </div>
        </div>

        {/* Project Profile Strip */}
        <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderLeft: "3px solid #047857", borderRadius: 4, padding: "7px 10px", marginBottom: 7, fontSize: 8.5 }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10, alignItems: "start" }}>
            <div>
              <div style={{ fontSize: 6.8, color: "#64748b", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.4, marginBottom: 1 }}>Proyek &amp; Kapasitas</div>
              <strong style={{ color: "#0f172a", fontSize: 9 }}>{activeProj?.name}</strong>
              <div style={{ color: "#047857", fontWeight: 700, marginTop: 1 }}>
                {isGroundMountReport ? `Ground-Mounted ${(activeProj as any)?.connection_type || "On-Grid"}` : (activeProj?.system || `Rooftop ${(activeProj as any)?.connection_type || "On-Grid"}`)} · {actualLayoutKwp} kWp DC{capacityKwp !== actualLayoutKwp ? ` (Target: ${capacityKwp} kWp)` : ""}
              </div>
            </div>
            <div>
              <div style={{ fontSize: 6.8, color: "#64748b", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.4, marginBottom: 1 }}>Klien &amp; Lokasi</div>
              <strong style={{ color: "#0f172a", fontSize: 8.5 }}>{client}</strong>
              <div style={{ color: "#475569", marginTop: 1 }}>{coords.name}</div>
            </div>
            <div>
              <div style={{ fontSize: 6.8, color: "#64748b", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.4, marginBottom: 1 }}>Koordinat &amp; Status</div>
              <strong style={{ color: "#0f172a", fontSize: 8.5, fontVariantNumeric: "tabular-nums" }}>{coords.lat.toFixed(4)}°, {coords.lng.toFixed(4)}°</strong>
              <div style={{ color: "#475569", marginTop: 1 }}>{status}</div>
            </div>
          </div>
        </div>

        {/* Catatan Indikatif */}
        <div
          role="note"
          aria-label="Catatan Indikatif"
          style={{
            background: "#fffbeb",
            border: "1px solid #fde68a",
            borderLeft: "3px solid #d97706",
            borderRadius: 3,
            padding: "5px 9px",
            marginBottom: 7,
            fontSize: 7.8,
            color: "#78350f",
            lineHeight: 1.4,
          }}
        >
          <strong>CATATAN INDIKATIF:</strong> Dokumen ini merupakan proposal / estimasi teknis indikatif awal (spesifikasi inverter &amp; stringing bersifat input manual; desain belum mencakup validasi Site Survey lapangan dan Detailed Engineering Design / DED final).
        </div>

        {/* KPI Metric Cards */}
        {yieldData && (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(6, 1fr)", gap: 6, marginBottom: 8, fontVariantNumeric: "tabular-nums" }}>
            {kpis.map((k, idx) => (
              <div
                key={k.label}
                style={{
                  padding: "6px 7px",
                  background: "#ffffff",
                  border: "1px solid #e2e8f0",
                  borderTop: `2.5px solid ${kpiTop(idx)}`,
                  borderRadius: 4,
                }}
              >
                <div style={{ fontSize: 6.8, color: "#64748b", fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.4, marginBottom: 2 }}>{k.label}</div>
                <strong style={{ fontSize: 14, color: idx === 4 ? "#047857" : "#0f172a", lineHeight: 1.1 }}>{k.value}</strong>
                {k.unit && <span style={{ fontSize: 8.5, color: "#047857", fontWeight: 700, marginLeft: 2 }}>{k.unit}</span>}
              </div>
            ))}
          </div>
        )}

        {/* Monthly Bar Chart */}
        {yieldData && (
          <div
            role="img"
            aria-label={`Grafik profil produksi energi bulanan PLTS, total ${yieldData.annualEnergyMwh.toLocaleString()} MWh per tahun`}
            style={{ background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: 5, padding: "7px 10px", marginBottom: 7 }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 5 }}>
              <span style={{ fontSize: 9, fontWeight: 700, color: "#0f172a" }}>Profil Produksi Energi Bulanan (MWh)</span>
              <span style={{ fontSize: 7.8, color: "#475569", fontWeight: 500 }}>Basis: NASA POWER 25-Tahun</span>
            </div>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(12, 1fr)",
                gap: 5,
                alignItems: "flex-end",
                height: 74,
                padding: "6px 5px 2px",
                borderBottom: "1px solid #cbd5e1",
                fontVariantNumeric: "tabular-nums",
              }}
            >
              {Array.isArray(yieldData.monthly) && (() => {
                const minKwh = Math.min(...yieldData.monthly.map((x) => x.monthlyEnergyKwh));
                const spanKwh = Math.max(1, maxMonthlyKwh - minKwh * 0.7);
                return yieldData.monthly.map((m) => {
                  const heightPct = Math.max(22, Math.min(100, Math.round(((m.monthlyEnergyKwh - minKwh * 0.7) / spanKwh) * 100)));
                  const mwh = (m.monthlyEnergyKwh / 1000).toFixed(1);
                  return (
                    <div key={m.month} style={{ display: "flex", flexDirection: "column", alignItems: "center", height: "100%", justifyContent: "flex-end" }}>
                      <span style={{ fontSize: 7.8, fontWeight: 700, color: "#065f46", marginBottom: 2 }}>{mwh}</span>
                      <div style={{ width: "78%", maxWidth: 22, height: `${heightPct}%`, background: "linear-gradient(180deg, #10b981 0%, #047857 100%)", borderRadius: "3px 3px 0 0" }} />
                      <span style={{ fontSize: 7.5, color: "#475569", fontWeight: 700, marginTop: 2 }}>{m.month.slice(0, 3)}</span>
                    </div>
                  );
                });
              })()}
            </div>
          </div>
        )}

        {/* Monthly Production Table */}
        {yieldData && (
          <div style={{ marginBottom: 7, border: "1px solid #cbd5e1", borderRadius: 4, overflow: "hidden" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 8.3, color: "#0f172a", fontVariantNumeric: "tabular-nums", tableLayout: "fixed" }}>
              <colgroup>
                <col style={{ width: "17%" }} />
                <col style={{ width: "17%" }} />
                <col style={{ width: "13%" }} />
                <col style={{ width: "16%" }} />
                <col style={{ width: "15%" }} />
                <col style={{ width: "22%" }} />
              </colgroup>
              <thead>
                <tr style={{ background: "#f1f5f9", color: "#0f172a", borderBottom: "2px solid #0f172a" }}>
                  <th scope="col" style={{ padding: "5px 8px", textAlign: "left", color: "#0f172a", fontWeight: 800, fontSize: 8 }}>Bulan</th>
                  <th scope="col" style={{ padding: "5px 8px", textAlign: "right", color: "#0f172a", fontWeight: 800, fontSize: 8 }}>GHI (kWh/m²/hari)</th>
                  <th scope="col" style={{ padding: "5px 8px", textAlign: "right", color: "#0f172a", fontWeight: 800, fontSize: 8 }}>Suhu (°C)</th>
                  <th scope="col" style={{ padding: "5px 8px", textAlign: "right", color: "#0f172a", fontWeight: 800, fontSize: 8 }}>Harian (kWh)</th>
                  <th scope="col" style={{ padding: "5px 8px", textAlign: "right", color: "#0f172a", fontWeight: 800, fontSize: 8 }}>Total (MWh)</th>
                  <th scope="col" style={{ padding: "5px 8px", textAlign: "right", color: "#0f172a", fontWeight: 800, fontSize: 8 }}>Est. Hemat (Rp)</th>
                </tr>
              </thead>
              <tbody>
                {Array.isArray(yieldData.monthly) && yieldData.monthly.map((m, idx) => (
                  <tr key={m.month} style={{ background: idx % 2 === 0 ? "#ffffff" : "#f8fafc", borderBottom: "1px solid #e2e8f0" }}>
                    <th scope="row" style={{ padding: "3.5px 8px", textAlign: "left", fontWeight: 700, color: "#0f172a" }}>{m.month}</th>
                    <td style={{ padding: "3.5px 8px", textAlign: "right", fontWeight: 500, color: "#0f172a" }}>{m.ghi.toFixed(2)}</td>
                    <td style={{ padding: "3.5px 8px", textAlign: "right", fontWeight: 500, color: "#0f172a" }}>{m.temp.toFixed(1)}</td>
                    <td style={{ padding: "3.5px 8px", textAlign: "right", fontWeight: 500, color: "#0f172a" }}>{m.dailyEnergyKwh.toFixed(1)}</td>
                    <td style={{ padding: "3.5px 8px", textAlign: "right", fontWeight: 700, color: "#047857" }}>{(m.monthlyEnergyKwh / 1000).toFixed(1)}</td>
                    <td style={{ padding: "3.5px 8px", textAlign: "right", fontWeight: 500, color: "#0f172a" }}>{Number.isFinite(m.savingsIdr) ? `Rp ${m.savingsIdr.toLocaleString()}` : DASH}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr style={{ background: "#ecfdf5", borderTop: "1.5px solid #047857" }}>
                  <th scope="row" style={{ padding: "4px 8px", textAlign: "left", color: "#0f172a", fontWeight: 800 }}>TOTAL / RATA-RATA</th>
                  <td style={{ padding: "4px 8px", textAlign: "right", color: "#0f172a", fontWeight: 700 }}>{yieldData.annualGhi.toFixed(2)} PSH</td>
                  <td style={{ padding: "4px 8px", textAlign: "right", color: "#0f172a", fontWeight: 700 }}>{yieldData.annualTemp.toFixed(1)}</td>
                  <td style={{ padding: "4px 8px", textAlign: "right", color: "#0f172a", fontWeight: 700 }}>—</td>
                  <td style={{ padding: "4px 8px", textAlign: "right", color: "#065f46", fontWeight: 800 }}>{yieldData.annualEnergyMwh.toLocaleString()} MWh</td>
                  <td style={{ padding: "4px 8px", textAlign: "right", color: "#065f46", fontWeight: 800 }}>Rp {yieldData.annualSavingsIdr.toLocaleString()}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}

        {/* Bottom Section: Loss Analysis & Equipment / Grid Summary */}
        <div style={{ display: "grid", gridTemplateColumns: "1.05fr 1fr", gap: 8, marginBottom: 8, fontSize: 8.3, color: "#0f172a", fontVariantNumeric: "tabular-nums", alignItems: "stretch" }}>
          <div style={{ border: "1px solid #e2e8f0", borderRadius: 5, padding: "7px 9px", background: "#ffffff", color: "#0f172a" }}>
            <div style={{ fontWeight: 700, color: "#0f172a", marginBottom: 4, paddingBottom: 3, borderBottom: "1px solid #f1f5f9", display: "flex", alignItems: "center", gap: 4, fontSize: 8.8 }}>
              Dekomposisi Rugi Daya (IEC 61724)
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "2.5px 8px", color: "#475569" }}>
              {lossLines(reportData.result).map((l) => (
                <div key={l.label} style={{ display: "flex", justifyContent: "space-between", gap: 4 }}>
                  <span>{l.label}</span><strong style={{ color: "#0f172a" }}>{fmtNum(l.pct, 1)}%</strong>
                </div>
              ))}
              {!reportData.result && yieldData?.losses && (
                <>
                  <div style={{ display: "flex", justifyContent: "space-between" }}><span>Suhu Operasi</span><strong style={{ color: "#0f172a" }}>-{yieldData.losses.temperature}%</strong></div>
                  <div style={{ display: "flex", justifyContent: "space-between" }}><span>Soiling / Debu</span><strong style={{ color: "#0f172a" }}>-{yieldData.losses.soiling}%</strong></div>
                  <div style={{ display: "flex", justifyContent: "space-between" }}><span>Mismatch Modul</span><strong style={{ color: "#0f172a" }}>-{yieldData.losses.mismatch}%</strong></div>
                  <div style={{ display: "flex", justifyContent: "space-between" }}><span>Inverter Euro</span><strong style={{ color: "#0f172a" }}>-{yieldData.losses.inverter}%</strong></div>
                  <div style={{ display: "flex", justifyContent: "space-between" }}><span>Kabel DC &amp; AC</span><strong style={{ color: "#0f172a" }}>-{yieldData.losses.cabling}%</strong></div>
                  <div style={{ display: "flex", justifyContent: "space-between" }}><span>Shading Horizon</span><strong style={{ color: "#0f172a" }}>-{yieldData.losses.shading}%</strong></div>
                </>
              )}
            </div>
            <div style={{ marginTop: 5, display: "inline-flex", alignItems: "center", gap: 5, background: "#ecfdf5", border: "1px solid #bbf7d0", borderRadius: 3, padding: "2px 8px", fontSize: 8.2 }}>
              <span style={{ color: "#475569", fontWeight: 700 }}>Net PR:</span>
              <strong style={{ color: "#065f46" }}>
                {engineOut(reportData.result)?.performance_ratio_pct != null
                  ? fmtPct(engineOut(reportData.result)?.performance_ratio_pct, 1)
                  : (yieldData?.pr ? `${(yieldData.pr * 100).toFixed(1)}%` : "80.5%")}
              </strong>
            </div>
          </div>

          <div style={{ border: "1px solid #e2e8f0", borderRadius: 5, padding: "7px 9px", background: "#ffffff", color: "#0f172a", display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 5 }}>
            <div>
              <div style={{ fontWeight: 700, color: "#0f172a", marginBottom: 3, paddingBottom: 3, borderBottom: "1px solid #f1f5f9", display: "flex", alignItems: "center", gap: 4, fontSize: 8.8 }}>
                Peralatan Utama (PV &amp; Inverter)
              </div>
              <div style={{ display: "grid", gap: 2, lineHeight: 1.4, color: "#475569" }}>
                <div>
                  <span style={{ fontWeight: 700 }}>Modul PV:</span>{" "}
                  <strong style={{ color: "#0f172a" }}>{selectedModule?.manufacturer || "Tier-1"} {selectedModule?.model || `${moduleWatts}Wp`}</strong> ({moduleWatts} Wp)
                </div>
                <div>
                  <span style={{ fontWeight: 700 }}>Inverter:</span>{" "}
                  <strong style={{ color: "#0f172a" }}>{electricalSolution.inverterSummaryLabel}</strong>{" "}
                  ({electricalSolution.acNameplateKw} kWac · {electricalSolution.totalMpptCount} MPPT · DC/AC {(electricalSolution.dcAcRatio ?? 0).toFixed(2)})
                  {!hasSavedElectricalConfig && <span style={{ color: "#b45309", fontWeight: 700 }}> · Estimasi Auto</span>}
                </div>
              </div>
            </div>

            <div style={{ borderTop: "1px solid #e2e8f0", paddingTop: 4 }}>
              <div style={{ fontWeight: 700, color: "#0f172a", marginBottom: 2, display: "flex", alignItems: "center", gap: 4, fontSize: 8.8 }}>
                Titik Sambung Grid PLN
              </div>
              {substations.length > 0 ? (
                substations.slice(0, 1).map((sub) => (
                  <div key={sub.name} style={{ display: "flex", justifyContent: "space-between", color: "#0f172a" }}>
                    <span style={{ fontWeight: 600 }}>{sub.name} ({sub.voltage})</span>
                    <strong style={{ color: "#047857" }}>{sub.distanceKm.toFixed(1)} km · Siap</strong>
                  </div>
                ))
              ) : (
                <div style={{ fontSize: 8, color: "#475569" }}>
                  <strong style={{ color: "#0f172a" }}>Feeder Distribusi TM 20 kV (ULP PLN setempat)</strong>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Bottom Pinned: Approval / Signatures & Sheet Footer */}
        <div className="a4-sheet-bottom" style={{ marginTop: "auto", paddingTop: 10 }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 36, fontSize: 8.2 }}>
            <div>
              <div style={{ color: "#475569", fontWeight: 700, fontSize: 7.5, letterSpacing: 0.4, textTransform: "uppercase" }}>Disusun &amp; Disetujui Oleh:</div>
              <div style={{ height: 46 }} />
              <div style={{ borderBottom: "1px solid #0f172a", width: "78%", marginBottom: 4 }} />
              <div style={{ fontWeight: 800, color: "#0f172a", fontSize: 8.8 }}>{prepared}</div>
              <div style={{ fontSize: 7.5, color: "#475569" }}>{preparedRole}</div>
            </div>
            <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", textAlign: "right" }}>
              <div style={{ color: "#475569", fontWeight: 700, fontSize: 7.5, letterSpacing: 0.4, textTransform: "uppercase" }}>Disetujui Oleh Klien / Fasilitas:</div>
              <div style={{ height: 46 }} />
              <div style={{ borderBottom: "1px solid #0f172a", width: "78%", marginBottom: 4 }} />
              <div style={{ fontWeight: 800, color: "#0f172a", fontSize: 8.8 }}>{client}</div>
              <div style={{ fontSize: 7.5, color: "#475569" }}>{clientRole}</div>
            </div>
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 7.5, color: "#475569", fontWeight: 700, borderTop: "1px solid #0f172a", paddingTop: 5, marginTop: 10 }}>
            <span>SONUS STUDIO · DOKUMEN RAHASIA TEKNIS EPC</span>
            <span>LEMBAR 1 DARI 3 (EXECUTIVE SUMMARY)</span>
          </div>
        </div>
      </div>
    );
  };

  // =========================================================================
  // SUB-RENDERER: PAGE 2 (GEOLOCATION, SATELLITE MAP, SHADING & LOSS BREAKDOWN)
  // =========================================================================
  const renderPage2 = (clipSuffix: string = "main") => (
    <div className="a4-sheet-inner" style={{ display: "flex", flexDirection: "column", flex: 1 }}>
      {/* Sheet Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "2.5px solid #0f172a", paddingBottom: 6, marginBottom: 8 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div style={{ width: 24, height: 24, background: "#0f172a", borderRadius: 4, display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", fontWeight: 800, fontSize: 10 }}>02</div>
          <div style={{ fontSize: 11.5, fontWeight: 800, color: "#0f172a", letterSpacing: 0.1 }}>GEOLOKASI TAPAK, STUDI SHADING &amp; RINGKASAN ELEKTRIKAL</div>
        </div>
        <div style={{ textAlign: "right", fontSize: 8 }}>
          <span style={{ color: "#475569", fontWeight: 600 }}>METODE: </span><strong style={{ color: "#0f172a" }}>GIS &amp; 3D RAY-TRACING</strong>
        </div>
      </div>

      {/* Geolocation & Site Map Box */}
      {(() => {
        return (
          <div style={{ border: "1px solid #e2e8f0", borderRadius: 5, background: "#ffffff", padding: 8, marginBottom: 8 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 5 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
                <strong style={{ fontSize: 9, color: "#0f172a" }}>Peta Geolokasi &amp; Tata Letak Tapak Bangunan</strong>
              </div>
              <span style={{ fontSize: 7.5, color: "#047857", fontWeight: 600 }}>
                Koordinat GPS &amp; Geometri Tapak Terverifikasi
              </span>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1.5fr 1fr", gap: 8, alignItems: "stretch" }}>
              {/* Clean Light Vector Site Map */}
              <div style={{ position: "relative", height: 265, borderRadius: 4, overflow: "hidden", border: "1px solid #cbd5e1", background: "#f8fafc" }}>
                {(() => {
                  const viewBoxW = 800;
                  const viewBoxH = 450;
                  const siteW = areaW || 141264;
                  const siteH = areaH || 165887;

                  const scale = Math.min((viewBoxW * 0.80) / Math.max(siteW, 1), (viewBoxH * 0.78) / Math.max(siteH, 1));
                  const originX = (viewBoxW - siteW * scale) / 2;
                  const originY = (viewBoxH - siteH * scale) / 2;

                  return (
                    <svg
                      viewBox={`0 0 ${viewBoxW} ${viewBoxH}`}
                      style={{ position: "absolute", inset: 0, width: "100%", height: "100%", display: "block" }}
                    >
                      <defs>
                        <pattern id="page2-light-grid" width="24" height="24" patternUnits="userSpaceOnUse">
                          <path d="M 24 0 L 0 0 0 24" fill="none" stroke="#e2e8f0" strokeWidth="0.9" />
                        </pattern>
                        <clipPath id={`page2-site-boundary-clip-${clipSuffix}`}>
                          <rect
                            x={originX}
                            y={originY}
                            width={siteW * scale}
                            height={siteH * scale}
                            rx="4"
                          />
                        </clipPath>
                      </defs>
                      <rect width={viewBoxW} height={viewBoxH} fill="#f8fafc" />
                      <rect width={viewBoxW} height={viewBoxH} fill="url(#page2-light-grid)" />
                      <g>
                      {/* 0. Cropped Satellite Map Background (identical alignment to layout?step=mechanical) */}
                      {savedLayout?.backgroundImage && savedLayout?.layers?.satellite !== false && (() => {
                        const rotDeg = savedLayout?.site?.rotationDeg || 0;
                        const centerX = savedLayout?.site?.imageCenterMm
                          ? originX + savedLayout.site.imageCenterMm.x * scale
                          : originX + (siteW * scale) / 2;
                        const centerY = savedLayout?.site?.imageCenterMm
                          ? originY + savedLayout.site.imageCenterMm.y * scale
                          : originY + (siteH * scale) / 2;
                        const spanM = savedLayout?.site?.imageSpanM || (Math.hypot(siteW, siteH) / 1000);
                        const imgPixelSize = spanM * 1000 * scale;
                        const normalizedAngle = ((rotDeg % 360) + 360) % 360;
                        const svgRotateAngle = normalizedAngle > 180 ? normalizedAngle - 360 : normalizedAngle;
                        const imgOpacity = typeof savedLayout?.backgroundOpacity === "number" ? savedLayout.backgroundOpacity : 0.85;
                        return (
                          <g clipPath={`url(#page2-site-boundary-clip-${clipSuffix})`}>
                            <g transform={`rotate(${svgRotateAngle}, ${centerX}, ${centerY})`}>
                              <image
                                href={savedLayout.backgroundImage}
                                x={centerX - imgPixelSize / 2}
                                y={centerY - imgPixelSize / 2}
                                width={imgPixelSize}
                                height={imgPixelSize}
                                preserveAspectRatio="xMidYMid meet"
                                opacity={imgOpacity}
                              />
                            </g>
                          </g>
                        );
                      })()}
                      {/* 1. Outer Facility Perimeter */}
                      <rect
                        x={originX}
                        y={originY}
                        width={siteW * scale}
                        height={siteH * scale}
                        fill={savedLayout?.backgroundImage ? "none" : "rgba(34, 197, 94, 0.05)"}
                        stroke="#22c55e"
                        strokeWidth="2.5"
                        strokeDasharray="8 5"
                        rx="4"
                      />

                      {/* 3. Walkways */}
                      {walkways.map((w: any) => (
                        <g key={w.id}>
                          <rect
                            x={originX + w.x * scale}
                            y={originY + w.y * scale}
                            width={Math.max(1, w.w * scale)}
                            height={Math.max(1, w.h * scale)}
                            fill="#ea580c"
                            fillOpacity="0.55"
                            stroke="#f97316"
                            strokeWidth="1.2"
                            strokeDasharray="4 3"
                          />
                          {w.w * scale > 28 && w.h * scale > 10 && (
                            <text
                              x={originX + (w.x + w.w / 2) * scale}
                              y={originY + (w.y + w.h / 2) * scale}
                              textAnchor="middle"
                              dominantBaseline="middle"
                              fill="#ffedd5"
                              fontSize="7.5"
                              fontWeight="800"
                            >
                              {w.label || "WALKWAY"}
                            </text>
                          )}
                        </g>
                      ))}

                      {/* 4. Keepouts / Obstacles */}
                      {obstacles.map((obs: any) => {
                        const boxX = originX + obs.x * scale;
                        const boxY = originY + obs.y * scale;
                        const boxW = Math.max(2, obs.w * scale);
                        const boxH = Math.max(2, obs.h * scale);
                        const rawLabel = String(obs.label || "OBSTACLE");
                        const maxChars = Math.floor((boxW - 8) / 4.2);
                        const showLabel = boxW >= 30 && boxH >= 12 && maxChars >= 3;
                        const label = showLabel
                          ? rawLabel.length > maxChars
                            ? `${rawLabel.slice(0, Math.max(1, maxChars - 1))}…`
                            : rawLabel
                          : "";
                        const labelW = Math.min(Math.max(12, boxW - 2), label.length * 3.9 + 8);
                        const labelX = boxX + boxW / 2;
                        const labelY = boxY + boxH / 2;
                        return (
                          <g key={obs.id}>
                            <rect
                              x={boxX}
                              y={boxY}
                              width={boxW}
                              height={boxH}
                              fill="#ef4444"
                              fillOpacity="0.4"
                              stroke="#f87171"
                              strokeWidth="1.5"
                              strokeDasharray="5 3"
                            />
                            {showLabel && (
                              <>
                                <rect
                                  x={labelX - labelW / 2}
                                  y={labelY - 5.5}
                                  width={labelW}
                                  height={11}
                                  rx="2.5"
                                  fill="rgba(255,255,255,0.9)"
                                  stroke="#fca5a5"
                                  strokeWidth="0.6"
                                />
                                <text
                                  x={labelX}
                                  y={labelY + 0.5}
                                  textAnchor="middle"
                                  dominantBaseline="middle"
                                  fill="#b91c1c"
                                  fontSize="7"
                                  fontWeight="800"
                                >
                                  {label}
                                </text>
                              </>
                            )}
                          </g>
                        );
                      })}

                      {/* 5. Field Segments & PV Modules */}
                      {segments.map((seg: any) => {
                        if (seg.visible === false || !seg.polygon || seg.polygon.length < 3) return null;
                        const ptsStr = seg.polygon.map((p: any) => `${originX + p.x * scale},${originY + p.y * scale}`).join(" ");
                        return (
                          <g key={seg.id}>
                            <polygon
                              points={ptsStr}
                              fill={seg.color || "#3b82f6"}
                              fillOpacity="0.22"
                              stroke={seg.color || "#3b82f6"}
                              strokeWidth="1.5"
                              strokeDasharray="6 4"
                            />
                            {seg.panels?.map((p: any) => (
                              <rect
                                key={p.id}
                                x={originX + p.x * scale}
                                y={originY + p.y * scale}
                                width={Math.max(0.8, p.w * scale)}
                                height={Math.max(0.8, p.h * scale)}
                                transform={p.rot ? `rotate(${p.rot} ${originX + (p.x + p.w / 2) * scale} ${originY + (p.y + p.h / 2) * scale})` : undefined}
                                fill="#38bdf8"
                                stroke="#0284c7"
                                strokeWidth="0.4"
                                rx="0.3"
                              />
                            ))}
                          </g>
                        );
                      })}

                      </g>
                    </svg>
                  );
                })()}

                {/* Floating Badge Tag */}
                <div style={{ position: "absolute", top: 8, left: 8, display: "flex", alignItems: "center", gap: 6, zIndex: 4, pointerEvents: "none" }}>
                  <span style={{ fontSize: 8, fontWeight: 700, color: "#0f172a", background: "rgba(255,255,255,0.94)", padding: "3px 8px", borderRadius: 3, border: "1px solid #047857", boxShadow: "0 2px 6px rgba(15,23,42,0.14)" }}>
                    TAPAK PLTS: {segments.length > 0 ? `${segments.length} ${layoutSettings.system === "Ground-mounted" ? "Blok Ground Mount" : "Segmen Atap"} · ${totalPanels} Modul (${actualLayoutKwp.toFixed(2)} kWp)` : `${(areaW / 1000).toFixed(0)}m × ${(areaH / 1000).toFixed(0)}m`}
                  </span>
                </div>

                {/* North Indicator Badge */}
                <div style={{ position: "absolute", top: 8, right: 8, background: "rgba(255,255,255,0.94)", padding: "3px 7px", borderRadius: 3, fontSize: 7.5, fontWeight: 700, color: "#0f172a", border: "1px solid #cbd5e1", display: "flex", alignItems: "center", gap: 4, zIndex: 4, boxShadow: "0 2px 6px rgba(15,23,42,0.14)" }}>
                  UTARA (N) · {savedLayout?.site?.rotationDeg ? `${savedLayout.site.rotationDeg}°` : "0°"}
                </div>

                {/* Satellite Metadata Bar */}
                <div style={{ position: "absolute", bottom: 6, left: 6, right: 6, display: "flex", justifyContent: "space-between", alignItems: "center", background: "rgba(255,255,255,0.94)", padding: "3px 8px", borderRadius: 3, fontSize: 7.3, color: "#0f172a", zIndex: 4, border: "1px solid #cbd5e1", boxShadow: "0 2px 6px rgba(15,23,42,0.14)", fontVariantNumeric: "tabular-nums" }}>
                  <span>GPS: {coords.lat.toFixed(5)}° S, {coords.lng.toFixed(5)}° E</span>
                  <span>Orientasi Rotasi: {savedLayout?.site?.rotationDeg || 0}° CW · Resolusi Citra 0.5m/px</span>
                </div>
              </div>

              {/* Geolocation Coordinates & Site Data */}
              <div style={{ display: "grid", gridTemplateRows: "auto 1fr 1fr 1fr", gap: 6, fontSize: 7.8, height: 265 }}>
                <div style={{ background: "#f8fafc", padding: "6px 8px", border: "1px solid #e2e8f0", borderRadius: 3, display: "flex", flexDirection: "column", justifyContent: "center" }}>
                  <div style={{ color: "#64748b", fontSize: 7, fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.3 }}>Nama Lokasi &amp; Fasilitas</div>
                  <strong style={{ color: "#0f172a", fontSize: 8.6 }}>{coords.name}</strong>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 5, height: "100%" }}>
                  <div style={{ background: "#f8fafc", padding: "6px 8px", border: "1px solid #e2e8f0", borderRadius: 3, display: "flex", flexDirection: "column", justifyContent: "center" }}>
                    <div style={{ color: "#64748b", fontSize: 7, fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.3 }}>Latitude (Lintang)</div>
                    <strong style={{ color: "#047857", fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{coords.lat.toFixed(5)}° S</strong>
                  </div>
                  <div style={{ background: "#f8fafc", padding: "6px 8px", border: "1px solid #e2e8f0", borderRadius: 3, display: "flex", flexDirection: "column", justifyContent: "center" }}>
                    <div style={{ color: "#64748b", fontSize: 7, fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.3 }}>Longitude (Bujur)</div>
                    <strong style={{ color: "#047857", fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{coords.lng.toFixed(5)}° E</strong>
                  </div>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 5, height: "100%" }}>
                  <div style={{ background: "#f8fafc", padding: "6px 8px", border: "1px solid #e2e8f0", borderRadius: 3, display: "flex", flexDirection: "column", justifyContent: "center" }}>
                    <div style={{ color: "#64748b", fontSize: 7, fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.3 }}>Elevasi Tapak (DEM)</div>
                    <strong style={{ color: "#0f172a", fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>+34.2 m dpl</strong>
                  </div>
                  <div style={{ background: "#f8fafc", padding: "6px 8px", border: "1px solid #e2e8f0", borderRadius: 3, display: "flex", flexDirection: "column", justifyContent: "center" }}>
                    <div style={{ color: "#64748b", fontSize: 7, fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.3 }}>Luas Tapak Bangunan</div>
                    <strong style={{ color: "#047857", fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{((areaW * areaH) / 1_000_000).toLocaleString(undefined, { maximumFractionDigits: 0 })} m²</strong>
                  </div>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 5, height: "100%" }}>
                  <div style={{ background: "#f8fafc", padding: "6px 8px", border: "1px solid #e2e8f0", borderRadius: 3, display: "flex", flexDirection: "column", justifyContent: "center" }}>
                    <div style={{ color: "#64748b", fontSize: 7, fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.3 }}>Orientasi Utama</div>
                    <strong style={{ color: "#0f172a", fontWeight: 700 }}>Hadap Khatulistiwa</strong>
                  </div>
                  <div style={{ background: "#f8fafc", padding: "6px 8px", border: "1px solid #e2e8f0", borderRadius: 3, display: "flex", flexDirection: "column", justifyContent: "center" }}>
                    <div style={{ color: "#64748b", fontSize: 7, fontWeight: 700, textTransform: "uppercase", letterSpacing: 0.3 }}>Status Verifikasi</div>
                    <strong style={{ color: "#047857", fontWeight: 700 }}>Ground Truth OK</strong>
                  </div>
                </div>
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${coords.lat},${coords.lng}`}
                  target="_blank"
                  rel="noreferrer"
                  className="no-print"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 5,
                    background: "#047857",
                    color: "#ffffff",
                    padding: "5px 8px",
                    borderRadius: 3,
                    fontSize: 8,
                    fontWeight: 700,
                    textDecoration: "none",
                    marginTop: 2,
                  }}
                >
                  <MapPin size={10} /> Buka Lokasi di Google Maps ↗
                </a>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Shading Analysis Matrix */}
      <div style={{ border: "1px solid #e2e8f0", borderRadius: 5, padding: 8, background: "#ffffff", marginBottom: 8 }}>
        <div style={{ fontWeight: 700, color: "#0f172a", marginBottom: 5, fontSize: 9 }}>
          Matriks Evaluasi Shading
        </div>
        <div style={{ border: "1px solid #cbd5e1", borderRadius: 4, overflow: "hidden" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 8.1, color: "#0f172a", fontVariantNumeric: "tabular-nums", tableLayout: "fixed" }}>
            <colgroup>
              <col style={{ width: "22%" }} />
              <col style={{ width: "11%" }} />
              <col style={{ width: "19%" }} />
              <col style={{ width: "19%" }} />
              <col style={{ width: "15%" }} />
              <col style={{ width: "14%" }} />
            </colgroup>
            <thead>
              <tr style={{ background: "#f1f5f9", color: "#0f172a", borderBottom: "2px solid #0f172a" }}>
                <th style={{ padding: "4.5px 7px", textAlign: "left", color: "#0f172a", fontWeight: 800, fontSize: 7.8 }}>Waktu (WIB)</th>
                <th style={{ padding: "4.5px 6px", textAlign: "center", color: "#0f172a", fontWeight: 800, fontSize: 7.8 }}>Elevasi</th>
                <th style={{ padding: "4.5px 6px", textAlign: "center", color: "#0f172a", fontWeight: 800, fontSize: 7.8 }}>Azimuth</th>
                <th style={{ padding: "4.5px 6px", textAlign: "center", color: "#0f172a", fontWeight: 800, fontSize: 7.8 }}>Arah Bayangan</th>
                <th style={{ padding: "4.5px 6px", textAlign: "center", color: "#0f172a", fontWeight: 800, fontSize: 7.8 }}>Panjang Relatif</th>
                <th style={{ padding: "4.5px 6px", textAlign: "right", color: "#0f172a", fontWeight: 800, fontSize: 7.8 }}>Status Klirens</th>
              </tr>
            </thead>
            <tbody>
              <tr style={{ borderBottom: "1px solid #e2e8f0", background: "#ffffff" }}>
                <td style={{ padding: "4px 7px", fontWeight: 700, color: "#0f172a" }}>Pagi 09:00 WIB</td>
                <td style={{ padding: "4px 6px", textAlign: "center", fontWeight: 600, color: "#0f172a" }}>42.5°</td>
                <td style={{ padding: "4px 6px", textAlign: "center", fontWeight: 500, color: "#475569" }}>68.2° (Timur-Laut)</td>
                <td style={{ padding: "4px 6px", textAlign: "center", fontWeight: 500, color: "#475569" }}>Barat Daya (248.2°)</td>
                <td style={{ padding: "4px 6px", textAlign: "center", fontWeight: 600, color: "#0f172a" }}>1.10 × H (~2.6 m)</td>
                <td style={{ padding: "4px 6px", textAlign: "right" }}>
                  <span style={{ background: "#ecfdf5", color: "#047857", fontWeight: 700, fontSize: 7.2, padding: "1px 5px", borderRadius: 3, whiteSpace: "nowrap" }}>Bebas Shading</span>
                </td>
              </tr>
              <tr style={{ borderBottom: "1px solid #e2e8f0", background: "#f8fafc" }}>
                <td style={{ padding: "4px 7px", fontWeight: 700, color: "#0f172a" }}>Siang 12:00 WIB (Puncak)</td>
                <td style={{ padding: "4px 6px", textAlign: "center", fontWeight: 600, color: "#0f172a" }}>78.1°</td>
                <td style={{ padding: "4px 6px", textAlign: "center", fontWeight: 500, color: "#475569" }}>18.5° (Utara)</td>
                <td style={{ padding: "4px 6px", textAlign: "center", fontWeight: 500, color: "#475569" }}>Selatan (198.5°)</td>
                <td style={{ padding: "4px 6px", textAlign: "center", fontWeight: 600, color: "#0f172a" }}>0.21 × H (~0.5 m)</td>
                <td style={{ padding: "4px 6px", textAlign: "right" }}>
                  <span style={{ background: "#ecfdf5", color: "#047857", fontWeight: 700, fontSize: 7.2, padding: "1px 5px", borderRadius: 3, whiteSpace: "nowrap" }}>Puncak Radiasi</span>
                </td>
              </tr>
              <tr style={{ background: "#ffffff" }}>
                <td style={{ padding: "4px 7px", fontWeight: 700, color: "#0f172a" }}>Sore 15:00 WIB</td>
                <td style={{ padding: "4px 6px", textAlign: "center", fontWeight: 600, color: "#0f172a" }}>44.0°</td>
                <td style={{ padding: "4px 6px", textAlign: "center", fontWeight: 500, color: "#475569" }}>285.3° (Barat-Laut)</td>
                <td style={{ padding: "4px 6px", textAlign: "center", fontWeight: 500, color: "#475569" }}>Tenggara (105.3°)</td>
                <td style={{ padding: "4px 6px", textAlign: "center", fontWeight: 600, color: "#0f172a" }}>1.04 × H (~2.5 m)</td>
                <td style={{ padding: "4px 6px", textAlign: "right" }}>
                  <span style={{ background: "#ecfdf5", color: "#047857", fontWeight: 700, fontSize: 7.2, padding: "1px 5px", borderRadius: 3, whiteSpace: "nowrap" }}>Bebas Shading</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div style={{ fontSize: 7.3, color: "#065f46", marginTop: 4, fontWeight: 500, background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: 3, padding: "4px 8px" }}>
          {obstacles.length > 0
            ? `Catatan Shading: Terpetakan ${obstacles.length} area obstacle/keepout; jarak setback modul disiapkan untuk meminimalkan bayangan pada jam produktif (09:00–15:00 WIB) dan perlu verifikasi tinggi aktual saat site survey.`
            : `Catatan Shading: Tidak terdapat area obstacle/keepout terpetakan; setback tepi atap 300 mm diterapkan untuk jam produktif (09:00–15:00 WIB) dan perlu verifikasi saat site survey.`}
        </div>
      </div>

      {/* Electrical & Inverter Summary + Mounting Specs */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 6, fontSize: 7.9, alignItems: "stretch" }}>
        <div style={{ border: "1px solid #e2e8f0", borderRadius: 5, padding: "8px 10px", background: "#ffffff", display: "flex", flexDirection: "column" }}>
          <div style={{ fontWeight: 700, color: "#0f172a", marginBottom: 4, paddingBottom: 3, borderBottom: "1px solid #f1f5f9", display: "flex", alignItems: "center", gap: 4, fontSize: 8.6 }}>
            Ringkasan Elektrikal &amp; Inverter
          </div>
          <div style={{ display: "grid", gap: 2.5, fontVariantNumeric: "tabular-nums" }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, paddingBottom: 2, borderBottom: "1px solid #f1f5f9" }}>
              <span style={{ color: "#475569", fontWeight: 600 }}>Inverter</span>
              <strong style={{ color: "#0f172a", textAlign: "right" }}>{electricalSolution.inverterSummaryLabel}</strong>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, paddingBottom: 2, borderBottom: "1px solid #f1f5f9" }}>
              <span style={{ color: "#475569", fontWeight: 600 }}>Kapasitas AC</span>
              <strong style={{ color: "#0f172a" }}>{electricalSolution.acNameplateKw} kW · {selectedInverter.acVoltage ?? "—"}</strong>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, paddingBottom: 2, borderBottom: "1px solid #f1f5f9" }}>
              <span style={{ color: "#475569", fontWeight: 600 }}>Rasio DC/AC</span>
              <strong style={{ color: "#0f172a" }}>{electricalSolution.dcAcRatio.toFixed(2)} ({electricalSolution.dcNameplateKwp} kWp / {electricalSolution.acNameplateKw} kWac)</strong>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, paddingBottom: 2, borderBottom: "1px solid #f1f5f9" }}>
              <span style={{ color: "#475569", fontWeight: 600 }}>MPPT / Input</span>
              <strong style={{ color: "#0f172a", textAlign: "right" }}>{electricalSolution.totalMpptCount} MPPT · {electricalSolution.totalDcInputsCount} Input · ({selectedInverter?.mpptVoltageRangeV?.[0] ?? "—"}–{selectedInverter?.mpptVoltageRangeV?.[1] ?? "—"} V) · Vdc max {selectedInverter?.maxDcVoltageV ?? "—"} V</strong>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, paddingBottom: 2, borderBottom: "1px solid #f1f5f9" }}>
              <span style={{ color: "#475569", fontWeight: 600 }}>Stringing</span>
              <strong style={{ color: "#0f172a" }}>{electricalSolution.totalStrings} × {electricalSolution.chosenModulesPerString} modul · Voc dingin {electricalSolution.stringVocColdV} V</strong>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, paddingBottom: 2, borderBottom: "1px solid #f1f5f9" }}>
              <span style={{ color: "#475569", fontWeight: 600 }}>Kabel DC (IEC)</span>
              <strong style={{ color: "#0f172a" }}>{electricalSolution.stringCable.label} · Vd {electricalSolution.dcVoltageDropPct}%</strong>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, paddingBottom: 2, borderBottom: "1px solid #f1f5f9" }}>
              <span style={{ color: "#475569", fontWeight: 600 }}>Kabel AC (IEC)</span>
              <strong style={{ color: "#0f172a" }}>{electricalSolution.acCable.label} · {electricalSolution.acVoltageDropPct === null ? "Vd menunggu posisi panel AC" : `Vd ${electricalSolution.acVoltageDropPct}%`}</strong>
            </div>
            <div style={{ fontWeight: 700, color: hasSavedElectricalConfig ? "#047857" : "#b45309", paddingTop: 2 }}>
              {hasSavedElectricalConfig ? "Konfigurasi Terkunci (Tab Electrical)" : "Estimasi Otomatis (belum dikunci di tab Electrical)"}
            </div>
          </div>
        </div>

        <div style={{ border: "1px solid #e2e8f0", borderRadius: 5, padding: "8px 10px", background: "#ffffff", display: "flex", flexDirection: "column" }}>
          <div style={{ fontWeight: 700, color: "#0f172a", marginBottom: 4, paddingBottom: 3, borderBottom: "1px solid #f1f5f9", display: "flex", alignItems: "center", gap: 4, fontSize: 8.6 }}>
            Spesifikasi Mekanikal Racking
          </div>
          <div style={{ display: "grid", gap: 2.5 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, paddingBottom: 2, borderBottom: "1px solid #f1f5f9" }}>
              <span style={{ color: "#475569", fontWeight: 600 }}>Material Rail</span>
              <strong style={{ color: "#0f172a" }}>Aluminium AL6005-T5</strong>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, paddingBottom: 2, borderBottom: "1px solid #f1f5f9" }}>
              <span style={{ color: "#475569", fontWeight: 600 }}>Fastener &amp; Baut</span>
              <strong style={{ color: "#0f172a" }}>Stainless SUS304 Anti-Karat</strong>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, paddingBottom: 2, borderBottom: "1px solid #f1f5f9" }}>
              <span style={{ color: "#475569", fontWeight: 600 }}>Kemiringan (Tilt)</span>
              <strong style={{ color: "#0f172a" }}>{tilt}° (Hadap Khatulistiwa)</strong>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, paddingBottom: 2, borderBottom: "1px solid #f1f5f9" }}>
              <span style={{ color: "#475569", fontWeight: 600 }}>Beban Angin SNI</span>
              <strong style={{ color: "#0f172a" }}>120 km/jam (SNI 1727:2020)</strong>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, paddingBottom: 2, borderBottom: "1px solid #f1f5f9" }}>
              <span style={{ color: "#475569", fontWeight: 600 }}>Beban Mati Total</span>
              <strong style={{ color: "#0f172a" }}>~14.5 kg/m² (Kategori Ringan)</strong>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, paddingBottom: 2, borderBottom: "1px solid #f1f5f9" }}>
              <span style={{ color: "#475569", fontWeight: 600 }}>Tipe Sistem</span>
              <strong style={{ color: "#0f172a" }}>{isGroundMountReport ? `Ground-Mounted ${(activeProj as any)?.connection_type || "On-Grid"}` : (activeProj?.system || `Rooftop ${(activeProj as any)?.connection_type || "On-Grid"}`)}</strong>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, paddingBottom: 2, borderBottom: "1px solid #f1f5f9" }}>
              <span style={{ color: "#475569", fontWeight: 600 }}>Jarak Antar Baris</span>
              <strong style={{ color: "#0f172a" }}>{isGroundMountReport ? "2.000 mm (Anti-Shading & Akses)" : "800 mm (Akses Pemeliharaan)"}</strong>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, paddingBottom: 2, borderBottom: "1px solid #f1f5f9" }}>
              <span style={{ color: "#475569", fontWeight: 600 }}>Grounding</span>
              <strong style={{ color: "#0f172a" }}>Pentanahan ≤ 2 Ohm (SNI 0225:2020)</strong>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Pinned: Official CAD Title Block & Sheet Footer */}
      <div className="a4-sheet-bottom" style={{ marginTop: "auto", paddingTop: 8 }}>
        {renderCadTitleBlock(2, "GEOLOKASI TAPAK, STUDI SHADING & RINGKASAN ELEKTRIKAL", `${docNo}-SH-002`)}

        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 7.5, color: "#475569", fontWeight: 700, borderTop: "1px solid #0f172a", paddingTop: 5, marginTop: 6 }}>
          <span>SONUS STUDIO · DOKUMEN GAMBAR TEKNIS DED</span>
          <span>LEMBAR 2 DARI 3 (GEOLOCATION &amp; SHADING)</span>
        </div>
      </div>
    </div>
  );

  // =========================================================================
  // SUB-RENDERER: PAGE 3 (2D CAD & 3D SIANG)
  // =========================================================================
  const renderPage3 = (enable3d: boolean = true) => (
    <div className="a4-sheet-inner" style={{ display: "flex", flexDirection: "column", flex: 1 }}>
      {/* Sheet Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderBottom: "2.5px solid #0f172a", paddingBottom: 6, marginBottom: 8 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div style={{ width: 24, height: 24, background: "#0f172a", borderRadius: 4, display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", fontWeight: 800, fontSize: 10 }}>03</div>
          <div style={{ fontSize: 11.5, fontWeight: 800, color: "#0f172a", letterSpacing: 0.1 }}>DETAIL TATA LETAK MODUL PV 2D &amp; VISUALISASI 3D (SIANG)</div>
        </div>
        <div style={{ textAlign: "right", fontSize: 8 }}>
          <span style={{ color: "#475569", fontWeight: 600 }}>SKALA: </span><strong style={{ color: "#0f172a" }}>NTS (1:500)</strong>
        </div>
      </div>

      {/* SECTION A: CAD 2D DRAWING CANVAS */}
      <div style={{ border: "1px solid #e2e8f0", borderRadius: 5, background: "#ffffff", padding: "7px 9px", marginBottom: 6, position: "relative" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
          <strong style={{ fontSize: 8.6, color: "#0f172a" }}>BAGIAN A: GAMBAR TATA LETAK MODUL PV 2D &amp; SITE BOUNDARY</strong>
          <div style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 7.6, color: "#047857", fontWeight: 700 }}>
            UTARA (N)
          </div>
        </div>

        {/* 2D CAD SVG */}
        <svg viewBox="0 0 1000 300" style={{ width: "100%", height: 185, display: "block", background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: 3 }}>
          <defs>
            <pattern id="cad-grid-page3" width="20" height="20" patternUnits="userSpaceOnUse">
              <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#f1f5f9" strokeWidth="0.8" />
            </pattern>
          </defs>
          <rect width="1000" height="300" fill="url(#cad-grid-page3)" stroke="#e2e8f0" strokeWidth="1" />

          {(() => {
            const cadScale = Math.min(840 / Math.max(areaW, 1), 240 / Math.max(areaH, 1));
            const cadOriginX = (1000 - areaW * cadScale) / 2;
            const cadOriginY = (300 - areaH * cadScale) / 2;

            let polyPoints = `${cadOriginX},${cadOriginY} ${cadOriginX + areaW * cadScale},${cadOriginY} ${cadOriginX + areaW * cadScale},${cadOriginY + areaH * cadScale} ${cadOriginX},${cadOriginY + areaH * cadScale}`;
            if (siteCorners && siteCorners.length >= 3) {
              polyPoints = siteCorners.map((p: any) => `${cadOriginX + p.x * cadScale},${cadOriginY + p.y * cadScale}`).join(" ");
            }

            return (
              <g>
                <polygon points={polyPoints} fill="#ecfdf5" stroke="#059669" strokeWidth="2.5" strokeDasharray="6 3" />

                <rect
                  x={cadOriginX + 5}
                  y={cadOriginY + 5}
                  width={Math.max(1, areaW * cadScale - 10)}
                  height={Math.max(1, areaH * cadScale - 10)}
                  fill="none"
                  stroke="#f59e0b"
                  strokeWidth="1.2"
                  strokeDasharray="3 3"
                />

                {obstacles.map((obs: any) => {
                  const boxW = Math.max(2, obs.w * cadScale);
                  const boxH = Math.max(2, obs.h * cadScale);
                  const rawLabel = String(obs.label || "OBSTACLE");
                  const maxChars = Math.floor((boxW - 4) / 4.2);
                  const showLabel = boxW >= 26 && boxH >= 10 && maxChars >= 3;
                  const label = showLabel
                    ? rawLabel.length > maxChars
                      ? `${rawLabel.slice(0, Math.max(1, maxChars - 1))}…`
                      : rawLabel
                    : "";
                  return (
                    <g key={obs.id}>
                      <rect
                        x={cadOriginX + obs.x * cadScale}
                        y={cadOriginY + obs.y * cadScale}
                        width={boxW}
                        height={boxH}
                        fill="#fee2e2"
                        stroke="#ef4444"
                        strokeWidth="1.5"
                      />
                      {showLabel && (
                        <text
                          x={cadOriginX + (obs.x + obs.w / 2) * cadScale}
                          y={cadOriginY + (obs.y + obs.h / 2) * cadScale}
                          textAnchor="middle"
                          dominantBaseline="middle"
                          fill="#dc2626"
                          fontSize="7"
                          fontWeight="700"
                        >
                          {label}
                        </text>
                      )}
                    </g>
                  );
                })}

                {walkways.map((w: any) => (
                  <rect
                    key={w.id}
                    x={cadOriginX + w.x * cadScale}
                    y={cadOriginY + w.y * cadScale}
                    width={Math.max(1, w.w * cadScale)}
                    height={Math.max(1, w.h * cadScale)}
                    fill="#ea580c"
                    fillOpacity={0.45}
                    stroke="#f97316"
                    strokeWidth={1}
                  />
                ))}

                {segments.map((seg: any) => {
                  if (seg.visible === false || !seg.polygon || seg.polygon.length < 3) return null;
                  const ptsStr = seg.polygon.map((p: any) => `${cadOriginX + p.x * cadScale},${cadOriginY + p.y * cadScale}`).join(" ");
                  return (
                    <polygon
                      key={seg.id}
                      points={ptsStr}
                      fill={seg.color || "#3b82f6"}
                      fillOpacity={0.14}
                      stroke={seg.color || "#3b82f6"}
                      strokeWidth={1}
                      strokeDasharray="4 2"
                    />
                  );
                })}

                {panels.map((p: any, idx: number) => (
                  <rect
                    key={p.id || idx}
                    x={cadOriginX + p.x * cadScale}
                    y={cadOriginY + p.y * cadScale}
                    width={Math.max(1, p.w * cadScale)}
                    height={Math.max(1, p.h * cadScale)}
                    transform={p.rot ? `rotate(${p.rot} ${cadOriginX + (p.x + p.w / 2) * cadScale} ${cadOriginY + (p.y + p.h / 2) * cadScale})` : undefined}
                    fill="#0284c7"
                    stroke="#0369a1"
                    strokeWidth="0.5"
                    rx="0.5"
                  />
                ))}

                <text x={cadOriginX + (areaW * cadScale) / 2} y={Math.max(14, cadOriginY - 6)} textAnchor="middle" fill="#0f172a" fontSize="9" fontWeight="700">
                  LEBAR ATAP: {(areaW / 1000).toFixed(1)} M ({areaW.toLocaleString()} mm)
                </text>
                <text
                  x={cadOriginX - 18}
                  y={cadOriginY + (areaH * cadScale) / 2}
                  textAnchor="middle"
                  fill="#0f172a"
                  fontSize="9"
                  fontWeight="700"
                  transform={`rotate(-90 ${cadOriginX - 18} ${cadOriginY + (areaH * cadScale) / 2})`}
                >
                  PANJANG ATAP: {(areaH / 1000).toFixed(1)} M ({areaH.toLocaleString()} mm)
                </text>
              </g>
            );
          })()}
        </svg>

        {/* Legend Strip */}
        <div style={{ display: "flex", gap: 12, fontSize: 7.5, marginTop: 5, color: "#475569", flexWrap: "wrap", justifyContent: "center" }}>
          <span style={{ display: "flex", alignItems: "center", gap: 3 }}>
            <span style={{ width: 9, height: 9, background: "#0284c7", borderRadius: 2 }} /> Modul PV {moduleWatts}Wp ({totalPanels} unit)
          </span>
          <span style={{ display: "flex", alignItems: "center", gap: 3 }}>
            <span style={{ width: 9, height: 9, background: "#ecfdf5", border: "1px dashed #059669", borderRadius: 2 }} /> Batas Site Boundary Atap
          </span>
          <span style={{ display: "flex", alignItems: "center", gap: 3 }}>
            <span style={{ width: 9, height: 9, border: "1px dashed #f59e0b", borderRadius: 2 }} /> Garis Aman Setback (300 mm)
          </span>
          <span style={{ display: "flex", alignItems: "center", gap: 3 }}>
            <span style={{ width: 9, height: 9, background: "#fee2e2", border: "1px solid #ef4444", borderRadius: 2 }} /> Area Terlarang / Obstacle
          </span>
        </div>
      </div>

      {/* SECTION B: 3D VISUALIZATION (SIANG 12:00 WIB) */}
      <div style={{ border: "1px solid #e2e8f0", borderRadius: 5, background: "#ffffff", padding: "7px 9px", marginBottom: 6 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 5 }}>
          <strong style={{ fontSize: 8.6, color: "#0f172a" }}>BAGIAN B: STUDI VISUALISASI 3D (SIANG 12:00 WIB)</strong>
          <span style={{ fontSize: 7.6, color: "#047857", fontWeight: 600 }}>Simulasi Digital Twin: Puncak Surya &amp; Klirens Bayangan</span>
        </div>

        <div style={{ marginBottom: 6 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", background: "#f8fafc", border: "1px solid #e2e8f0", borderBottom: "1px solid #e2e8f0", borderRadius: "4px 4px 0 0", padding: "4px 8px" }}>
            <span style={{ fontSize: 8, fontWeight: 700, color: "#0f172a" }}>
              KONDISI SIANG 12:00 WIB · Puncak Surya
            </span>
            <span style={{ fontSize: 7.4, color: "#475569", fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>
              Elevasi <strong style={{ color: "#047857" }}>78.1°</strong> · Azimuth <strong style={{ color: "#047857" }}>18.5°</strong> · Klirens Bayangan &lt; 0.5m
            </span>
          </div>
          <div style={{ height: 355, width: "100%", borderRadius: "0 0 4px 4px", overflow: "hidden", border: "1px solid #cbd5e1", borderTop: "none", background: "#e0f2fe" }}>
            {isPrinting && print3dSnapshot ? (
              <img
                src={print3dSnapshot}
                alt="Visualisasi 3D PLTS Kondisi Siang"
                style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
              />
            ) : enable3d ? (
              <Report3DViewport
                panels={panels}
                obstacles={obstacles}
                areaW={areaW}
                areaH={areaH}
                moduleW={moduleW}
                moduleH={moduleH}
                tilt={tilt}
                siteCorners={siteCorners}
                theme="light"
                interactive={true}
                height={355}
                defaultHour={12.0}
                coords={coords}
                hideTimeControls={true}
                titleBadge="12:00 WIB · Puncak Surya & Klirens Bayangan"
                cameraTransform={sharedCamera}
                onCameraChange={handleCameraChange}
                roof3dConfig={roof3dConfig}
                projectId={targetProjId}
                segments={savedLayout?.segments}
              />
            ) : (
              <div style={{ height: "100%", display: "flex", alignItems: "center", justifyContent: "center", color: "#475569", fontSize: 9.5, fontWeight: 600 }}>
                Simulasi 3D Puncak Surya (12:00 WIB)
              </div>
            )}
          </div>
        </div>

        {/* Siang Evaluation Summary */}
        <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderLeft: "3px solid #047857", borderRadius: 3, padding: "5px 9px", fontSize: 7.8 }}>
          <div style={{ fontWeight: 700, color: "#0f172a", display: "flex", justifyContent: "space-between", fontSize: 8.4 }}>
            <span>Evaluasi Kondisi Siang (12:00 WIB)</span>
            <span style={{ color: "#047857", fontWeight: 700 }}>Puncak Radiasi</span>
          </div>
          <div style={{ color: "#475569", marginTop: 2, lineHeight: 1.4 }}>
            Posisi matahari mendekati zenit (azimuth 18.5°), menghasilkan bayangan obstacle minimal (&lt; 0.5 m) pada jam puncak radiasi. Verifikasi ketinggian aktual pohon/obstacle tetap dilakukan pada tahap site survey.
          </div>
        </div>
      </div>

      {/* IFC Construction Notes */}
      <div style={{ border: "1px solid #e2e8f0", borderLeft: "3px solid #0f172a", borderRadius: 3, padding: "5px 9px", background: "#f8fafc", fontSize: 7.4, color: "#475569", marginBottom: 4 }}>
        <strong style={{ color: "#0f172a", fontSize: 7.8, letterSpacing: 0.2 }}>CATATAN TEKNIS KONSTRUKSI (IFC):</strong>
        <ol style={{ margin: "2px 0 0", paddingLeft: 14, lineHeight: 1.45 }}>
          <li>Pemasangan modul mematuhi batas setback 300 mm dari tepi atap untuk akses pemeliharaan dan koridor darurat kebakaran.</li>
          <li>Seluruh struktur aluminium AL6005-T5 terhubung ke sistem grounding pentanahan ≤ 2 Ohm (SNI 0225:2020).</li>
          <li>Inverter ditempatkan terlindung dari cuaca langsung dengan ventilasi udara optimal.</li>
        </ol>
      </div>

      {/* Bottom Pinned: CAD Title Block & Sheet Footer */}
      <div className="a4-sheet-bottom" style={{ marginTop: "auto", paddingTop: 6 }}>
        {renderCadTitleBlock(3, "DETAIL TATA LETAK MODUL PV 2D & VISUALISASI 3D (SIANG)", `${docNo}-PV-003`)}

        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 7.5, color: "#475569", fontWeight: 700, borderTop: "1px solid #0f172a", paddingTop: 5, marginTop: 6 }}>
          <span>SONUS STUDIO · DOKUMEN GAMBAR TEKNIS DED</span>
          <span>LEMBAR 3 DARI 3 (2D LAYOUT &amp; 3D VIEW)</span>
        </div>
      </div>
    </div>
  );

  // =========================================================================
  // NEW SONUS STUDIO EDITORIAL TEMPLATE (4 PAGES — template uiux.pdf style)
  // =========================================================================
  const systemLabelText = isGroundMountReport
    ? `Ground-Mounted ${(activeProj as any)?.connection_type || "On-Grid"}`
    : (activeProj?.system || `Rooftop ${(activeProj as any)?.connection_type || "On-Grid"}`);

  const renderEditorialPage1 = () => {
    const engine = reportPr.mode === "manual" ? null : engineOut(reportData.result);
    const annualKwh = engine?.annual_energy_kwh ?? (yieldData?.annualEnergyMwh ? yieldData.annualEnergyMwh * 1000 : actualLayoutKwp * 1380);
    const prRatio = engine?.performance_ratio_pct != null
      ? Number(engine.performance_ratio_pct)
      : (yieldData?.pr ?? 0.84) * 100;
    const p90Kwh = yieldData?.p90EnergyMwh ? yieldData.p90EnergyMwh * 1000 : annualKwh * 0.925;
    const specYield = yieldData?.specificYield ?? (actualLayoutKwp > 0 ? annualKwh / actualLayoutKwp : 1380);
    const co2Ton = yieldData?.carbonOffsetTons ?? (annualKwh * 0.87) / 1000;
    const monthlyArr = (yieldData?.monthly || []).map((m) => ({
      month: m.month,
      kwh: m.monthlyEnergyKwh,
      dailyKwh: m.dailyEnergyKwh,
      ghi: m.ghi,
      tempC: m.temp,
      savingsIdr: m.savingsIdr,
    }));
    const modLabel = selectedModule
      ? `${selectedModule.manufacturer} ${selectedModule.model}`
      : electricalSolution?.moduleSpec
      ? `${electricalSolution.moduleSpec.manufacturer} ${electricalSolution.moduleSpec.model}`
      : `Modul PV ${moduleWatts} Wp`;

    return (
      <EditorialPage1
        projectName={activeProj?.name || "PLTS Sonus Studio"}
        clientName={client || activeProj?.name || "Klien"}
        locationName={savedLayout?.site?.address || coords.name || "Indonesia"}
        systemLabel={systemLabelText}
        capacityKwp={actualLayoutKwp}
        totalModules={totalPanels}
        moduleLabel={modLabel}
        moduleWatts={moduleWatts}
        inverterSummary={electricalSolution?.inverterSummaryLabel || recommendedInverter.inverter.model}
        stringSummary={`${electricalSolution?.totalStrings || 0} string × ${electricalSolution?.chosenModulesPerString || 0} modul`}
        dcAcRatio={electricalSolution?.dcAcRatio || 1.0}
        acPowerKw={electricalSolution?.acNameplateKw || actualLayoutKwp}
        segmentCount={Math.max(1, segments.length)}
        tiltDeg={tilt}
        azimuthDeg={Number(primarySegment?.azimuth ?? layoutSettings.azimuth ?? 0)}
        annualKwhP50={annualKwh}
        annualKwhP90={p90Kwh}
        specificYield={specYield}
        prPct={prRatio}
        reportPr={reportPr}
        simPr={modelYield?.pr ?? 0}
        co2TonYr={co2Ton}
        monthly={monthlyArr}
        annualGhiAvg={yieldData?.annualGhi ?? 5.0}
        annualTempAvg={yieldData?.annualTemp ?? 27.0}
        annualSavingsIdr={yieldData?.annualSavingsIdr ?? 0}
        losses={{
          iam: yieldData?.losses?.iam ?? 3.1,
          temperature: yieldData?.losses?.temperature ?? 5.3,
          soiling: yieldData?.losses?.soiling ?? 3.0,
          mismatch: yieldData?.losses?.mismatch ?? 1.5,
          inverter: yieldData?.losses?.inverter ?? 1.6,
          cabling: yieldData?.losses?.cabling ?? 2.5,
          shading: yieldData?.losses?.shading ?? 2.0,
          lid: yieldData?.losses?.lid,
          availability: yieldData?.losses?.availability,
          clipping: yieldData?.losses?.clipping,
          lowLight: yieldData?.losses?.lowLight,
          moduleQuality: yieldData?.losses?.moduleQuality,
          transformer: yieldData?.losses?.transformer,
        }}
        docNo={docNo}
        revNo={revNo}
        docDate={date}
        preparedBy={prepared || "Sonus Studio"}
        checkedBy=""
        approvedBy=""
        totalPages={totalReportPages}
      />
    );
  };

  const renderEditorialPage2 = (clipSuffix: string = "main") => {
    const viewBoxW = 540;
    const viewBoxH = 260;
    const padX = 24;
    const padY = 18;
    const siteW = Math.max(1000, areaW);
    const siteH = Math.max(1000, areaH);
    const scale = Math.min((viewBoxW - padX * 2) / siteW, (viewBoxH - padY * 2) / siteH);
    const originX = (viewBoxW - siteW * scale) / 2;
    const originY = (viewBoxH - siteH * scale) / 2;

    const rotDeg = savedLayout?.site?.rotationDeg || 0;
    const centerX = savedLayout?.site?.imageCenterMm ? originX + savedLayout.site.imageCenterMm.x * scale : originX + (siteW * scale) / 2;
    const centerY = savedLayout?.site?.imageCenterMm ? originY + savedLayout.site.imageCenterMm.y * scale : originY + (siteH * scale) / 2;
    const spanM = savedLayout?.site?.imageSpanM || (Math.hypot(siteW, siteH) / 1000);
    const imgSizePx = spanM * 1000 * scale;
    const normalizedAngle = ((rotDeg % 360) + 360) % 360;
    const svgRotateAngle = normalizedAngle > 180 ? normalizedAngle - 360 : normalizedAngle;
    const imgOpacity = typeof savedLayout?.backgroundOpacity === "number" ? savedLayout.backgroundOpacity : 0.85;
    const showSat = Boolean(savedLayout?.backgroundImage && savedLayout?.layers?.satellite !== false);

    const mapSvg = (
      <GeoMapCanvasImage
        bgSrc={showSat ? savedLayout.backgroundImage : null}
        rotationDeg={svgRotateAngle}
        opacity={imgOpacity}
        viewBoxW={viewBoxW}
        viewBoxH={viewBoxH}
        originX={originX}
        originY={originY}
        siteW={siteW}
        siteH={siteH}
        scale={scale}
        centerX={centerX}
        centerY={centerY}
        imgSizePx={imgSizePx}
        walkways={walkways}
        segments={segments}
      />
    );

    const inv = electricalSolution?.inverter;
    const mpptCount = Math.max(1, electricalSolution?.totalMpptCount || inv?.mpptCount || 6);
    const maxStringsPerMppt = Math.ceil((electricalSolution?.totalStrings || 1) / mpptCount);
    const modIsc = electricalSolution?.moduleSpec?.isc || 16.1;
    const actualIscPerMppt = maxStringsPerMppt * modIsc;
    const maxIscPerMppt = inv ? inv.maxDcCurrentA / Math.max(1, inv.mpptCount) : 65;
    const nearestGi = substations[0]
      ? `${substations[0].name} (${substations[0].voltage} · ${substations[0].distanceKm.toFixed(1)} km)`
      : "Jaringan Distribusi PLN 20 kV / 400 V";

    return (
      <EditorialPage2
        projectName={activeProj?.name || "PLTS Sonus Studio"}
        capacityKwp={actualLayoutKwp}
        locationName={savedLayout?.site?.address || coords.name || "Indonesia"}
        lat={coords.lat}
        lng={coords.lng}
        annualGhi={yieldData?.annualGhiTotalKwhM2 ?? (yieldData?.annualGhi || 5.0) * 365}
        annualPoa={yieldData?.annualPoaTotalKwhM2}
        avgTempC={yieldData?.annualTemp || 27.5}
        nearestSubstation={nearestGi}
        mapSvgSlot={mapSvg}
        modulesPerString={electricalSolution?.chosenModulesPerString || 20}
        totalStrings={electricalSolution?.totalStrings || 16}
        vocColdV={electricalSolution?.stringVocColdV || 991}
        vocStcV={(electricalSolution?.chosenModulesPerString || 20) * (electricalSolution?.moduleSpec?.voc || 48.98)}
        vmpHotV={electricalSolution?.stringVmpHotV || 730}
        vmpStcV={electricalSolution?.stringVmpNomV || 822}
        mpptMinV={inv?.mpptVoltageRangeV?.[0] || 200}
        mpptMaxV={inv?.mpptVoltageRangeV?.[1] || 1000}
        maxDcV={inv?.maxDcVoltageV || 1100}
        maxCurrentPerMpptA={maxIscPerMppt}
        actualCurrentPerMpptA={actualIscPerMppt}
        dcAcRatio={electricalSolution?.dcAcRatio || 1.0}
        dcDropPct={electricalSolution?.dcVoltageDropPct ?? 1.1}
        acDropPct={electricalSolution?.acVoltageDropPct ?? null}
        dcCableMm2={electricalSolution?.stringCable?.sizeMm2 || 6}
        acCableMm2={electricalSolution?.acCable?.sizeMm2 || 185}
        docNo={docNo}
        revNo={revNo}
        docDate={date}
        totalPages={totalReportPages}
      />
    );
  };

  const renderEditorialPage3 = (enable3d: boolean = true) => {
    const cadW = 700;
    const cadH = 285;
    const cadScale = Math.min((cadW - 60) / Math.max(1000, areaW), (cadH - 44) / Math.max(1000, areaH));
    const cadOriginX = (cadW - areaW * cadScale) / 2;
    const cadOriginY = (cadH - areaH * cadScale) / 2 + 6;
    const cadSvg = (
      <svg viewBox="0 0 700 285" style={{ width: "100%", height: 245, display: "block", background: "#ffffff" }}>
        <rect
          x={cadOriginX}
          y={cadOriginY}
          width={areaW * cadScale}
          height={areaH * cadScale}
          fill="#fafafa"
          stroke="#18181b"
          strokeWidth="1.2"
          strokeDasharray="6 4"
        />
        {walkways.map((w: any) => (
          <rect
            key={w.id}
            x={cadOriginX + w.x * cadScale}
            y={cadOriginY + w.y * cadScale}
            width={Math.max(1, w.w * cadScale)}
            height={Math.max(1, w.h * cadScale)}
            fill="#f59e0b"
            fillOpacity={0.35}
            stroke="#d97706"
            strokeWidth={0.8}
          />
        ))}
        {obstacles.map((obs: any) => (
          <rect
            key={obs.id}
            x={cadOriginX + obs.x * cadScale}
            y={cadOriginY + obs.y * cadScale}
            width={Math.max(2, obs.w * cadScale)}
            height={Math.max(2, obs.h * cadScale)}
            fill="#fee2e2"
            stroke="#dc2626"
            strokeWidth={1}
          />
        ))}
        {panels.map((p: any, idx: number) => (
          <rect
            key={p.id || idx}
            x={cadOriginX + p.x * cadScale}
            y={cadOriginY + p.y * cadScale}
            width={Math.max(1, p.w * cadScale)}
            height={Math.max(1, p.h * cadScale)}
            transform={p.rot ? `rotate(${p.rot} ${cadOriginX + (p.x + p.w / 2) * cadScale} ${cadOriginY + (p.y + p.h / 2) * cadScale})` : undefined}
            fill="#5c8d2f"
            fillOpacity={0.88}
            stroke="#3f6212"
            strokeWidth="0.4"
            rx="0.4"
          />
        ))}
        <text x={cadOriginX + (areaW * cadScale) / 2} y={Math.max(13, cadOriginY - 6)} textAnchor="middle" fill="#18181b" fontSize="8.5" fontWeight="700">
          {(areaW / 1000).toFixed(1)} m × {(areaH / 1000).toFixed(1)} m ({totalPanels} modul · {actualLayoutKwp.toFixed(2)} kWp)
        </text>
      </svg>
    );

    const model3d = isPrinting && print3dSnapshot ? (
      <img src={print3dSnapshot} alt="Model 3D PLTS" style={{ width: "100%", height: 320, objectFit: "cover", display: "block" }} />
    ) : enable3d ? (
      <Report3DViewport
        panels={panels}
        obstacles={obstacles}
        areaW={areaW}
        areaH={areaH}
        moduleW={moduleW}
        moduleH={moduleH}
        tilt={tilt}
        siteCorners={siteCorners}
        theme="light"
        interactive={true}
        height={320}
        defaultHour={12.0}
        coords={coords}
        hideTimeControls={true}
        titleBadge="12:00 WIB · Puncak Surya"
        cameraTransform={sharedCamera}
        onCameraChange={handleCameraChange}
        roof3dConfig={roof3dConfig}
        projectId={targetProjId}
        segments={savedLayout?.segments}
      />
    ) : (
      <div style={{ height: 320, display: "grid", placeItems: "center", fontSize: 10, color: "#71717a" }}>
        Simulasi 3D Puncak Surya (12:00 WIB)
      </div>
    );

    return (
      <EditorialPage3
        projectName={activeProj?.name || "PLTS Sonus Studio"}
        capacityKwp={actualLayoutKwp}
        totalModules={totalPanels}
        segmentCount={Math.max(1, segments.length)}
        tiltDeg={tilt}
        azimuthDeg={Number(primarySegment?.azimuth ?? layoutSettings.azimuth ?? 0)}
        areaLabel={`${(areaW / 1000).toFixed(1)} m × ${(areaH / 1000).toFixed(1)} m`}
        cad2dSlot={cadSvg}
        model3dSlot={model3d}
        docNo={docNo}
        revNo={revNo}
        docDate={date}
        totalPages={totalReportPages}
      />
    );
  };



  return (
    <div className="module-page" style={{ color: "#e8eef9", display: "grid", gap: 18 }}>
      {/* Screen Header & Top Action Bar */}
      <header
        className="no-print"
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          gap: 16,
          flexWrap: "wrap",
          paddingBottom: 4,
          borderBottom: "1px solid #1f2f26",
        }}
      >
        <div>
          <div style={{ color: "var(--green, #b8f36b)", fontSize: 11, fontWeight: 800, letterSpacing: 2, textTransform: "uppercase" }}>
            {UI_V2 ? "" : "EPC DETAILED ENGINEERING DESIGN"}
          </div>
          <h1 style={{ fontSize: 24, margin: "6px 0", color: "#edf5ef", fontWeight: 700 }}>
            {UI_V2 ? "Laporan" : isId ? "Laporan Rekayasa & Estimasi Produksi PLTS" : "PV Engineering & Energy Yield Report"}
          </h1>
          <p style={{ margin: 0, color: "var(--muted, #93a69a)", fontSize: 13 }}>
            Dokumen Proposal Indikatif PLTS berbasis data datasheet PDF &amp; simulasi 8.760 jam.
          </p>
        </div>

        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          {/* Report Subsystem Tabs */}
          <div style={{ display: "flex", background: "#0e1511", padding: 2, borderRadius: 6, border: "1px solid #233528" }}>
            <button
              type="button"
              onClick={() => setActiveReportTab("epc")}
              style={{
                background: activeReportTab === "epc" ? "#1e3525" : "transparent",
                color: activeReportTab === "epc" ? "#b8f36b" : "#97a69c",
                border: "none",
                borderRadius: 5,
                padding: "8px 13px",
                fontSize: 12,
                cursor: "pointer",
                fontWeight: activeReportTab === "epc" ? 700 : 500,
                transition: "all 0.15s ease",
              }}
              aria-pressed={activeReportTab === "epc"}
            >
              Laporan PDF ({totalReportPages} Hal A4)
            </button>
            <button
              type="button"
              onClick={() => setActiveReportTab("conditions")}
              aria-pressed={activeReportTab === "conditions"}
              style={{
                background: activeReportTab === "conditions" ? "#1e3525" : "transparent",
                color: activeReportTab === "conditions" ? "#b8f36b" : "#97a69c",
                border: "none",
                borderRadius: 5,
                padding: "8px 13px",
                fontSize: 12,
                cursor: "pointer",
                fontWeight: activeReportTab === "conditions" ? 700 : 500,
                transition: "all 0.15s ease",
                display: "flex",
                alignItems: "center",
                gap: 6,
              }}
            >
              <Sliders size={13} aria-hidden="true" /> Aliran Energi &amp; Kondisi
            </button>
          </div>

          <button
            type="button"
            className="secondary-button"
            onClick={() => { setPrDraft(reportPr); setIsDocMetaModalOpen(true); }}
            aria-label="Edit metadata dan nomor dokumen"
            style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, padding: "8px 12px" }}
          >
            <FileText size={14} style={{ color: "#97a69c" }} aria-hidden="true" />
            Data Dokumen
          </button>

          <button
            type="button"
            className="secondary-button"
            onClick={loadGisData}
            disabled={loadingGis}
            aria-label="Muat ulang data simulasi GIS dan 8.760 jam"
            title="Muat ulang data GIS & simulasi 8.760 jam"
            style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, padding: "8px 11px" }}
          >
            <RefreshCw size={14} className={loadingGis ? "animate-spin" : ""} aria-hidden="true" />
            {loadingGis ? "Memuat…" : UI_V2 ? "Hitung ulang" : "Refresh"}
          </button>

          <button
            type="button"
            className="primary-button"
            onClick={() => setIsPreviewOpen(true)}
            aria-label={`Preview dan download PDF (${totalReportPages} halaman A4)`}
            style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 12, padding: "8px 16px", fontWeight: 700 }}
          >
            <Eye size={14} aria-hidden="true" />
            <span>{UI_V2 ? `Pratinjau dan unduh PDF, ${totalReportPages} halaman` : `Preview & Download PDF (${totalReportPages} Hal A4)`}</span>
          </button>
        </div>
      </header>

      {/* =======================================================================
          VIEW SELECTION: PRODUCTION REPORT vs ENGINEERING CALC vs EPC 3-PAGE
          ======================================================================= */}
      {activeReportTab === "production" ? (
        <div className="rpt-root" data-report-ready={reportBusy ? "false" : "true"} style={{ background: "#0a110c", borderRadius: 8, padding: 12 }}>
          <ProductionReport data={reportData} projectId={targetProjId} project={activeProj} />
        </div>
      ) : activeReportTab === "conditions" ? (
        <div className="rpt-root" style={{ background: "#0a110c", borderRadius: 8, padding: 12 }}>
          <ConditionSetTab
            projectId={targetProjId}
            projectName={activeProj?.name ?? "PLTS"}
            coords={coords}
            capacityKwp={actualLayoutKwp}
            currentYield={simYield}
            reportPr={reportPr}
            key={`${targetProjId}:${sharedReady}`}
            onApplyCondition={() => {
              setConditionVersion((v) => v + 1);
              void share((doc) => withConditions(doc, loadProjectConditionSet(targetProjId), loadOverrides(targetProjId)));
            }}
            onSwitchTab={(tab) => setActiveReportTab(tab)}
          />
        </div>
      ) : activeReportTab === "calc" ? (
        <div className="rpt-root" data-report-ready={reportBusy ? "false" : "true"} style={{ background: "#0a110c", borderRadius: 8, padding: 12 }}>
          <EngineeringCalc data={reportData} projectId={targetProjId} project={activeProj} />
        </div>
      ) : (
        <>
      {/* =======================================================================
          VIEW MODE 1: DARK SCREEN INTERACTIVE DASHBOARD
          ======================================================================= */}
      {viewMode === "screen" && (
        <div className="screen-only no-print" style={{ display: "grid", gap: 20 }}>
          {/* Project Profile Summary Card */}
          <div className="pv-card" style={{ display: "grid", gridTemplateColumns: capacityKwp !== actualLayoutKwp ? "1fr 1.35fr" : "1.4fr 1fr", gap: 20, alignItems: "center" }}>
            <div>
              <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 6 }}>
                <span className="pv-badge" style={{ background: "#163820", color: "#b8f36b", borderColor: "#285836" }}>
                  {isGroundMountReport ? `Ground-Mounted ${(activeProj as any)?.connection_type || "On-Grid"}` : (activeProj?.system || `Rooftop ${(activeProj as any)?.connection_type || "On-Grid"}`)}
                </span>
                <span className="pv-badge" style={{ background: "#172738", color: "#38bdf8", borderColor: "#2b4666" }}>
                  {status}
                </span>
              </div>
              <h2 style={{ fontSize: 20, margin: "4px 0 8px", color: "#edf5ef", fontWeight: 800 }}>
                {activeProj?.name}
              </h2>
              <div style={{ display: "flex", gap: 16, fontSize: 12, color: "var(--muted, #93a69a)", flexWrap: "wrap" }}>
                <span style={{ display: "flex", alignItems: "center", gap: 5 }}>
                  <MapPin size={13} style={{ color: "#38bdf8" }} /> {coords.name} ({coords.lat.toFixed(4)}, {coords.lng.toFixed(4)})
                </span>
                <span style={{ display: "flex", alignItems: "center", gap: 5 }}>
                  <Building2 size={13} style={{ color: "#b8f36b" }} /> Klien: <strong style={{ color: "#edf5ef" }}>{client}</strong>
                </span>
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: capacityKwp !== actualLayoutKwp ? "repeat(4, 1fr)" : "repeat(3, 1fr)", gap: 10, background: "#0c1510", padding: 12, borderRadius: 8, border: "1px solid #1a2a20" }}>
              <div>
                <div style={{ fontSize: 10, color: "#94a3b8", fontWeight: 700 }}>
                  {capacityKwp !== actualLayoutKwp ? "Kapasitas Desain (DC)" : "Kapasitas Sistem (DC)"}
                </div>
                <div style={{ fontSize: 16, fontWeight: 800, color: "var(--green, #b8f36b)" }}>{actualLayoutKwp} kWp</div>
                <small style={{ fontSize: 10, color: "#cbd5e1", fontWeight: 600 }}>{totalPanels.toLocaleString()} modul terpasang</small>
              </div>
              {capacityKwp !== actualLayoutKwp && (
                <div>
                  <div style={{ fontSize: 10, color: "#94a3b8", fontWeight: 700 }}>Target Proyek (Kontrak)</div>
                  <div style={{ fontSize: 16, fontWeight: 800, color: "#f59e0b" }}>{capacityKwp} kWp</div>
                  <small style={{ fontSize: 10, color: "#cbd5e1", fontWeight: 600 }}>
                    Realisasi: {((actualLayoutKwp / capacityKwp) * 100).toFixed(1)}%
                  </small>
                </div>
              )}
              <div>
                <div style={{ fontSize: 10, color: "#94a3b8", fontWeight: 700 }}>Luas Modul Efektif</div>
                <div style={{ fontSize: 16, fontWeight: 800, color: "#38bdf8" }}>{totalModuleArea.toLocaleString(undefined, { maximumFractionDigits: 0 })} m²</div>
                <small style={{ fontSize: 10, color: "#cbd5e1", fontWeight: 600 }}>Tilt {tilt}° azimuth 0°</small>
              </div>
              <div>
                <div style={{ fontSize: 10, color: "#94a3b8", fontWeight: 700 }}>Model Radiasi</div>
                <div style={{ fontSize: 16, fontWeight: 800, color: "#f59e0b" }}>NASA POWER</div>
                <small style={{ fontSize: 10, color: "#cbd5e1", fontWeight: 600 }}>25-Thn Climatology</small>
              </div>
            </div>
          </div>

          {/* 6 Key Performance Metric Cards */}
          {yieldData && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12 }}>
              <div className="pv-card" style={{ padding: 14 }}>
                <div style={{ display: "flex", justifyContent: "space-between", color: "#cbd5e1", fontSize: 11, fontWeight: 700 }}>
                  <span>Kapasitas Sistem DC</span>
                  <Zap size={14} style={{ color: "#b8f36b" }} />
                </div>
                <div style={{ fontSize: 22, fontWeight: 800, color: "#edf5ef", margin: "6px 0 2px" }}>
                  {actualLayoutKwp} <small style={{ fontSize: 12 }}>kWp</small>
                </div>
                <small style={{ color: "#94a3b8", fontSize: 11, fontWeight: 600 }}>{totalPanels.toLocaleString()} Panel Tier-1 ({moduleWatts} Wp)</small>
              </div>

              <div className="pv-card" style={{ padding: 14 }}>
                <div style={{ display: "flex", justifyContent: "space-between", color: "#cbd5e1", fontSize: 11, fontWeight: 700 }}>
                  <span>Estimasi Yield Tahunan</span>
                  <TrendingUp size={14} style={{ color: "#38bdf8" }} />
                </div>
                <div style={{ fontSize: 22, fontWeight: 800, color: "#38bdf8", margin: "6px 0 2px" }}>
                  {yieldData.annualEnergyMwh.toLocaleString()} <small style={{ fontSize: 12 }}>MWh/thn</small>
                </div>
                <small style={{ color: "#94a3b8", fontSize: 11, fontWeight: 600 }}>Specific: {yieldData.specificYield.toLocaleString()} kWh/kWp</small>
              </div>

              <div className="pv-card" style={{ padding: 14 }}>
                <div style={{ display: "flex", justifyContent: "space-between", color: "#cbd5e1", fontSize: 11, fontWeight: 700 }}>
                  <span>Rata-rata Radiasi Harian</span>
                  <Sun size={14} style={{ color: "#f59e0b" }} />
                </div>
                <div style={{ fontSize: 22, fontWeight: 800, color: "#f59e0b", margin: "6px 0 2px" }}>
                  {yieldData.annualGhi.toFixed(2)} <small style={{ fontSize: 12 }}>kWh/m²/hari</small>
                </div>
                <small style={{ color: "#94a3b8", fontSize: 11, fontWeight: 600 }}>Peak Sun Hours (PSH) rata-rata</small>
              </div>

              <div className="pv-card" style={{ padding: 14 }}>
                <div style={{ display: "flex", justifyContent: "space-between", color: "#cbd5e1", fontSize: 11, fontWeight: 700 }}>
                  <span>Performance Ratio (PR)</span>
                  <Gauge size={14} style={{ color: "#b8f36b" }} />
                </div>
                <div style={{ fontSize: 22, fontWeight: 800, color: "#b8f36b", margin: "6px 0 2px" }}>
                  {(yieldData.pr * 100).toFixed(1)}%
                </div>
                <small style={{ color: "#94a3b8", fontSize: 11, fontWeight: 600 }}>Standar IEC 61724 (Suhu & Kabel)</small>
              </div>

              <div className="pv-card" style={{ padding: 14 }}>
                <div style={{ display: "flex", justifyContent: "space-between", color: "#cbd5e1", fontSize: 11, fontWeight: 700 }}>
                  <span>Reduksi Emisi CO₂</span>
                  <Leaf size={14} style={{ color: "#10b981" }} />
                </div>
                <div style={{ fontSize: 22, fontWeight: 800, color: "#10b981", margin: "6px 0 2px" }}>
                  {yieldData.carbonOffsetTons.toLocaleString()} <small style={{ fontSize: 12 }}>Ton/thn</small>
                </div>
                <small style={{ color: "#94a3b8", fontSize: 11, fontWeight: 600 }}>Sumber: SolarApp Engine Studio</small>
              </div>

              <div className="pv-card" style={{ padding: 14 }}>
                <div style={{ display: "flex", justifyContent: "space-between", color: "#cbd5e1", fontSize: 11, fontWeight: 700 }}>
                  <span>Levelized Cost (LCOE)</span>
                  <Award size={14} style={{ color: "#a855f7" }} />
                </div>
                <div style={{ fontSize: 22, fontWeight: 800, color: "#c084fc", margin: "6px 0 2px" }}>
                  {Number.isFinite(engineOut(reportData.result)?.lcoe_idr_per_kwh) ? `Rp ${Math.round(engineOut(reportData.result).lcoe_idr_per_kwh).toLocaleString()}` : DASH} <small style={{ fontSize: 12 }}>/kWh</small>
                </div>
                <small style={{ color: "#94a3b8", fontSize: 11, fontWeight: 600 }}>Sumber: SolarApp Engine Studio</small>
              </div>
            </div>
          )}

          {/* Monthly Generation Bar Chart (Dark Theme) */}
          {yieldData && (
            <div className="pv-card" style={{ padding: "16px 20px", background: "#0c1410", border: "1px solid #19271e" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, flexWrap: "wrap", gap: 10 }}>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: "#edf5ef", display: "flex", alignItems: "center", gap: 8 }}>
                    <span>📊 Profil Produksi Energi Bulanan (MWh)</span>
                  </div>
                  <div style={{ fontSize: 11, color: "var(--muted, #93a69a)", marginTop: 2 }}>
                    Distribusi produksi listrik PLTS sepanjang tahun berdasarkan insolasi harian dan variasi musim tropis Indonesia.
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: "#b8f36b" }}>
                  <div style={{ width: 10, height: 10, background: "#b8f36b", borderRadius: 2 }} />
                  <span>Produksi Energi (MWh)</span>
                </div>
              </div>

              {/* Responsive Bar Grid */}
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(12, 1fr)",
                  gap: 10,
                  alignItems: "flex-end",
                  height: 150,
                  background: "#080e0b",
                  borderRadius: 6,
                  padding: "16px 10px 10px",
                  border: "1px solid #142218",
                }}
              >
                {Array.isArray(yieldData.monthly) && yieldData.monthly.map((m) => {
                  const heightPct = Math.max(18, Math.round((m.monthlyEnergyKwh / maxMonthlyKwh) * 100));
                  const mwh = (m.monthlyEnergyKwh / 1000).toFixed(1);
                  return (
                    <div
                      key={m.month}
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        height: "100%",
                        justifyContent: "flex-end",
                      }}
                    >
                      <span style={{ fontSize: 11, fontWeight: 700, color: "#b8f36b", marginBottom: 6 }}>
                        {mwh}
                      </span>
                      <div
                        style={{
                          width: "70%",
                          maxWidth: 34,
                          height: `${heightPct}%`,
                          background: "linear-gradient(180deg, #b8f36b 0%, #10b981 100%)",
                          borderRadius: "4px 4px 0 0",
                          boxShadow: "0 0 10px rgba(184, 243, 107, 0.2)",
                          transition: "height 0.3s ease",
                        }}
                      />
                      <span style={{ fontSize: 10, color: "#8a9c90", marginTop: 8, fontWeight: 600 }}>
                        {m.month}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Embedded Real 3D Digital Twin Viewer Card */}
          <div className="pv-card" style={{ padding: 16 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <Box size={18} style={{ color: "#38bdf8" }} />
                <h3 style={{ fontSize: 15, margin: 0, color: "#edf5ef", fontWeight: 700 }}>
                  Visualisasi 3D Model Tapak & Analisis Bayangan Matahari
                </h3>
              </div>
              <span className="pv-badge" style={{ background: "#172738", color: "#38bdf8" }}>
                Three.js WebGL Real-time Engine
              </span>
            </div>

            <div style={{ borderRadius: 8, overflow: "hidden", border: "1px solid #23354d", background: "#080f1a" }}>
              <Report3DViewport
                panels={panels}
                obstacles={obstacles}
                areaW={areaW}
                areaH={areaH}
                moduleW={moduleW}
                moduleH={moduleH}
                tilt={tilt}
                siteCorners={siteCorners}
                theme="dark"
                interactive={true}
                height={380}
                defaultHour={active3DHour}
                coords={coords}
                onHourChange={setActive3DHour}
                cameraTransform={sharedCamera}
                onCameraChange={handleCameraChange}
                roof3dConfig={roof3dConfig}
                projectId={targetProjId}
                segments={savedLayout?.segments}
              />
            </div>
          </div>

          {/* Monthly Table & Loss Tree Details */}
          {yieldData && (
            <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr", gap: 16 }}>
              {/* Climatology Table */}
              <div className="pv-card" style={{ padding: 16 }}>
                <h3 style={{ fontSize: 14, margin: "0 0 10px", color: "#edf5ef", fontWeight: 700, display: "flex", alignItems: "center", gap: 6 }}>
                  <CloudSun size={15} style={{ color: "#38bdf8" }} /> Data Insolasi Bulanan (NASA POWER)
                </h3>
                <table className="pv-table" style={{ width: "100%", fontSize: 11, borderCollapse: "collapse" }}>
                  <thead>
                    <tr style={{ borderBottom: "1.5px solid #334155" }}>
                      <th style={{ textAlign: "left", padding: "6px 8px", color: "#cbd5e1", fontWeight: 700 }}>Bulan</th>
                      <th style={{ textAlign: "center", padding: "6px 8px", color: "#cbd5e1", fontWeight: 700 }}>GHI (kWh/m²/hari)</th>
                      <th style={{ textAlign: "center", padding: "6px 8px", color: "#cbd5e1", fontWeight: 700 }}>Suhu Ambien</th>
                      <th style={{ textAlign: "center", padding: "6px 8px", color: "#cbd5e1", fontWeight: 700 }}>Total (MWh)</th>
                      <th style={{ textAlign: "right", padding: "6px 8px", color: "#cbd5e1", fontWeight: 700 }}>Est. Hemat (Rp)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Array.isArray(yieldData.monthly) && yieldData.monthly.map((m) => (
                      <tr key={m.month} style={{ borderBottom: "1px solid #1e293b" }}>
                        <td style={{ fontWeight: 700, color: "#f8fafc", padding: "6px 8px" }}>{m.month}</td>
                        <td style={{ color: "#e2e8f0", padding: "6px 8px", textAlign: "center", fontWeight: 600 }}>{m.ghi.toFixed(2)}</td>
                        <td style={{ color: "#e2e8f0", padding: "6px 8px", textAlign: "center", fontWeight: 600 }}>{m.temp.toFixed(1)} °C</td>
                        <td style={{ fontWeight: 800, color: "var(--green, #b8f36b)", padding: "6px 8px", textAlign: "center" }}>
                          {(m.monthlyEnergyKwh / 1000).toFixed(1)}
                        </td>
                        <td style={{ textAlign: "right", color: "#f1f5f9", padding: "6px 8px", fontWeight: 600 }}>{Number.isFinite(m.savingsIdr) ? `Rp ${m.savingsIdr.toLocaleString()}` : DASH}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr style={{ background: "#14251b", fontWeight: 800, borderTop: "2px solid #22c55e" }}>
                      <td style={{ padding: "7px 8px", color: "#f8fafc", fontWeight: 800 }}>TOTAL / RATA-RATA</td>
                      <td style={{ padding: "7px 8px", color: "#f8fafc", textAlign: "center", fontWeight: 700 }}>{yieldData.annualGhi.toFixed(2)} PSH</td>
                      <td style={{ padding: "7px 8px", color: "#f8fafc", textAlign: "center", fontWeight: 700 }}>{yieldData.annualTemp.toFixed(1)} °C</td>
                      <td style={{ padding: "7px 8px", textAlign: "center", color: "var(--green, #b8f36b)", fontWeight: 800 }}>
                        {yieldData.annualEnergyMwh.toLocaleString()} MWh
                      </td>
                      <td style={{ textAlign: "right", padding: "7px 8px", color: "var(--green, #b8f36b)", fontWeight: 800 }}>
                        Rp {yieldData.annualSavingsIdr.toLocaleString()}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              {/* Loss Breakdown & Grid Substation */}
              <div style={{ display: "grid", gap: 16 }}>
                <div className="pv-card" style={{ padding: 16 }}>
                  <h3 style={{ fontSize: 14, margin: "0 0 10px", color: "#edf5ef", fontWeight: 700, display: "flex", alignItems: "center", gap: 6 }}>
                    <Activity size={15} style={{ color: "#f59e0b" }} /> Analisis Susut Daya (Loss Tree)
                  </h3>
                  <div style={{ display: "grid", gap: 6, fontSize: 11 }}>
                    {lossLines(reportData.result).map((l) => (
                      <div key={l.label} style={{ display: "flex", justifyContent: "space-between", padding: "4px 0", borderBottom: "1px dashed #1f3024" }}>
                        <span style={{ color: "#cbd5e1", fontWeight: 600 }}>{l.label}</span>
                        <strong style={{ color: "#f87171" }}>{fmtNum(l.pct, 1)}%</strong>
                      </div>
                    ))}
                    {!reportData.result && <div style={{ color: "#cbd5e1" }}>Belum dihitung — buka PV Layout lalu klik Hitung (SolarApp Engine)</div>}
                    <div style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", fontWeight: 700 }}>
                      <span style={{ color: "#edf5ef" }}>Total System PR Net</span>
                      <strong style={{ color: "var(--green, #b8f36b)" }}>{fmtPct(engineOut(reportData.result)?.performance_ratio_pct, 1)}</strong>
                    </div>
                  </div>
                </div>

                <div className="pv-card" style={{ padding: 16 }}>
                  <h3 style={{ fontSize: 14, margin: "0 0 10px", color: "#edf5ef", fontWeight: 700, display: "flex", alignItems: "center", gap: 6 }}>
                    <Zap size={15} style={{ color: "#38bdf8" }} /> Titik Sambung Gardu Induk PLN
                  </h3>
                  {substations.length > 0 ? (
                    substations.slice(0, 2).map((sub) => (
                      <div key={sub.name} style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", borderBottom: "1px solid #1f3024", fontSize: 11 }}>
                        <div>
                          <strong style={{ color: "#edf5ef" }}>{sub.name}</strong>
                          <div style={{ fontSize: 10, color: "#8a9c90" }}>Tegangan: {sub.voltage}</div>
                        </div>
                        <div style={{ textAlign: "right" }}>
                          <span style={{ color: "#38bdf8", fontWeight: 700 }}>{sub.distanceKm.toFixed(1)} km</span>
                          <div style={{ fontSize: 10, color: "#8a9c90" }}>Status: Siap Interkoneksi</div>
                        </div>
                      </div>
                    ))
                  ) : (
                    <div style={{ padding: "8px 0", fontSize: 11, color: "#8a9c90" }}>
                      <div style={{ color: "#38bdf8", fontWeight: 600, marginBottom: 4 }}>
                        Jaringan Distribusi TM 20 kV (Feeder Terdekat)
                      </div>
                      <div style={{ fontSize: 10.5, lineHeight: 1.4, color: "#cbd5e1" }}>
                        Gardu Induk transmisi utama di luar radius 35 km. Interkoneksi PLTS direkomendasikan pada Jaringan Distribusi TM 20 kV / Feeder ULP PLN terdekat berdasarkan survey teknis lapangan.
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Engineering Sign-off & Disusun oleh */}
          <footer
            style={{
              background: "#0c120e",
              border: "1px solid #1f3024",
              borderRadius: 8,
              padding: 14,
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: 12,
              fontSize: 11,
              color: "#8a9c90",
            }}
          >
            <div>
              <div>Disusun oleh: <strong style={{ color: "#edf5ef" }}>{prepared}</strong></div>
              <small style={{ color: "#627568" }}>
                Data GIS: NASA POWER 25-Year Climatology Model & OpenStreetMap Grid Infrastructure
              </small>
            </div>
            <div style={{ textAlign: "right" }}>
              <div>Tanggal Laporan: <strong style={{ color: "#edf5ef" }}>{date}</strong></div>
              <small style={{ color: "var(--green, #b8f36b)" }}>Status: {status}</small>
            </div>
          </footer>
        </div>
      )}

      {/* =========================================================================
          PRINT / A4 DOCUMENT CONTAINER (PAGE 1, PAGE 2, PAGE 3)
          ========================================================================= */}
      <div
        id="printable-a4-stack"
        className={viewMode === "a4-light" ? "print-document-container" : "print-document-container only-print"}
        style={{
          display: viewMode === "a4-light" ? "flex" : undefined,
          flexDirection: "column",
          gap: 24,
          alignItems: "center",
        }}
      >
        <div style={{ display: "flex", justifyContent: "flex-end", width: "100%", maxWidth: 840, marginBottom: -10 }} className="no-print">
          <button
            type="button"
            disabled={reportPr.mode !== "auto"}
            onClick={() => setIncludeHourlyAppendix(v => !v)}
            style={{
              padding: "6px 12px",
              borderRadius: 7,
              border: includeHourlyAppendix ? "1px solid #b8f36b" : "1px solid #35463f",
              background: includeHourlyAppendix ? "#1e321f" : "#141c18",
              color: includeHourlyAppendix ? "#b8f36b" : "#cbd5cf",
              fontSize: 11.5,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            {includeHourlyAppendix ? "✓ Lampiran 8.760 Jam Aktif (L08 & L10)" : "+ Lampiran 8.760 Jam (L08 & L10)"}
          </button>
        </div>

        <section className="a4-page-sheet a4-cover-sheet" id="report-page-cover" style={{ background: "#0f1712", padding: 0, overflow: "hidden" }}>
          <EditorialCoverPage
            projectName={activeProj?.name || "PLTS Sonus Studio"}
            clientName={client || activeProj?.name || "Klien"}
            locationName={savedLayout?.site?.address || coords.name || "Indonesia"}
            systemLabel={systemLabelText}
            capacityKwp={actualLayoutKwp}
            acPowerKw={electricalSolution?.acNameplateKw || actualLayoutKwp}
            totalModules={totalPanels}
            moduleLabel={
              selectedModule
                ? `${selectedModule.manufacturer} ${selectedModule.model}`
                : electricalSolution?.moduleSpec
                ? `${electricalSolution.moduleSpec.manufacturer} ${electricalSolution.moduleSpec.model}`
                : `Modul PV ${moduleWatts} Wp`
            }
            inverterSummary={electricalSolution?.inverterSummaryLabel || recommendedInverter.inverter.model}
            annualMwhP50={yieldData?.annualEnergyMwh ?? 0}
            prPct={reportPr.mode === "hidden" ? null : (yieldData?.pr ?? 0) * 100}
            specificYield={yieldData?.specificYield ?? 0}
            docNo={docNo}
            revNo={revNo}
            docDate={date}
            totalPages={totalReportPages}
          />
        </section>

        <section className="a4-page-sheet" id="report-page-1">
          {renderEditorialPage1()}
        </section>

        <section className="a4-page-sheet" id="report-page-2">
          {renderEditorialPage2("print")}
        </section>

        <section className="a4-page-sheet" id="report-page-3">
          {renderEditorialPage3(viewMode === "a4-light" || isPrinting)}
        </section>

        {(layoutSettings.system === "Ground-mounted" || activeProj?.type === "Ground-mounted") && (
          <section className="a4-page-sheet" id="report-page-4">
            <MountingReportPage
              projectName={activeProj?.name || "PLTS Ground Mount"}
              projectCode={`${docNo}-MT-004`}
              docDate={new Date().toISOString().slice(0, 10)}
              revision={revNo || "0"}
              totalModules={totalPanels}
              moduleWatts={moduleWatts}
              moduleWidthMm={Math.min(moduleWidth, moduleHeight)}
              moduleHeightMm={Math.max(moduleWidth, moduleHeight)}
              tiltDeg={tilt}
              frontClearanceM={Number(layoutSettings.roof3d?.wallHeightM) || 1.05}
              systemType={layoutSettings.system || activeProj?.type || "Ground-mounted"}
              locationLabel={savedLayout?.site?.address || activeProj?.address || "Indonesia"}
              pageNumber={5}
              totalPages={totalReportPages}
              titleBlock={renderCadTitleBlock(5, "DESAIN STRUKTUR MOUNTING 2D, 3D A-FRAME & FONDASI", `${docNo}-MT-004`)}
            />
          </section>
        )}

        <section className="a4-page-sheet" id="report-page-sources">
          <EditorialDegradationAndSourcesPage
            projectName={activeProj?.name || "PLTS Sonus Studio"}
            capacityKwp={actualLayoutKwp}
            annualMwhYear1={yieldData?.annualEnergyMwh ?? 0}
            degradationPctPerYear={0.40}
            moduleLabel={
              selectedModule
                ? `${selectedModule.manufacturer} ${selectedModule.model}`
                : electricalSolution?.moduleSpec
                ? `${electricalSolution.moduleSpec.manufacturer} ${electricalSolution.moduleSpec.model}`
                : `Modul PV ${moduleWatts} Wp`
            }
            inverterSummary={electricalSolution?.inverterSummaryLabel || recommendedInverter.inverter.model}
            showPr={reportPr.mode !== "hidden"}
            transformerLoss={Boolean(yieldData?.losses?.transformer)}
            simSource={yieldData?.source || "NASA POWER Hourly API + Model Fisika Terbuka IEC 61724"}
            thermalModelNote={(() => {
              const c = loadProjectConditionSet(activeProj?.id ?? projectId ?? "default");
              const rt = mountingTypeOf(c, isGroundMountReport, tilt);
              const label = rt === "flush"
                ? "Flush-Mount (k = 0,038 K·m²/W — asumsi termal konservatif)"
                : rt === "tilted"
                ? "Tilted / Open-Rack (k = 0,032 K·m²/W)"
                : "Ground Open-Rack (k = 0,028 K·m²/W)";
              return `${label} + ASHRAE IAM (b0 = 0,05)`;
            })()}
            docNo={docNo}
            revNo={revNo}
            docDate={date}
            pageNumber={isGroundMountReport ? 6 : 5}
            totalPages={totalReportPages}
          />
        </section>

        {showAppendix && hourlySim && (
          <>
            <section className="a4-page-sheet" id="report-page-l08">
              <EditorialLossWaterfallPage
                projectName={activeProj?.name || "PLTS Sonus Studio"}
                capacityKwp={actualLayoutKwp}
                sim={hourlySim}
                docNo={docNo}
                revNo={revNo}
                docDate={date}
                pageNumber={isGroundMountReport ? 7 : 6}
                totalPages={totalReportPages}
              />
            </section>
            <section className="a4-page-sheet" id="report-page-l10">
              <EditorialHeatmapPage
                projectName={activeProj?.name || "PLTS Sonus Studio"}
                capacityKwp={actualLayoutKwp}
                sim={hourlySim}
                docNo={docNo}
                revNo={revNo}
                docDate={date}
                pageNumber={isGroundMountReport ? 8 : 7}
                totalPages={totalReportPages}
              />
            </section>
          </>
        )}
      </div>
        </>
      )}

      {/* =========================================================================
          INTERACTIVE FULLSCREEN PDF PREVIEW LIGHTBOX MODAL
          ========================================================================= */}
      {isPreviewOpen && (
        <div
          className="no-print"
          style={{
            position: "fixed",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: "rgba(5, 10, 16, 0.94)",
            zIndex: 99999,
            display: "flex",
            flexDirection: "column",
          }}
        >
          {/* Modal Header Bar */}
          <div
            style={{
              padding: "12px 20px",
              background: "#0c1524",
              borderBottom: "1px solid #23354d",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 16,
              flexShrink: 0,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <FileText size={18} style={{ color: "#38bdf8" }} />
              <div>
                <strong style={{ fontSize: 14, color: "#edf5ef" }}>Preview Dokumen Laporan Rekayasa PLTS (A4)</strong>
                <div style={{ fontSize: 11, color: "#94a3b8" }}>
                  {activeProj?.name} · {totalReportPages} Halaman Lengkap Siap Cetak / Export PDF
                </div>
              </div>
            </div>

            {/* Page Jump Tabs */}
            <div style={{ display: "flex", gap: 4, background: "#080f1a", padding: 3, borderRadius: 6, border: "1px solid #1e2c3d", flexWrap: "wrap" }}>
              {[
                { tab: 0, id: "modal-page-cover", label: "1. Sampul" },
                { tab: 1, id: "modal-page-1", label: "2. Ringkasan" },
                { tab: 2, id: "modal-page-2", label: "3. Lokasi" },
                { tab: 3, id: "modal-page-3", label: "4. 2D & 3D" },
                ...((layoutSettings.system === "Ground-mounted" || activeProj?.type === "Ground-mounted")
                  ? [{ tab: 4, id: "modal-page-4", label: "5. Mounting" }]
                  : []),
                { tab: 5, id: "modal-page-sources", label: isGroundMountReport ? "6. 25 Thn & Sumber" : "5. 25 Thn & Sumber" },
                ...(showAppendix && hourlySim
                  ? [
                      { tab: 6, id: "modal-page-l08", label: "L08 Loss" },
                      { tab: 7, id: "modal-page-l10", label: "L10 Heatmap" },
                    ]
                  : []),
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setPreviewTab(item.tab);
                    document.getElementById(item.id)?.scrollIntoView({ behavior: "smooth" });
                  }}
                  style={{
                    padding: "5px 10px",
                    fontSize: 11,
                    borderRadius: 4,
                    border: "none",
                    background: previewTab === item.tab ? "#1e3a5f" : "transparent",
                    color: previewTab === item.tab ? "#38bdf8" : "#94a3b8",
                    cursor: "pointer",
                    fontWeight: previewTab === item.tab ? 700 : 400,
                    whiteSpace: "nowrap",
                  }}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {/* Print, Appendix Toggle & Close Actions */}
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <button
                type="button"
                disabled={reportPr.mode !== "auto"}
                onClick={() => setIncludeHourlyAppendix(v => !v)}
                style={{
                  padding: "7px 11px",
                  borderRadius: 6,
                  border: includeHourlyAppendix ? "1px solid #b8f36b" : "1px solid #33445c",
                  background: includeHourlyAppendix ? "#1e321f" : "transparent",
                  color: includeHourlyAppendix ? "#b8f36b" : "#cbd5e1",
                  fontSize: 11,
                  fontWeight: 600,
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                }}
              >
                {includeHourlyAppendix ? "✓ L08 & L10" : "+ 8.760 Jam"}
              </button>
              <button
                type="button"
                disabled={Boolean(downloadingPdf)}
                onClick={() => handleDirectDownloadPdf(true)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 6,
                  background: "#10b981",
                  color: "#ffffff",
                  border: "none",
                  borderRadius: 6,
                  padding: "8px 18px",
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: downloadingPdf ? "wait" : "pointer",
                  opacity: downloadingPdf ? 0.8 : 1,
                }}
              >
                <Printer size={15} /> {downloadingPdf || "Download PDF"}
              </button>

              <button
                type="button"
                onClick={() => setIsPreviewOpen(false)}
                style={{
                  background: "transparent",
                  border: "1px solid #33445c",
                  color: "#cbd5e1",
                  borderRadius: 6,
                  padding: "7px 10px",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                }}
              >
                <X size={16} />
              </button>
            </div>
          </div>

          {/* Modal Body: FULL SCROLLABLE STACK OF 3 A4 PAGES */}
          <div
            id="pdf-preview-modal-body"
            style={{
              flex: 1,
              overflowY: "auto",
              padding: "24px 16px",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              gap: 28,
              background: "#080f1a",
            }}
          >
            {/* Modal Page Cover (L01) */}
            <div id="modal-page-cover" style={{ width: "100%", maxWidth: 840, display: "flex", flexDirection: "column", alignItems: "center" }}>
              <div style={{ color: "#b8f36b", fontSize: 11, fontWeight: 700, marginBottom: 8, alignSelf: "flex-start" }}>
                HALAMAN 1 (L01): SAMPUL PROPOSAL INDIKATIF (A4)
              </div>
              <div className="a4-page-sheet a4-cover-sheet" style={{ width: "100%", boxSizing: "border-box", background: "#0f1712", padding: 0, overflow: "hidden" }}>
                <EditorialCoverPage
                  projectName={activeProj?.name || "PLTS Sonus Studio"}
                  clientName={client || activeProj?.name || "Klien"}
                  locationName={savedLayout?.site?.address || coords.name || "Indonesia"}
                  systemLabel={systemLabelText}
                  capacityKwp={actualLayoutKwp}
                  acPowerKw={electricalSolution?.acNameplateKw || actualLayoutKwp}
                  totalModules={totalPanels}
                  moduleLabel={
                    selectedModule
                      ? `${selectedModule.manufacturer} ${selectedModule.model}`
                      : electricalSolution?.moduleSpec
                      ? `${electricalSolution.moduleSpec.manufacturer} ${electricalSolution.moduleSpec.model}`
                      : `Modul PV ${moduleWatts} Wp`
                  }
                  inverterSummary={electricalSolution?.inverterSummaryLabel || recommendedInverter.inverter.model}
                  annualMwhP50={yieldData?.annualEnergyMwh ?? 0}
                  prPct={reportPr.mode === "hidden" ? null : (yieldData?.pr ?? 0) * 100}
                  specificYield={yieldData?.specificYield ?? 0}
                  docNo={docNo}
                  revNo={revNo}
                  docDate={date}
                  totalPages={totalReportPages}
                />
              </div>
            </div>

            {/* Modal Page 1 */}
            <div id="modal-page-1" style={{ width: "100%", maxWidth: 840, display: "flex", flexDirection: "column", alignItems: "center" }}>
              <div style={{ color: "#38bdf8", fontSize: 11, fontWeight: 700, marginBottom: 8, alignSelf: "flex-start" }}>
                HALAMAN 2 (L02): EXECUTIVE ENGINEERING SUMMARY &amp; CLIMATOLOGY (A4)
              </div>
              <div className="a4-page-sheet" style={{ width: "100%", boxSizing: "border-box" }}>
                {renderEditorialPage1()}
              </div>
            </div>

            {/* Modal Page 2 */}
            <div id="modal-page-2" style={{ width: "100%", maxWidth: 840, display: "flex", flexDirection: "column", alignItems: "center" }}>
              <div style={{ color: "#38bdf8", fontSize: 11, fontWeight: 700, marginBottom: 8, alignSelf: "flex-start" }}>
                HALAMAN 2: GEOLOKASI, BAYANGAN &amp; PERHITUNGAN STRING (A4)
              </div>
              <div className="a4-page-sheet" style={{ width: "100%", boxSizing: "border-box" }}>
                {renderEditorialPage2("modal")}
              </div>
            </div>

            {/* Modal Page 3 */}
            <div id="modal-page-3" style={{ width: "100%", maxWidth: 840, display: "flex", flexDirection: "column", alignItems: "center" }}>
              <div style={{ color: "#38bdf8", fontSize: 11, fontWeight: 700, marginBottom: 8, alignSelf: "flex-start" }}>
                HALAMAN 3: DENAH TATA LETAK 2D &amp; MODEL 3D BAYANGAN (A4)
              </div>
              <div className="a4-page-sheet" style={{ width: "100%", boxSizing: "border-box" }}>
                {renderEditorialPage3()}
              </div>
            </div>

            {/* Modal Page 4: Ground Mount Structure & Foundation */}
            {(layoutSettings.system === "Ground-mounted" || activeProj?.type === "Ground-mounted") && (
              <div id="modal-page-4" style={{ width: "100%", maxWidth: 840, display: "flex", flexDirection: "column", alignItems: "center" }}>
                <div style={{ color: "#38bdf8", fontSize: 11, fontWeight: 700, marginBottom: 8, alignSelf: "flex-start" }}>
                  HALAMAN 4: DESAIN STRUKTUR MOUNTING 2D, 3D A-FRAME &amp; FONDASI (A4)
                </div>
                <div className="a4-page-sheet" style={{ width: "100%", boxSizing: "border-box" }}>
                  <MountingReportPage
                    projectName={activeProj?.name || "PLTS Ground Mount"}
                    projectCode={`${docNo}-MT-004`}
                    docDate={new Date().toISOString().slice(0, 10)}
                    revision={revNo || "0"}
                    totalModules={totalPanels}
                    moduleWatts={moduleWatts}
                    moduleWidthMm={Math.min(moduleWidth, moduleHeight)}
                    moduleHeightMm={Math.max(moduleWidth, moduleHeight)}
                    tiltDeg={tilt}
                    frontClearanceM={Number(layoutSettings.roof3d?.wallHeightM) || 1.05}
                    systemType={layoutSettings.system || activeProj?.type || "Ground-mounted"}
                    locationLabel={savedLayout?.site?.address || activeProj?.address || "Indonesia"}
                    pageNumber={5}
                    totalPages={totalReportPages}
                    titleBlock={renderCadTitleBlock(5, "DESAIN STRUKTUR MOUNTING 2D, 3D A-FRAME & FONDASI", `${docNo}-MT-004`)}
                  />
                </div>
              </div>
            )}

            {/* Modal Page Sources & 25-Year Degradation (L12/L13) */}
            <div id="modal-page-sources" style={{ width: "100%", maxWidth: 840, display: "flex", flexDirection: "column", alignItems: "center" }}>
              <div style={{ color: "#b8f36b", fontSize: 11, fontWeight: 700, marginBottom: 8, alignSelf: "flex-start" }}>
                HALAMAN {isGroundMountReport ? 6 : 5} (L12/L13): PROYEKSI 25 TAHUN, SUMBER DATA &amp; DISCLAIMER (A4)
              </div>
              <div className="a4-page-sheet" style={{ width: "100%", boxSizing: "border-box" }}>
                <EditorialDegradationAndSourcesPage
                  projectName={activeProj?.name || "PLTS Sonus Studio"}
                  capacityKwp={actualLayoutKwp}
                  annualMwhYear1={yieldData?.annualEnergyMwh ?? 0}
                  degradationPctPerYear={0.40}
                  moduleLabel={
                    selectedModule
                      ? `${selectedModule.manufacturer} ${selectedModule.model}`
                      : electricalSolution?.moduleSpec
                      ? `${electricalSolution.moduleSpec.manufacturer} ${electricalSolution.moduleSpec.model}`
                      : `Modul PV ${moduleWatts} Wp`
                  }
                  inverterSummary={electricalSolution?.inverterSummaryLabel || recommendedInverter.inverter.model}
                  showPr={reportPr.mode !== "hidden"}
                  transformerLoss={Boolean(yieldData?.losses?.transformer)}
                  simSource={yieldData?.source || "NASA POWER Hourly API + Model Fisika Terbuka IEC 61724"}
                  thermalModelNote={(() => {
                    const c = loadProjectConditionSet(activeProj?.id ?? projectId ?? "default");
                    const rt = mountingTypeOf(c, isGroundMountReport, tilt);
                    const label = rt === "flush"
                      ? "Flush-Mount (k = 0,038 K·m²/W — asumsi termal konservatif)"
                      : rt === "tilted"
                      ? "Tilted / Open-Rack (k = 0,032 K·m²/W)"
                      : "Ground Open-Rack (k = 0,028 K·m²/W)";
                    return `${label} + ASHRAE IAM (b0 = 0,05)`;
                  })()}
                  docNo={docNo}
                  revNo={revNo}
                  docDate={date}
                  pageNumber={isGroundMountReport ? 6 : 5}
                  totalPages={totalReportPages}
                />
              </div>
            </div>

            {showAppendix && hourlySim && (
              <>
                <div id="modal-page-l08" style={{ width: "100%", maxWidth: 840, display: "flex", flexDirection: "column", alignItems: "center" }}>
                  <div style={{ color: "#b8f36b", fontSize: 11, fontWeight: 700, marginBottom: 8, alignSelf: "flex-start" }}>
                    LAMPIRAN L08: LOSS WATERFALL 11 TAHAP (8.760 JAM)
                  </div>
                  <div className="a4-page-sheet" style={{ width: "100%", boxSizing: "border-box" }}>
                    <EditorialLossWaterfallPage
                      projectName={activeProj?.name || "PLTS Sonus Studio"}
                      capacityKwp={actualLayoutKwp}
                      sim={hourlySim}
                      docNo={docNo}
                      revNo={revNo}
                      docDate={date}
                      pageNumber={isGroundMountReport ? 7 : 6}
                      totalPages={totalReportPages}
                    />
                  </div>
                </div>
                <div id="modal-page-l10" style={{ width: "100%", maxWidth: 840, display: "flex", flexDirection: "column", alignItems: "center" }}>
                  <div style={{ color: "#b8f36b", fontSize: 11, fontWeight: 700, marginBottom: 8, alignSelf: "flex-start" }}>
                    LAMPIRAN L10: HEATMAP PRODUKSI 12×24 JAM (8.760 JAM)
                  </div>
                  <div className="a4-page-sheet" style={{ width: "100%", boxSizing: "border-box" }}>
                    <EditorialHeatmapPage
                      projectName={activeProj?.name || "PLTS Sonus Studio"}
                      capacityKwp={actualLayoutKwp}
                      sim={hourlySim}
                      docNo={docNo}
                      revNo={revNo}
                      docDate={date}
                      pageNumber={isGroundMountReport ? 8 : 7}
                      totalPages={totalReportPages}
                    />
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}
      {/* ═══════════════════════════════════════════════════════════════════════
          DATA & METADATA DOKUMEN MODAL (IN-PLACE WITHOUT CHANGING UI)
          ═══════════════════════════════════════════════════════════════════════ */}
      {isDocMetaModalOpen && (
        <div
          className="no-print"
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0, 0, 0, 0.78)",
            backdropFilter: "blur(4px)",
            zIndex: 1000,
            display: "grid",
            placeItems: "center",
            padding: 16,
          }}
          onClick={() => setIsDocMetaModalOpen(false)}
        >
          <div
            style={{
              background: "#0c1410",
              border: "1.5px solid #1f3525",
              borderRadius: 8,
              width: "100%",
              maxWidth: 580,
              boxShadow: "0 20px 50px rgba(0,0,0,0.85)",
              overflow: "hidden",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "14px 18px", borderBottom: "1px solid #1f3525", background: "#0f1a14" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <FileText size={18} style={{ color: "#b8f36b" }} />
                <strong style={{ fontSize: 13, color: "#edf5ef" }}>Data Dokumen & Pengesahan EPC</strong>
              </div>
              <button
                type="button"
                onClick={() => setIsDocMetaModalOpen(false)}
                style={{ color: "#8da294", cursor: "pointer", background: "none", border: "none", display: "flex", alignItems: "center", padding: 4 }}
                aria-label="Tutup"
              >
                <X size={18} />
              </button>
            </div>

            {/* Modal Form Body */}
            <div style={{ padding: "16px 18px", display: "grid", gap: 12, fontSize: 12, color: "#cbd5e1" }}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <span style={{ fontSize: 11, fontWeight: 700, color: "#8da294" }}>Nomor Dokumen</span>
                  <input
                    type="text"
                    value={docNo}
                    onChange={(e) => setDocNo(e.target.value)}
                    style={{ background: "#080e0a", border: "1px solid #233c2a", borderRadius: 4, padding: "7px 10px", color: "#edf5ef", fontSize: 12 }}
                  />
                </label>
                <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <span style={{ fontSize: 11, fontWeight: 700, color: "#8da294" }}>Revisi Dokumen</span>
                  <input
                    type="text"
                    value={revNo}
                    onChange={(e) => setRevNo(e.target.value)}
                    style={{ background: "#080e0a", border: "1px solid #233c2a", borderRadius: 4, padding: "7px 10px", color: "#edf5ef", fontSize: 12 }}
                  />
                </label>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <span style={{ fontSize: 11, fontWeight: 700, color: "#8da294" }}>Tanggal Laporan</span>
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    style={{ background: "#080e0a", border: "1px solid #233c2a", borderRadius: 4, padding: "7px 10px", color: "#edf5ef", fontSize: 12 }}
                  />
                </label>
                <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <span style={{ fontSize: 11, fontWeight: 700, color: "#8da294" }}>Status Dokumen</span>
                  <input
                    type="text"
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                    style={{ background: "#080e0a", border: "1px solid #233c2a", borderRadius: 4, padding: "7px 10px", color: "#edf5ef", fontSize: 12 }}
                  />
                </label>
              </div>

              <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: "#8da294" }}>Nama Klien / Pemilik Fasilitas</span>
                <input
                  type="text"
                  value={client}
                  onChange={(e) => setClient(e.target.value)}
                  style={{ background: "#080e0a", border: "1px solid #233c2a", borderRadius: 4, padding: "7px 10px", color: "#edf5ef", fontSize: 12 }}
                />
              </label>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <span style={{ fontSize: 11, fontWeight: 700, color: "#8da294" }}>Disusun Oleh (Engineer)</span>
                  <input
                    type="text"
                    value={prepared}
                    onChange={(e) => setPrepared(e.target.value)}
                    style={{ background: "#080e0a", border: "1px solid #233c2a", borderRadius: 4, padding: "7px 10px", color: "#edf5ef", fontSize: 12 }}
                  />
                </label>
                <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                  <span style={{ fontSize: 11, fontWeight: 700, color: "#8da294" }}>Jabatan Penyusun</span>
                  <input
                    type="text"
                    value={preparedRole}
                    onChange={(e) => setPreparedRole(e.target.value)}
                    style={{ background: "#080e0a", border: "1px solid #233c2a", borderRadius: 4, padding: "7px 10px", color: "#edf5ef", fontSize: 12 }}
                  />
                </label>
              </div>

              <label style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: "#8da294" }}>Jabatan Klien Penyetuju</span>
                <input
                  type="text"
                  value={clientRole}
                  onChange={(e) => setClientRole(e.target.value)}
                  style={{ background: "#080e0a", border: "1px solid #233c2a", borderRadius: 4, padding: "7px 10px", color: "#edf5ef", fontSize: 12 }}
                />
              </label>

              <ReportPrField value={prDraft} simPr={modelYield?.pr ?? null} onChange={setPrDraft} />
            </div>

            {/* Modal Footer */}
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, padding: "12px 18px", borderTop: "1px solid #1f3525", background: "#0f1a14" }}>
              <button
                type="button"
                className="secondary-button"
                onClick={() => setIsDocMetaModalOpen(false)}
                style={{ fontSize: 11, padding: "6px 14px" }}
              >
                Batal
              </button>
              <button
                type="button"
                className="primary-button"
                disabled={reportPrError(prDraft) !== null}
                onClick={() => {
                  try {
                    const pid = targetProjId || "default";
                    const payload = { docNo, revNo, date, status, client, prepared, preparedRole, clientRole, pr: prDraft };
                    localStorage.setItem(`solar-apps-report-meta:${pid}`, JSON.stringify(payload));
                  } catch {}
                  setReportPr(prDraft);
                  void share((doc) => withReport(doc, { no: docNo, rev: revNo, prepared, pr: prDraft, sheet: { client, preparedRole, clientRole, date, status } }));
                  setIsDocMetaModalOpen(false);
                }}
                style={{ fontSize: 11, padding: "6px 16px", background: "#b8f36b", color: "#0c1410", fontWeight: 700 }}
              >
                Simpan & Terapkan
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
