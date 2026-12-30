import { InstancedMesh2 } from "@three.ez/instanced-mesh";
import { addRoofKit } from "./v2/roofKit3d";
import { planScale } from "./pv/slope";
import { roofPlanes } from "./pv/roofPlanes";
import { addContextBuildings, addWing, wingFor, wingOf, wingRise, wingTurn, type ContextBuilding, type Wing } from "./pv/wing";
import { satelliteUrlAtSpan } from "./GoogleMapsModal";
import { parseDxf } from "./v2/dxf";
import { dxfFrom } from "./v2/dxfText";
import { siteCoords } from "./v2/design";
import { useEffect, useMemo, useRef, useState } from "react";
import { useLayoutSession } from "./collab/session";
import View3DFrame, { type SunPos, type View } from "./v2/View3DFrame";
import RoofTypeAsk from "./v2/RoofTypeAsk";
import { NO_SLOPE } from "./v2/shading";
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import * as api from "./api";
import { renderOnDemand } from "./renderLoop";
import { paintModel, spotKey, type Model3D } from "./v2/roof/model3d";
import { useMap3D } from "./v2/roof/Map3D";
import { addMountingParts, addParapets } from "./v2/roof/building3d";
import { buildingOf, setHeight } from "./v2/roof/building";
import { SHADE_TIMES, jpegOf, storePictures } from "./v2/pictures";
import { createRendererSafe, releaseRenderer, WebGLUnavailable } from "./webglSafe";

type Panel = { id: number; x: number; y: number; w: number; h: number; rot?: number };
type Obstacle = { id: number; x: number; y: number; w: number; h: number; label?: string; heightM?: number; type?: "skylight" };
type Site = { coordinates?: { lat: number; lng: number }; address?: string; polygonCorners?: Array<{ x: number; y: number }> };
type DemGrid = { rows: number; cols: number; elevations: number[]; min: number; max: number; source: string; fetchedAt: string };
type SavedLayout = {
  projectId?: string | null;
  settings?: { system?: string; areaWidth?: number; areaHeight?: number; moduleWidth?: number; moduleHeight?: number; tilt?: number; orientation?: string; watts?: number; panelWatts?: number; roof3d?: any };
  panels?: Panel[];
  obstacles?: Obstacle[];
  site?: Site | null;
  dem?: DemGrid | null;
};
const STORAGE_KEY = "solar-apps-pv-layout-v1";

function solarPosition(date: Date, lat: number, lng: number) {
  const rad = Math.PI / 180;
  const day = Math.floor((Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - Date.UTC(date.getFullYear(), 0, 0)) / 86400000);
  const hour = date.getHours() + date.getMinutes() / 60 + date.getSeconds() / 3600;
  const gamma = (2 * Math.PI / 365) * (day - 1 + (hour - 12) / 24);
  const decl =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) +
    0.0148 * Math.sin(3 * gamma);
  const eqTime =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(gamma) -
      0.032077 * Math.sin(gamma) -
      0.014615 * Math.cos(2 * gamma) -
      0.040849 * Math.sin(2 * gamma));
  const offsetMinutes = -date.getTimezoneOffset();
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
  return { azimuth, elevation };
}



/** Fall of the ground surface when there is no measured terrain. */
const SURFACE_SLOPE_PCT = 5;

export default function PVLayout3D({
  lang = "en",
  userId = "anonymous",
  projectId = null,
  projectName = null,
  place = null,
  go
}: {
  go?: (m: "layout") => void;
  lang?: "en" | "id";
  userId?: string;
  projectId?: string | null;
  projectName?: string | null;
  /** Where the project is, for a layout that has no point of its own. */
  place?: { lat: number; lng: number } | null;
}) {
  const session = useLayoutSession(projectId);
  const scopedStorageKey = `${STORAGE_KEY}:project:${projectId ?? "unassigned"}`;
  const userScopedStorageKey = `${STORAGE_KEY}:${userId}:${projectId ?? "unassigned"}`;
  const roofConfigKey = `solar-apps-3d-roof:${projectId ?? "unassigned"}`;

  const hostRef = useRef<HTMLDivElement>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const buildingDimRef = useRef<{ w: number; h: number; y: number }>({ w: 65, h: 35, y: 5 });

  const [surfaceMode, setSurfaceMode] = useState<"auto" | "flat" | "terrain" | "roof-flat" | "roof-single" | "roof-gable" | "roof-multi-2" | "roof-multi-3" | "roof-multi-4" | "roof-hip" | "roof-segments">("auto");
  const [panelCount, setPanelCount] = useState(0);
  const [capacity, setCapacity] = useState(0);
  const [notice, setNotice] = useState(0);

  // Orientation & Sizing Controls
  // "NS" = Ridges run North-South along Z; bays divide along X (90° rotated)
  // "WE" = Ridges run West-East along X; bays divide along Z (standard 0°)
  const [ridgeAxis, setRidgeAxis] = useState<"NS" | "WE">("NS");
  const [roofFitMode, setRoofFitMode] = useState<"fit-panels" | "full-site" | "custom">("fit-panels");
  const [customRoofW, setCustomRoofW] = useState<number>(0);
  const [customRoofH, setCustomRoofH] = useState<number>(0);
  const [wallHeight, setWallHeight] = useState<number>(5.0);
  // 0: follows the slope of the segments.
  const [roofPitchDeg, setRoofPitchDeg] = useState<number>(0);
  /** Steepness the drawn segments give, used until somebody types one here. */
  const [segmentPitch, setSegmentPitch] = useState(10);
  const [activeBuildingDim, setActiveBuildingDim] = useState<{ w: number; h: number }>({ w: 65, h: 35 });

  // 3-Option CAD / 3D Creation Mode
  const [dxfImportMsg, setDxfImportMsg] = useState<string>("");

  // Persistence & Save State
  const [lastSavedTime, setLastSavedTime] = useState<string | null>(null);

  // Time & Sun simulation state
  const [simDate, setSimDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [simHour, setSimHour] = useState(12.0); // 12:00
  const [isPlaying, setIsPlaying] = useState(false);

  const [demLoading, setDemLoading] = useState(false);
  const [demStatus, setDemStatus] = useState("");
  const [sunInfo, setSunInfo] = useState({ azimuth: 0, elevation: 0 });
  const [glFailed, setGlFailed] = useState(false);
  const id = lang === "id";
  // The layout everyone shares. The copy in this browser is only the fallback for a project that is not on the server.
  const [shared, setShared] = useState<any>(null);
  const shootRef = useRef<((date: Date) => Promise<Blob>) | null>(null);
  const [keep, setKeep] = useState({ busy: false, note: "" });
  const drawSunRef = useRef<((date: Date) => void) | null>(null);
  const viewRef = useRef<{ key: string; position: THREE.Vector3; target: THREE.Vector3 } | null>(null);
  const [siteAt, setSiteAt] = useState<{ lat: number; lng: number } | null>(null);
  const [obstacleCount, setObstacleCount] = useState(0);

  // A roof map on the modules; the model says when it has been rebuilt, so the paint goes on the new one.
  const model = useRef<Model3D | null>(null), [built, setBuilt] = useState(0);
  const map3d = useMap3D(shared, projectId ? ({ id: projectId, name: projectName ?? "Proyek", ...place } as any) : null, go);
  useEffect(() => (model.current && map3d.paint ? paintModel(model.current, map3d.paint) : undefined), [built, map3d.paint]);

  const roofState = { surfaceMode, ridgeAxis, roofFitMode, customRoofW, customRoofH, wallHeight, roofPitchDeg };
  const roofKey = JSON.stringify(roofState);
  // What is already stored; only a difference from this is an edit worth saving.
  const storedKey = useRef<string | null>(null);

  useEffect(() => {
    if (!session) return;
    let live = true;
    const read = (doc: any) => { if (live && doc) setShared(doc); };
    void session.open().then(read);
    const onSaved = (e: Event) => { const d = (e as CustomEvent).detail; if (d?.projectId === projectId) read(d.layout); };
    window.addEventListener(api.LAYOUT_SAVED_EVENT, onSaved);
    return () => { live = false; window.removeEventListener(api.LAYOUT_SAVED_EVENT, onSaved); };
  }, [session, projectId]);

  // Roof settings: the shared ones first, this browser's copy when the server has none.
  const sharedRoof = shared ? JSON.stringify(shared.settings?.roof3d ?? null) : undefined;
  useEffect(() => {
    if (projectId && sharedRoof === undefined) return;
    let r3d: any = sharedRoof ? JSON.parse(sharedRoof) : null;
    try {
      const own = JSON.parse(localStorage.getItem(scopedStorageKey) || localStorage.getItem(userScopedStorageKey) || "null");
      r3d ??= own?.roof3dConfig ?? JSON.parse(localStorage.getItem(roofConfigKey) || "null") ?? own?.settings?.roof3d ?? null;
    } catch { /* unreadable local copy */ }
    const next = {
      surfaceMode: r3d?.surfaceMode || surfaceMode, ridgeAxis: r3d?.ridgeAxis || ridgeAxis, roofFitMode: r3d?.roofFitMode || roofFitMode,
      customRoofW: Number(r3d?.customRoofW) || customRoofW, customRoofH: Number(r3d?.customRoofH) || customRoofH,
      wallHeight: Number(r3d?.wallHeight) || wallHeight,
      roofPitchDeg: typeof r3d?.roofPitchDeg === "number" && Number.isFinite(r3d.roofPitchDeg) ? r3d.roofPitchDeg : roofPitchDeg,
    };
    storedKey.current = JSON.stringify(next);
    setSurfaceMode(next.surfaceMode); setRidgeAxis(next.ridgeAxis); setRoofFitMode(next.roofFitMode);
    setCustomRoofW(next.customRoofW); setCustomRoofH(next.customRoofH); setWallHeight(next.wallHeight); setRoofPitchDeg(next.roofPitchDeg);
    if (r3d?.savedAt) setLastSavedTime(r3d.savedAt);
  }, [projectId, sharedRoof]);

  // The eave height entered on the roof screen is the height of the walls here.
  const eaveM = buildingOf(shared as any).eaveM ?? 0;
  useEffect(() => { if (eaveM) setWallHeight(eaveM); }, [eaveM, sharedRoof]);

  // Save handler: writes to localStorage and syncs with cloud server
  const handleSaveConfig = async () => {
    const nowStr = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    const roof3d = {
      surfaceMode,
      ridgeAxis,
      roofFitMode,
      customRoofW,
      customRoofH,
      wallHeight,
      roofPitchDeg,
      savedAt: nowStr,
    };

    // 1. Direct local storage key for instantaneous cross-tab synchronization
    try {
      localStorage.setItem(roofConfigKey, JSON.stringify(roof3d));
    } catch {}

    // 2. Project layout settings in localStorage
    let currentLayout: any = {};
    try {
      currentLayout = JSON.parse(localStorage.getItem(scopedStorageKey) || localStorage.getItem(userScopedStorageKey) || "{}");
    } catch {}
    if (!currentLayout.settings) currentLayout.settings = {};
    currentLayout.settings.roof3d = roof3d;
    try {
      localStorage.setItem(scopedStorageKey, JSON.stringify(currentLayout));
      localStorage.setItem(userScopedStorageKey, JSON.stringify(currentLayout));
    } catch {}

    // 3. Remote Cloud Sync via API
    if (projectId) {
      try {
        // Only the roof setting: the copy above can be older than what others have drawn since.
        await session?.patch((doc) => ({ ...doc, settings: { ...doc.settings, roof3d } }));
      } catch (err) {
        console.warn("Failed to sync 3D config remotely:", err);
      }
    }

    setLastSavedTime(nowStr);
  };

  // Debounced auto-save so user never loses their 3D configuration
  useEffect(() => {
    if (storedKey.current === null || storedKey.current === roofKey) return;
    const timer = setTimeout(() => {
      storedKey.current = roofKey;
      handleSaveConfig();
    }, 1200);
    return () => clearTimeout(timer);
  }, [roofKey]);

  const handleZoomIn = () => {
    if (!cameraRef.current || !controlsRef.current) return;
    cameraRef.current.position.sub(controlsRef.current.target).multiplyScalar(0.82).add(controlsRef.current.target);
    controlsRef.current.update();
  };

  const handleZoomOut = () => {
    if (!cameraRef.current || !controlsRef.current) return;
    cameraRef.current.position.sub(controlsRef.current.target).multiplyScalar(1.22).add(controlsRef.current.target);
    controlsRef.current.update();
  };

  const handleResetCamera = () => {
    if (!cameraRef.current || !controlsRef.current) return;
    const { w, h, y } = buildingDimRef.current;
    const span = Math.max(w, h, 30);
    const dist = span * 1.05 + 10;
    cameraRef.current.position.set(dist * 0.72, dist * 0.78, dist * 0.88);
    controlsRef.current.target.set(0, y, 0);
    controlsRef.current.update();
  };


  const currentDateObj = useMemo(() => {
    const d = new Date(`${simDate}T00:00:00`);
    const hours = Math.floor(simHour);
    const mins = Math.round((simHour % 1) * 60);
    d.setHours(hours, mins, 0, 0);
    return d;
  }, [simDate, simHour]);

  // Animation loop when isPlaying is true
  useEffect(() => {
    if (!isPlaying) return;
    const interval = window.setInterval(() => {
      setSimHour(prev => {
        let next = prev + 0.15;
        if (next > 18.0) next = 6.0;
        return Number(next.toFixed(2));
      });
    }, 120);
    return () => window.clearInterval(interval);
  }, [isPlaying]);

  async function fetchDem() {
    let saved: SavedLayout = {};
    try {
      saved = JSON.parse(localStorage.getItem(scopedStorageKey) || localStorage.getItem(userScopedStorageKey) || "{}");
    } catch { /* ignore */ }
    const site = saved.site;
    const point = siteCoords({ site } as any, place as any);
    if (!point) {
      setDemStatus(id ? "Koordinat lokasi belum tersimpan. Terapkan lokasi dari Google Maps di PV Layout 2D terlebih dahulu." : "Project coordinates are missing. Apply a Google Maps location in PV Layout 2D first.");
      return;
    }
    setDemLoading(true);
    setDemStatus(id ? "Mengambil elevasi DEM…" : "Fetching DEM elevations…");
    try {
      const rows = 9, cols = 9;
      const latSpan = 0.0015, lngSpan = 0.0015 / Math.max(0.2, Math.cos((point.lat * Math.PI) / 180));
      const latitudes: number[] = [], longitudes: number[] = [];
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        latitudes.push(point.lat + (0.5 - r / (rows - 1)) * latSpan);
        longitudes.push(point.lng + (c / (cols - 1) - 0.5) * lngSpan);
      }
      const url = `https://api.open-meteo.com/v1/elevation?latitude=${latitudes.join(",")}&longitude=${longitudes.join(",")}`;
      const response = await fetch(url);
      if (!response.ok) throw new Error(`DEM service returned HTTP ${response.status}`);
      const payload = await response.json();
      const elevations = (payload.elevation as number[]).map(Number);
      if (elevations.length !== rows * cols || elevations.some(v => !Number.isFinite(v))) throw new Error("Invalid elevation grid returned by DEM service");
      const dem: DemGrid = { rows, cols, elevations, min: Math.min(...elevations), max: Math.max(...elevations), source: "Open-Meteo Elevation API", fetchedAt: new Date().toISOString() };
      localStorage.setItem(scopedStorageKey, JSON.stringify({ ...saved, projectId, dem }));
      setDemStatus(`${id ? "DEM berhasil dimuat" : "DEM loaded"}: ${dem.min.toFixed(1)}–${dem.max.toFixed(1)} m · ${rows}×${cols} grid`);
      setNotice(v => v + 1);
    } catch (error) {
      setDemStatus(`${id ? "Gagal mengambil DEM" : "DEM fetch failed"}: ${error instanceof Error ? error.message : "Unknown error"}`);
    } finally {
      setDemLoading(false);
    }
  }

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === scopedStorageKey || event.key === roofConfigKey || event.key === null) setNotice(v => v + 1);
    };
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("storage", onStorage);
    };
  }, [scopedStorageKey, roofConfigKey]);

  const dateRef = useRef(currentDateObj);
  dateRef.current = currentDateObj;
  // Rebuild for what the scene shows, not for the roof settings saved from here or a tilt typed elsewhere in the document.
  const sceneKey = useMemo(() => {
    if (!shared) return "";
    const { roof3d: _roof, mounting: _mounting, report: _report, ...settings } = shared.settings ?? {};
    return JSON.stringify([settings, shared.segments ?? shared.panels, shared.obstacles, shared.site, (shared as any).roofLines, (shared as any).roofKit]);
  }, [shared]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || glFailed) return;
    let saved: SavedLayout = {};
    try {
      saved = JSON.parse(localStorage.getItem(scopedStorageKey) || "{}");
    } catch {
      saved = {};
    }
    if (shared?.segments || shared?.panels) saved = { ...shared, dem: saved.dem };
    const settings: Record<string, any> = saved.settings ?? {};
    const savedAny = saved as any;

    const moduleW = Number(settings.moduleWidth) || Number(settings.panelWidth) || 2278;
    const moduleH = Number(settings.moduleHeight) || Number(settings.panelHeight) || 1134;

    // Load all panels, including segmented panels
    const panels: Panel[] = (Array.isArray(saved.panels) && saved.panels.length > 0)
      ? saved.panels
      : (Array.isArray(savedAny?.segments))
      ? savedAny.segments.filter((s: any) => s.visible !== false).flatMap((s: any) => s.panels || [])
      : [];

    const obstacles = Array.isArray(saved.obstacles) ? saved.obstacles : [];
    const areaW = Math.max(1000, Number(settings.areaWidth) || 12000) / 1000;
    const areaH = Math.max(1000, Number(settings.areaHeight) || 8000) / 1000;
    const system = settings.system === "Ground-mounted" ? "Ground-mounted" : "Rooftop";

    // Compute bounding box of all panels in millimeters
    let pMinX = Infinity, pMaxX = -Infinity, pMinY = Infinity, pMaxY = -Infinity;
    panels.forEach(p => {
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
    const panelSpanW = hasPanels ? (pMaxX - pMinX) / 1000 : areaW;
    const panelSpanH = hasPanels ? (pMaxY - pMinY) / 1000 : areaH;
    const panelCenterMmX = hasPanels ? (pMinX + pMaxX) / 2 : areaW * 500;
    const panelCenterMmY = hasPanels ? (pMinY + pMaxY) / 2 : areaH * 500;

    // Determine building dimensions based on roofFitMode
    let buildingW = areaW;
    let buildingH = areaH;
    if (roofFitMode === "fit-panels") {
      // 3m overhang on all sides (+6m total) for a realistic warehouse rooftop
      buildingW = Math.max(10, Math.round(panelSpanW + 6));
      buildingH = Math.max(10, Math.round(panelSpanH + 6));
    } else if (roofFitMode === "custom") {
      buildingW = customRoofW > 0 ? customRoofW : Math.max(10, Math.round(panelSpanW + 6));
      buildingH = customRoofH > 0 ? customRoofH : Math.max(10, Math.round(panelSpanH + 6));
    } else {
      // full-site: prefer exact Site GIS building crop box (excluding outer crop margin)
      const gisBoxW = Number(savedAny?.site?.boxes?.[0]?.widthM) || 0;
      const gisBoxH = Number(savedAny?.site?.boxes?.[0]?.heightM) || 0;
      const padM = Number(savedAny?.site?.cropPaddingM ?? 0);
      if (gisBoxW >= 5 && gisBoxH >= 5) {
        buildingW = Math.round(gisBoxW);
        buildingH = Math.round(gisBoxH);
      } else if (padM > 0 && areaW > padM * 2 + 5 && areaH > padM * 2 + 5) {
        buildingW = Math.round(areaW - padM * 2);
        buildingH = Math.round(areaH - padM * 2);
      } else {
        buildingW = areaW;
        buildingH = areaH;
      }
    }

    setActiveBuildingDim({ w: buildingW, h: buildingH });
    buildingDimRef.current = { w: buildingW, h: buildingH, y: wallHeight };

    const halfW = buildingW / 2;
    const halfH = buildingH / 2;
    const baseRoofY = wallHeight;

    let mode = surfaceMode;
    const visibleSegments: any[] = Array.isArray(savedAny?.segments)
      ? savedAny.segments.filter((s: any) => s && s.visible !== false && Array.isArray(s.polygon) && s.polygon.length >= 3)
      : [];
    // The slope most modules lie on; one roof here has one slope.
    const withModules = visibleSegments.filter((s) => s.panels?.length && Number(s.tilt) > 0), byTilt = new Map<number, number>();
    for (const s of withModules) byTilt.set(Number(s.tilt), (byTilt.get(Number(s.tilt)) ?? 0) + s.panels.length);
    const drawnPitch = [...byTilt].sort((a, b) => b[1] - a[1])[0]?.[0] || Number(visibleSegments[0]?.tilt) || Number(settings.tilt) || 10;
    setSegmentPitch(drawnPitch);
    const slopeOf = (deg: number) => Math.max(1, Math.min(60, deg)) * (Math.PI / 180), roofPitch = slopeOf(roofPitchDeg || drawnPitch);
    const scaleOf = new Map(visibleSegments.map((s) => [String(s.id), planScale(s)]));
    if (mode === "auto") {
      if (system === "Ground-mounted") {
        mode = "terrain";
      } else if (roofPlanes(saved as any, false).length) {
        mode = "roof-segments"; // The drawing says how every plane slopes: build exactly those.
      } else if (visibleSegments.length >= 6) {
        mode = "roof-multi-3"; // Automatic multi-bay warehouse detection
      } else if (visibleSegments.length >= 2) {
        mode = "roof-segments"; // Multi-wing / courtyard building matching exact 2D segments
      } else {
        mode = "roof-gable";
      }
    }

    const isMultiBay = mode === "roof-multi-2" || mode === "roof-multi-3" || mode === "roof-multi-4";
    const bayCount = mode === "roof-multi-2" ? 2 : mode === "roof-multi-4" ? 4 : mode === "roof-multi-3" ? 3 : 1;

    const site = saved.site;
    const point = siteCoords(saved as any, place as any);
    // Without a location the model is still lit, from the middle of Indonesia, and the sun chart asks for a location.
    const { lat, lng } = point ?? { lat: -2.5, lng: 118 };

    setSiteAt((at) => (at?.lat === point?.lat && at?.lng === point?.lng ? at : point));
    setObstacleCount(obstacles.length);

    const rawWatts = Number(visibleSegments[0]?.moduleWatts) || Number(settings.panelWatts) || Number(settings.watts) || 580;
    const watts = rawWatts > 1000 ? rawWatts / 10 : rawWatts; // Protect against 7440 Wp typo
    const tilt = Math.max(0, Math.min(60, Number(settings.tilt) || 10));
    setPanelCount(panels.length);
    setCapacity((panels.length * watts) / 1000);

    const span = Math.max(buildingW, buildingH);
    const viewDist = span * 1.05 + 15;
    // The model is drawn in the colours of the 2D canvas.
    const paint = { back: 0x101713, wall: 0x3f4943, roof: 0x59645d, gable: 0x3f4943, ground: 0x18211c, terrain: 0x3c4a41, grid: 0x26302a, panel: 0x2a4f8a, metal: 0.1, edge: 0x7c8d82, obstacle: 0x8a4a4a };
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(paint.back);
    scene.fog = new THREE.Fog(paint.back, viewDist * 1.8, viewDist * 5.5);

    const camera = new THREE.PerspectiveCamera(45, Math.max(1, host.clientWidth) / Math.max(1, host.clientHeight), Math.max(0.1, span / 2000), viewDist * 9);
    camera.position.set(span * 0.72, span * 0.78, span * 0.88);

    const renderer = createRendererSafe({ antialias: true, alpha: false });
    if (!renderer) {
      setGlFailed(true);
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(host.clientWidth, host.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    // Nothing in the scene moves by itself: redraw the shadows only when the sun or the scene changes.
    renderer.shadowMap.autoUpdate = false;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    host.appendChild(renderer.domElement);

    // Everything that depends on the time of day lives in one group, so moving the clock never rebuilds the building.
    const sunGroup = new THREE.Group();
    scene.add(sunGroup);
    // The drawing is turned to line up with the building, so north turns with it, as in the 2D view.
    const northDeg = Number((site as any)?.rotationDeg) || 0;
    let loop: ReturnType<typeof renderOnDemand> | null = null;
    const drawSun = (date: Date) => {
      sunGroup.traverse((o: any) => { o.shadow?.dispose?.(); o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose(); });
      sunGroup.clear();
      const sun = solarPosition(date, lat, lng);
      setSunInfo(sun);
      // Hemisphere ambient light
      const isDay = sun.elevation > 0;
      const hemiLight = new THREE.HemisphereLight(
        isDay ? 0xf4f6f2 : 0x1e293b,
        0x2a332d,
        isDay ? Math.max(0.85, Math.min(1.65, (sun.elevation / 90) * 1.8)) : 0.35
      );
      sunGroup.add(hemiLight);

      // Sun directional vector & light
      const sunRad = Math.max(0.01, (sun.elevation * Math.PI) / 180);
      const az = ((sun.azimuth + northDeg) * Math.PI) / 180;
      const sunDir = new THREE.Vector3(
        Math.sin(az) * Math.cos(sunRad),
        Math.sin(sunRad),
        -Math.cos(az) * Math.cos(sunRad)
      );

      const sunIntensity = isDay ? Math.max(0.4, Math.min(3.2, (sun.elevation / 90) * 3.4)) : 0.05;
      const sunColor = sun.elevation > 15 ? 0xfff6dd : sun.elevation > 0 ? 0xffaa55 : 0x334466;
      const sunLight = new THREE.DirectionalLight(sunColor, sunIntensity);
      const halfDiag = Math.hypot(buildingW, buildingH) / 2 + 8;
      const lightDist = halfDiag * 3.2;

      sunLight.position.copy(sunDir.clone().multiplyScalar(lightDist));
      sunLight.castShadow = isDay;
      const shadowRes = Math.min(4096, renderer.capabilities.maxTextureSize);
      sunLight.shadow.mapSize.set(shadowRes, shadowRes);
      Object.assign(sunLight.shadow.camera, {
        left: -halfDiag,
        right: halfDiag,
        top: halfDiag,
        bottom: -halfDiag,
        near: 0.5,
        far: lightDist + halfDiag * 2
      });
      sunLight.shadow.camera.updateProjectionMatrix();
      sunLight.shadow.bias = -0.0004;
      sunLight.shadow.normalBias = 0.02;
      sunGroup.add(sunLight, sunLight.target);

      // --- 1. VISIBLE 3D SUN ORB & GLOW AURA IN SKY ---
      if (sun.elevation > -8) {
        const sunRadius = Math.max(0.8, span * 0.016);
        const sunGeom = new THREE.SphereGeometry(sunRadius, 32, 32);
        const sunMat = new THREE.MeshBasicMaterial({
          color: 0xf2d59a, fog: false,
        });
        const sunMesh = new THREE.Mesh(sunGeom, sunMat);
        sunMesh.position.copy(sunDir.clone().multiplyScalar(lightDist * 0.95));
        sunGroup.add(sunMesh);

      }

      // --- 2. SOLAR PATH TRAJECTORY ARC (06:00 to 18:00) ---
      const arcPoints: THREE.Vector3[] = [];
      const arcDist = lightDist * 0.95;
      for (let h = 5.5; h <= 18.5; h += 0.25) {
        const d = new Date(date);
        d.setHours(Math.floor(h), Math.floor((h % 1) * 60), 0);
        const pos = solarPosition(d, lat, lng);
        if (pos.elevation >= -3) {
          const sRad = (pos.elevation * Math.PI) / 180;
          const sAz = ((pos.azimuth + northDeg) * Math.PI) / 180;
          arcPoints.push(new THREE.Vector3(
            Math.sin(sAz) * Math.cos(sRad) * arcDist,
            Math.sin(sRad) * arcDist,
            -Math.cos(sAz) * Math.cos(sRad) * arcDist
          ));
        }
      }
      if (arcPoints.length >= 2) {
        const arcGeom = new THREE.BufferGeometry().setFromPoints(arcPoints);
        const arcMat = new THREE.LineDashedMaterial({
          color: 0x8e9b92,
          dashSize: Math.max(1, span * 0.04),
          gapSize: Math.max(0.5, span * 0.02),
          transparent: true,
          opacity: 0.65,
        });
        const arcLine = new THREE.Line(arcGeom, arcMat);
        arcLine.computeLineDistances();
        sunGroup.add(arcLine);
      }
      renderer.shadowMap.needsUpdate = true;
      loop?.redraw();
    };
    drawSunRef.current = drawSun;

    const dem = saved.dem && saved.dem.elevations?.length === saved.dem.rows * saved.dem.cols ? saved.dem : null;
    const demValues = dem?.elevations ?? [];
    const demMin = dem?.min ?? 0;
    const demRange = Math.max(0.01, (dem?.max ?? 0) - demMin);

    const terrainHeight = (x: number, z: number) => {
      if (!dem) return x * (Math.max(0, Math.min(30, SURFACE_SLOPE_PCT)) / 100);
      const u = Math.max(0, Math.min(1, (x + halfW) / buildingW)) * (dem.cols - 1);
      const v = Math.max(0, Math.min(1, (z + halfH) / buildingH)) * (dem.rows - 1);
      const c0 = Math.floor(u), r0 = Math.floor(v);
      const c1 = Math.min(dem.cols - 1, c0 + 1), r1 = Math.min(dem.rows - 1, r0 + 1);
      const fu = u - c0, fv = v - r0;
      const at = (r: number, c: number) => demValues[r * dem.cols + c] ?? demMin;
      const a = at(r0, c0) * (1 - fu) + at(r0, c1) * fu;
      const b = at(r1, c0) * (1 - fu) + at(r1, c1) * fu;
      return ((a * (1 - fv) + b * fv) - demMin) / demRange * Math.min(4, demRange);
    };

    const planes = roofPlanes(saved as any, system === "Ground-mounted");
    // Build per-segment 3D wing descriptors when in roof-segments (Multi-Wing / Courtyard) mode
    const wingBoxes: Wing[] = mode === "roof-segments"
      ? visibleSegments.map((s) => wingOf(s, roofFitMode === "full-site" ? { x: areaW * 500, y: areaH * 500 } : { x: panelCenterMmX, y: panelCenterMmY }, Number((site as any)?.rotationDeg) || 0, roofPitchDeg, planes.find((p) => p.id === String(s.id)), system !== "Ground-mounted" && !planes.some((p) => p.id === String(s.id))))
      : [];
    const findWingAt = (x: number, z: number, segmentId?: unknown) => wingFor(wingBoxes, segmentId, x, z);

    // Multi-Bay & Gable Roof Height Calculation with 90° Axis Rotation
    let roofHeight: (x: number, z: number) => number;
    if (mode === "roof-segments" && wingBoxes.length > 0) {
      roofHeight = (x: number, z: number) => {
        const wb = findWingAt(x, z);
        return wb ? baseRoofY + wingRise(wb, x, z) : baseRoofY;
      };
    } else if (mode === "roof-flat") {
      roofHeight = () => baseRoofY;
    } else if (mode === "roof-single") {
      if (ridgeAxis === "NS") {
        roofHeight = (x: number) => baseRoofY + halfW * Math.tan(roofPitch) - (x + halfW) * Math.tan(roofPitch);
      } else {
        roofHeight = (_x: number, z: number) => baseRoofY + halfH * Math.tan(roofPitch) - (z + halfH) * Math.tan(roofPitch);
      }
    } else if (mode === "roof-gable" || isMultiBay) {
      if (ridgeAxis === "NS") {
        // Ridges run North-South along Z axis; bays divide along X axis (90° Flipped)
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
        // Ridges run West-East along X axis; bays divide along Z axis (0° Standard)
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

    const surfaceY = (x: number, z: number) =>
      mode === "terrain" ? terrainHeight(x, z) : mode.startsWith("roof-") ? roofHeight(x, z) : 0;

    /** The same height the modules of that segment are placed on. */
    const segmentY = (x: number, z: number, seg?: string) => {
      const wing = mode === "roof-segments" && seg ? findWingAt(x, z, seg) : null;
      return wing ? (wing.slopeAnchor ? wing.slopeAnchor.heightM : wing.wallHeight && wing.wallHeight > 0 ? wing.wallHeight : baseRoofY) + wingRise(wing, x, z) : surfaceY(x, z);
    };
    let satLoaded = false;
    let gridRef: THREE.GridHelper | null = null;
    // Building Box Walls & Gable Ends
    if (mode === "roof-segments" && wingBoxes.length > 0) {
      const wallMat = new THREE.MeshStandardMaterial({ color: paint.wall, roughness: 0.85, metalness: 0.15 });
      const roofMat = new THREE.MeshStandardMaterial({ color: paint.roof, roughness: 0.72, metalness: 0.25, side: THREE.DoubleSide });
      const gableMat = new THREE.MeshStandardMaterial({ color: paint.gable, roughness: 0.85, metalness: 0.15, side: THREE.DoubleSide });

      // Green courtyard pad fitted strictly inside the building wing perimeter (hidden once satellite imagery loads)
      const wMinX = Math.min(...wingBoxes.map(wb => wb.cx - wb.w / 2));
      const wMaxX = Math.max(...wingBoxes.map(wb => wb.cx + wb.w / 2));
      const wMinZ = Math.min(...wingBoxes.map(wb => wb.cz - wb.h / 2));
      const wMaxZ = Math.max(...wingBoxes.map(wb => wb.cz + wb.h / 2));
      const courtW = Math.max(1, wMaxX - wMinX - 0.6);
      const courtH = Math.max(1, wMaxZ - wMinZ - 0.6);
      const groundPad = new THREE.Mesh(
        new THREE.PlaneGeometry(courtW, courtH),
        new THREE.MeshStandardMaterial({ color: paint.ground, roughness: 0.95 })
      );
      groundPad.rotation.x = -Math.PI / 2;
      groundPad.position.set((wMinX + wMaxX) / 2, 0.01, (wMinZ + wMaxZ) / 2);
      groundPad.receiveShadow = true;
      scene.add(groundPad);

      // HelioScope-style georeferenced Google Maps satellite ground base plane (sharp inner tile + wide outer horizon skirt)
      const satCoords = (site as any)?.coordinates;
      const satSpanM = Number((site as any)?.imageSpanM);
      const satCenterMm = (site as any)?.imageCenterMm;
      if (satCoords?.lat && satCoords?.lng && satSpanM > 10 && satCenterMm?.x !== undefined && satCenterMm?.y !== undefined) {
        const wingCentre = roofFitMode === "full-site" ? { x: areaW * 500, y: areaH * 500 } : { x: panelCenterMmX, y: panelCenterMmY };
        const satAt = { lat: Number(satCoords.lat), lng: Number(satCoords.lng) };
        const satLoader = new THREE.TextureLoader();
        satLoader.setCrossOrigin("anonymous");
        const mountSat = (spanReq: number, yPos: number, isInner: boolean) => {
          const sat = satelliteUrlAtSpan(satAt, spanReq);
          satLoader.load(sat.url, (tex) => {
            tex.colorSpace = THREE.SRGBColorSpace;
            tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
            const satPlane = new THREE.Mesh(
              new THREE.PlaneGeometry(sat.spanM, sat.spanM),
              new THREE.MeshStandardMaterial({ map: tex, roughness: 0.96, metalness: 0.0 })
            );
            satPlane.rotation.x = -Math.PI / 2;
            satPlane.rotation.z = -((Number((site as any)?.rotationDeg) || 0) * Math.PI) / 180;
            satPlane.position.set((Number(satCenterMm.x) - wingCentre.x) / 1000, yPos, (Number(satCenterMm.y) - wingCentre.y) / 1000);
            satPlane.receiveShadow = true;
            if (isInner) {
              groundPad.visible = false;
              satLoaded = true;
              if (gridRef) gridRef.visible = false;
            }
            scene.add(satPlane);
            loop?.redraw();
          });
        };
        mountSat(satSpanM * 4, -0.08, false);
        mountSat(satSpanM, -0.02, true);
      }

      for (const wb of wingBoxes) addWing(scene, wb, baseRoofY, { wall: wallMat, roof: roofMat, side: gableMat });
      const ctxBuildings = (saved as any)?.settings?.roof3d?.contextBuildings as ContextBuilding[] | undefined;
      if (Array.isArray(ctxBuildings) && ctxBuildings.length > 0) {
        const wingCentre = roofFitMode === "full-site" ? { x: areaW * 500, y: areaH * 500 } : { x: panelCenterMmX, y: panelCenterMmY };
        addContextBuildings(scene, ctxBuildings, wingCentre, Number((site as any)?.rotationDeg) || 0);
      }
    } else if (mode.startsWith("roof-")) {
      const wallMat = new THREE.MeshStandardMaterial({ color: paint.wall, roughness: 0.85, metalness: 0.15 });
      const wall = new THREE.Mesh(new THREE.BoxGeometry(buildingW, baseRoofY, buildingH), wallMat);
      wall.position.y = baseRoofY / 2 - 0.08;
      wall.castShadow = true;
      wall.receiveShadow = true;
      scene.add(wall);

      // Pitched triangular gable end walls
      if (mode === "roof-gable" || isMultiBay) {
        const gableMat = new THREE.MeshStandardMaterial({ color: paint.wall, roughness: 0.85, metalness: 0.15, side: THREE.DoubleSide });

        if (ridgeAxis === "NS") {
          // North-South ridges: Triangular gables on North wall (z = -halfH) and South wall (z = +halfH)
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
          // West-East ridges: Triangular gables on West wall (x = -halfW) and East wall (x = +halfW)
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
    }

    // High-resolution Roof Surface Mesh with accurate corrugated pitches (skipped when roof-segments renders per-wing roofs)
    let surfaceMin = 0;
    if (mode !== "roof-segments") {
      const segX = Math.max(48, bayCount * 24);
      const segZ = Math.max(48, bayCount * 24);
      const surfaceGeometry = new THREE.PlaneGeometry(buildingW, buildingH, segX, segZ);
      surfaceGeometry.rotateX(-Math.PI / 2);
      const positions = surfaceGeometry.attributes.position;
      surfaceMin = Infinity;
      for (let i = 0; i < positions.count; i++) {
        const x = positions.getX(i), z = positions.getZ(i), y = surfaceY(x, z);
        surfaceMin = Math.min(surfaceMin, y);
        positions.setY(i, y + 0.025);
      }
      positions.needsUpdate = true;
      surfaceGeometry.computeVertexNormals();

      const surfaceMesh = new THREE.Mesh(
        surfaceGeometry,
        new THREE.MeshStandardMaterial({
          color: mode === "terrain" ? paint.terrain : paint.roof,
          roughness: 0.88,
          metalness: 0.18,
          side: THREE.DoubleSide
        })
      );
      surfaceMesh.receiveShadow = true;
      scene.add(surfaceMesh);
    }

    // Ground reference grid (hidden automatically when satellite imagery is active)
    const gridSize = Math.max(span * 1.6, 60);
    const gridCell = span > 60 ? 5 : 1;
    const grid = new THREE.GridHelper(gridSize, Math.max(10, Math.round(gridSize / gridCell)), paint.grid, paint.grid);
    grid.position.y = mode.startsWith("roof-") ? 0 : Math.min(0, surfaceMin) - 0.05;
    grid.visible = !satLoaded;
    gridRef = grid;
    scene.add(grid);

    // Directional Compass Markers on ground
    const compassDist = span * 0.76;
    const dirs = [
      { label: id ? "UTARA (N)" : "NORTH (N)", at: 0, color: "#38bdf8" },
      { label: id ? "TIMUR (E)" : "EAST (E)", at: 90, color: "#f59e0b" },
      { label: id ? "SELATAN (S)" : "SOUTH (S)", at: 180, color: "#94a3b8" },
      { label: id ? "BARAT (W)" : "WEST (W)", at: 270, color: "#f59e0b" },
    ].map(({ at, ...d }) => { const a = ((at + northDeg) * Math.PI) / 180; return { ...d, x: compassDist * Math.sin(a), z: -compassDist * Math.cos(a) }; });
    dirs.forEach(d => {
      const c = document.createElement("canvas");
      c.width = 180;
      c.height = 44;
      const cx = c.getContext("2d");
      if (cx) {
        cx.fillStyle = "#aeb9b1";
        cx.font = "500 30px 'DM Sans', system-ui, sans-serif";
        cx.textAlign = "center";
        cx.textBaseline = "middle";
        cx.fillText(d.label[0], 90, 23);
        const tex = new THREE.CanvasTexture(c);
        const spMat = new THREE.SpriteMaterial({ map: tex, transparent: true });
        const sp = new THREE.Sprite(spMat);
        sp.scale.set(span * 0.16, span * 0.04, 1);
        sp.position.set(d.x, (mode.startsWith("roof-") ? baseRoofY : 0) + 0.6, d.z);
        scene.add(sp);
      }
    });

    const panelMat = new THREE.MeshStandardMaterial({ color: paint.panel, metalness: paint.metal, roughness: 0.38, side: THREE.DoubleSide });
    const frameMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.7, roughness: 0.32 });
    const supportMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.55, roughness: 0.4 });

    const unitBox = new THREE.BoxGeometry(1, 1, 1);
    const n = panels.length;
    const isGroundMount = system === "Ground-mounted";
    const supportHeight = isGroundMount ? 1.05 : 0.35;
    const panelIM = new THREE.InstancedMesh(unitBox, panelMat, n);
    const railIM = new THREE.InstancedMesh(unitBox, frameMat, n * 2);
    const legIM = new THREE.InstancedMesh(unitBox, supportMat, n * 2);
    const footingMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.88, metalness: 0.05 });
    const braceIM = isGroundMount ? new THREE.InstancedMesh(unitBox, supportMat, n) : null;
    const footingIM = isGroundMount ? new THREE.InstancedMesh(unitBox, footingMat, n) : null;
    panelIM.castShadow = panelIM.receiveShadow = railIM.castShadow = legIM.castShadow = true;
    if (braceIM) braceIM.castShadow = true;
    if (footingIM) {
      footingIM.castShadow = true;
      footingIM.receiveShadow = true;
    }

    const groupM = new THREE.Matrix4(), partM = new THREE.Matrix4(), outM = new THREE.Matrix4();
    const euler = new THREE.Euler(), quat = new THREE.Quaternion(), yaw = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
    const pos = new THREE.Vector3(), scl = new THREE.Vector3();
    const zeroM = new THREE.Matrix4().makeScale(0, 0, 0);
    const upVec = new THREE.Vector3(0, 1, 0);
    const dirVec = new THREE.Vector3();
    const p1Vec = new THREE.Vector3();
    const p2Vec = new THREE.Vector3();
    const midVec = new THREE.Vector3();

    const put = (im: THREE.InstancedMesh, i: number, px: number, py: number, pz: number, sx: number, sy: number, sz: number) => {
      partM.compose(pos.set(px, py, pz), quat.identity(), scl.set(sx, sy, sz));
      im.setMatrixAt(i, outM.multiplyMatrices(groupM, partM));
    };

    const putWorldBox = (im: THREE.InstancedMesh, i: number, px: number, py: number, pz: number, sx: number, sy: number, sz: number) => {
      partM.compose(pos.set(px, py, pz), quat.identity(), scl.set(sx, sy, sz));
      im.setMatrixAt(i, partM);
    };

    const putWorldBeam = (im: THREE.InstancedMesh, i: number, a: THREE.Vector3, b: THREE.Vector3, thick: number) => {
      dirVec.subVectors(b, a);
      const len = dirVec.length();
      if (len < 0.01) {
        im.setMatrixAt(i, zeroM);
        return;
      }
      midVec.copy(a).addScaledVector(dirVec, 0.5);
      quat.setFromUnitVectors(upVec, dirVec.normalize());
      partM.compose(midVec, quat, scl.set(thick, len, thick));
      im.setMatrixAt(i, partM);
    };

    panels.forEach((p, i) => {
      // Drawn as seen from above; the model tilts it, so it needs its real size.
      const seen = scaleOf.get(String((p as any).segmentId)) ?? { x: 1, y: 1 };
      const w = Math.max(0.1, (Number(p.w) || moduleW) / seen.x / 1000);
      const h = Math.max(0.1, (Number(p.h) || moduleH) / seen.y / 1000);

      // Centered position relative to building rooftop
      let x = 0;
      let z = 0;
      if (roofFitMode === "full-site") {
        x = ((Number(p.x) || 0) + (Number(p.w) || moduleW) / 2) / 1000 - areaW / 2;
        z = ((Number(p.y) || 0) + (Number(p.h) || moduleH) / 2) / 1000 - areaH / 2;
      } else {
        // Centered directly on the building according to the panels' collective bounding box
        x = ((Number(p.x) || 0) + (Number(p.w) || moduleW) / 2 - panelCenterMmX) / 1000;
        z = ((Number(p.y) || 0) + (Number(p.h) || moduleH) / 2 - panelCenterMmY) / 1000;
      }

      const wing = mode === "roof-segments" ? findWingAt(x, z, (p as any).segmentId) : null;
      const wingTop = wing?.slopeAnchor ? wing.slopeAnchor.heightM : (wing?.wallHeight && wing.wallHeight > 0 ? wing.wallHeight : baseRoofY);
      const base = (wing ? wingTop + wingRise(wing, x, z) : surfaceY(x, z)) + (mode.startsWith("roof-") ? 0.12 : system === "Ground-mounted" ? 1.15 : 0.35) +
        // Half the rise of a module on a frame, so its low edge stays above a level roof.
        (wing?.lean ? (Math.sin(wing.lean) * h) / 2 : 0);

      euler.set(0, 0, 0);
      const inRoof = mode === "roof-segments" || mode === "terrain" || mode === "roof-single" || (mode !== "roof-flat" && (mode === "roof-gable" || isMultiBay));
      if (mode === "terrain") {
        euler.z = Math.atan(SURFACE_SLOPE_PCT / 100);
      } else if (mode === "roof-flat") {
        euler.x = -tilt * (Math.PI / 180);
      } else if (mode === "roof-single") {
        if (ridgeAxis === "NS") {
          euler.z = roofPitch;
        } else {
          euler.x = roofPitch;
        }
      } else if (mode === "roof-gable" || isMultiBay) {
        if (ridgeAxis === "NS") {
          // North-South ridges: panels tilt towards West (-X) or East (+X)
          const bayW = buildingW / bayCount;
          const xNorm = Math.max(0, Math.min(buildingW - 0.001, x + halfW));
          const bayIdx = Math.floor(xNorm / bayW);
          const bayCenterX = (bayIdx + 0.5) * bayW - halfW;
          const deltaX = x - bayCenterX;
          euler.x = 0;
          euler.z = deltaX < 0 ? roofPitch : -roofPitch;
        } else {
          // West-East ridges: panels tilt towards North (-Z) or South (+Z)
          const bayH = buildingH / bayCount;
          const zNorm = Math.max(0, Math.min(buildingH - 0.001, z + halfH));
          const bayIdx = Math.floor(zNorm / bayH);
          const bayCenterZ = (bayIdx + 0.5) * bayH - halfH;
          const deltaZ = z - bayCenterZ;
          euler.x = deltaZ < 0 ? -roofPitch : roofPitch;
          euler.z = 0;
        }
      } else {
        euler.x = -tilt * (Math.PI / 180);
      }

      // A turned module on a sloping roof lies in the roof; one with a frame of its own turns together with that frame.
      const turned = -(Number(p.rot) || 0) * (Math.PI / 180);
      if (wing) wingTurn(wing, quat); else quat.setFromEuler(euler);
      yaw.setFromAxisAngle(upVec, turned);
      if (inRoof) quat.multiply(yaw); else quat.premultiply(yaw);
      groupM.compose(pos.set(x, base, z), quat, one);
      put(panelIM, i, 0, 0, 0, w, 0.055, h);
      put(railIM, i * 2, 0, -0.045, -h * 0.32, isGroundMount ? w * 1.03 : w * 0.96, 0.04, 0.05);
      put(railIM, i * 2 + 1, 0, -0.045, h * 0.32, isGroundMount ? w * 1.03 : w * 0.96, 0.04, 0.05);

      if (isGroundMount && braceIM && footingIM) {
        // Space A-frame leg sets realistically (~every 2 panels = ~2.3m-3m bay span)
        if (i % 2 === 0) {
          const groundLvl = surfaceY(x, z);
          const tiltRad = Math.abs(euler.x) || tilt * (Math.PI / 180);
          const zFront = z + h * 0.3 * Math.cos(turned), xFront = x + h * 0.3 * Math.sin(turned);
          const zRear = z - h * 0.3 * Math.cos(turned), xRear = x - h * 0.3 * Math.sin(turned);
          const yFrontTop = Math.max(groundLvl + 0.3, base - Math.sin(tiltRad) * (h * 0.3) - 0.06);
          const yRearTop = Math.max(groundLvl + 0.4, base + Math.sin(tiltRad) * (h * 0.3) - 0.06);
          const hFront = Math.max(0.2, yFrontTop - groundLvl);
          const hRear = Math.max(0.2, yRearTop - groundLvl);
          // Front & Rear vertical HDG posts
          putWorldBox(legIM, i * 2, xFront, groundLvl + hFront / 2, zFront, 0.075, hFront, 0.075);
          putWorldBox(legIM, i * 2 + 1, xRear, groundLvl + hRear / 2, zRear, 0.075, hRear, 0.075);
          // Diagonal A-Frame bracing strut
          p1Vec.set(xFront, groundLvl + 0.18, zFront);
          p2Vec.set(xRear, yRearTop - 0.08, zRear);
          putWorldBeam(braceIM, i, p1Vec, p2Vec, 0.045);
          // Concrete strip/pad footing resting on ground
          putWorldBox(footingIM, i, x, groundLvl + 0.11, z, 0.36, 0.22, h * 0.78);
        } else {
          legIM.setMatrixAt(i * 2, zeroM);
          legIM.setMatrixAt(i * 2 + 1, zeroM);
          braceIM.setMatrixAt(i, zeroM);
          footingIM.setMatrixAt(i, zeroM);
        }
      } else {
        put(legIM, i * 2, -w * 0.35, -supportHeight / 2 - 0.06, 0, 0.055, supportHeight, 0.055);
        put(legIM, i * 2 + 1, w * 0.35, -supportHeight / 2 - 0.06, 0, 0.055, supportHeight, 0.055);
      }
    });

    const instancedList = [panelIM, railIM, legIM, ...(braceIM ? [braceIM] : []), ...(footingIM ? [footingIM] : [])];
    for (const im of instancedList) {
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      scene.add(im);
    }
    model.current = { panels: panelIM, spots: panels.map(spotKey), scene, redraw: () => loop?.redraw() };
    setBuilt((n) => n + 1);

    // Site boundary 3D line loop (Trapezoid / Polygon)
    if (site?.polygonCorners && Array.isArray(site.polygonCorners) && site.polygonCorners.length >= 3) {
      const linePts = site.polygonCorners.map(pt => {
        let lx = 0;
        let lz = 0;
        if (roofFitMode === "full-site") {
          lx = (pt.x / 1000) - areaW / 2;
          lz = (pt.y / 1000) - areaH / 2;
        } else {
          lx = (pt.x - panelCenterMmX) / 1000;
          lz = (pt.y - panelCenterMmY) / 1000;
        }
        const ly = surfaceY(lx, lz) + (mode.startsWith("roof-") ? 0.08 : 0.06);
        return new THREE.Vector3(lx, ly, lz);
      });
      linePts.push(linePts[0].clone());
      const lineGeom = new THREE.BufferGeometry().setFromPoints(linePts);
      const lineMat = new THREE.LineBasicMaterial({ color: paint.edge, linewidth: 2 });
      const borderLine = new THREE.Line(lineGeom, lineMat);
      scene.add(borderLine);
    }

    // Obstacles
    obstacles.forEach(o => {
      const w = Math.max(0.1, (Number(o.w) || 1000) / 1000);
      const h = Math.max(0.1, (Number(o.h) || 1000) / 1000);
      let x = 0;
      let z = 0;
      if (roofFitMode === "full-site") {
        x = (Number(o.x) || 0) / 1000 - areaW / 2 + w / 2;
        z = (Number(o.y) || 0) / 1000 - areaH / 2 + h / 2;
      } else {
        x = ((Number(o.x) || 0) + w * 500 - panelCenterMmX) / 1000;
        z = ((Number(o.y) || 0) + h * 500 - panelCenterMmY) / 1000;
      }
      const height = o.type === "skylight" ? 0.08 : Math.max(0.5, Number(o.heightM) || 2.5);
      const isTree = /pohon|tree/i.test(String(o.label || ""));
      if (isTree) {
        // Render realistic 3D tree(s) standing on ground (y = 0) instead of a red roof block
        const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.9 });
        const leafMat = new THREE.MeshStandardMaterial({ color: 0x2d6a4f, roughness: 0.85 });
        const countX = Math.max(1, Math.min(3, Math.round(w / 4.5)));
        const countZ = Math.max(1, Math.min(4, Math.round(h / 4.5)));
        const radius = Math.max(1.2, Math.min(3.2, Math.min(w / countX, h / countZ) * 0.45));
        for (let ix = 0; ix < countX; ix++) {
          for (let iz = 0; iz < countZ; iz++) {
            const tx = x - w / 2 + ((ix + 0.5) / countX) * w;
            const tz = z - h / 2 + ((iz + 0.5) / countZ) * h;
            const trunkH = height * 0.42;
            const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, trunkH, 8), trunkMat);
            trunk.position.set(tx, trunkH / 2, tz);
            trunk.castShadow = true;
            scene.add(trunk);
            const canopy = new THREE.Mesh(new THREE.SphereGeometry(radius, 12, 10), leafMat);
            canopy.scale.set(1, (height * 0.65) / (radius * 2), 1);
            canopy.position.set(tx, trunkH + height * 0.28, tz);
            canopy.castShadow = true;
            canopy.receiveShadow = true;
            scene.add(canopy);
          }
        }
      } else {
        const mesh = new THREE.Mesh(
          new THREE.BoxGeometry(w, height, h),
          new THREE.MeshStandardMaterial(o.type === "skylight" ? { color: 0x9fd8e8, roughness: 0.25, metalness: 0.1 } : { color: paint.obstacle, roughness: 0.7 })
        );
        mesh.position.set(x, surfaceY(x, z) + height / 2, z);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        scene.add(mesh);
      }
    });

    if (mode.startsWith("roof-")) addParapets(scene, shared as any, (p) => (roofFitMode === "full-site" ? { x: p.x / 1000 - areaW / 2, z: p.y / 1000 - areaH / 2 } : { x: (p.x - panelCenterMmX) / 1000, z: (p.y - panelCenterMmY) / 1000 }), surfaceY, paint.gable);
    if (mode.startsWith("roof-")) addMountingParts(scene, shared as any, (p) => (roofFitMode === "full-site" ? { x: p.x / 1000 - areaW / 2, z: p.y / 1000 - areaH / 2 } : { x: (p.x - panelCenterMmX) / 1000, z: (p.y - panelCenterMmY) / 1000 }), segmentY, paint.gable, renderer);
    addRoofKit(scene, shared as any, (p) => (roofFitMode === "full-site" ? { x: p.x / 1000 - areaW / 2, z: p.y / 1000 - areaH / 2 } : { x: (p.x - panelCenterMmX) / 1000, z: (p.y - panelCenterMmY) / 1000 }), surfaceY);

    if (!panels.length) {
      const label = document.createElement("div");
      label.textContent = id
        ? "Belum ada panel tersimpan — buat layout di PV Layout 2D lalu klik Muat Ulang."
        : "No saved panels — create a layout in PV Layout 2D, then click Reload.";
      label.style.cssText =
        "position:absolute;left:16px;bottom:16px;padding:10px 12px;background:#111827dd;color:#e5e7eb;border:1px solid #334155;border-radius:8px;font:12px system-ui;pointer-events:none";
      host.appendChild(label);
    }

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.enableZoom = true;
    controls.target.set(0, mode.startsWith("roof-") ? baseRoofY : 0, 0);
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.minDistance = 2;
    controls.maxDistance = viewDist * 3.5;
    const viewKey = `${projectId}:${buildingW}x${buildingH}`;
    if (viewRef.current?.key === viewKey) { camera.position.copy(viewRef.current.position); controls.target.copy(viewRef.current.target); }
    controls.update();
    drawSun(dateRef.current);

    controlsRef.current = controls;
    cameraRef.current = camera;

    // Shift + Scroll for 3D camera zoom
    const handle3DWheel = (e: WheelEvent) => {
      if (e.shiftKey && !controls.enableZoom) {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 0.88 : 1.14;
        camera.position.sub(controls.target).multiplyScalar(factor).add(controls.target);
        controls.update();
      }
    };
    host.addEventListener("wheel", handle3DWheel, { passive: false });

    const resize = () => {
      camera.aspect = Math.max(1, host.clientWidth) / Math.max(1, host.clientHeight);
      camera.updateProjectionMatrix();
      renderer.setSize(host.clientWidth, host.clientHeight);
      loop?.redraw();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(host);

    loop = renderOnDemand(controls, () => renderer.render(scene, camera));
    // The drawing buffer is cleared after a frame, so the picture is taken right after its own render.
    shootRef.current = (date) => {
      drawSun(date);
      // On paper: white around the model, dark compass letters, no grid.
      const { background, fog } = scene, letters: Array<{ m: THREE.SpriteMaterial; color: THREE.Color }> = [];
      scene.background = new THREE.Color(0xffffff); scene.fog = null; grid.visible = false;
      scene.traverse((o) => { if (o instanceof THREE.Sprite) { letters.push({ m: o.material, color: o.material.color.clone() }); o.material.color.set(0x000000); } });
      renderer.render(scene, camera);
      const picture = jpegOf(renderer.domElement);
      scene.background = background; scene.fog = fog; grid.visible = true;
      for (const l of letters) l.m.color.copy(l.color);
      return picture;
    };

    return () => {
      loop?.stop();
      model.current = null;
      viewRef.current = { key: viewKey, position: camera.position.clone(), target: controls.target.clone() };
      drawSunRef.current = null;
      shootRef.current = null;
      observer.disconnect();
      host.removeEventListener("wheel", handle3DWheel);
      controls.dispose();
      releaseRenderer(renderer);
      scene.traverse(o => {
        if (o instanceof THREE.InstancedMesh || o instanceof InstancedMesh2) o.dispose();
        if (o instanceof THREE.Mesh || o instanceof THREE.Line || o instanceof THREE.LineSegments) {
          o.geometry.dispose();
          const m = o.material;
          if (Array.isArray(m)) m.forEach(v => v.dispose());
          else m.dispose();
        }
      });
      if (renderer.domElement.parentElement === host) host.removeChild(renderer.domElement);
      while (host.firstChild) host.removeChild(host.firstChild);
    };
  }, [
    sceneKey,
    notice,
    place,
    surfaceMode,
    scopedStorageKey,
    id,
    projectId,
    ridgeAxis,
    roofFitMode,
    customRoofW,
    customRoofH,
    wallHeight,
    roofPitchDeg,
    glFailed
  ]);

  useEffect(() => { drawSunRef.current?.(currentDateObj); }, [currentDateObj]);

  // Shadow evaluation

  const readDxf = async (file: File) => {
    try {
      const { box, mmPerUnit } = parseDxf(dxfFrom(await file.arrayBuffer()));
      // Without a unit in the file, a building over 500 units wide is taken to be drawn in millimetres.
      const toM = (mmPerUnit ?? (Math.max(box.w, box.h) > 500 ? 1 : 1000)) / 1000;
      const wM = Math.round(box.w * toM * 10) / 10, hM = Math.round(box.h * toM * 10) / 10;
      setCustomRoofW(wM);
      setCustomRoofH(hM);
      setRoofFitMode("custom");
      const size = `${wM.toLocaleString("id-ID")} × ${hM.toLocaleString("id-ID")} m`;
      setDxfImportMsg(mmPerUnit ? `${file.name}: ukuran ${size} dipakai.` : `${file.name} tidak menyebut satuan. Ukuran dibaca sebagai ${size}, periksa dulu.`);
    } catch (e) {
      setDxfImportMsg((e as Error).message);
    }
  };

  const curves = useMemo(() => !siteAt ? [] : ([["21 Jun", 5, "#f2b544"], ["21 Mar", 2, "#9aa6a0"], ["21 Des", 11, "#5eb1ff"]] as const).map(([label, month, color]) => ({
    label, color,
    points: Array.from({ length: 53 }, (_, i) => solarPosition(new Date(Number(simDate.slice(0, 4)), month, 21, 5, i * 15), siteAt.lat, siteAt.lng)).filter((p) => p.elevation >= 0) as SunPos[],
  })), [simDate.slice(0, 4), siteAt]);

  const look = (v: View) => {
    const cam = cameraRef.current, ctl = controlsRef.current;
    if (!cam || !ctl) return;
    if (v === "iso") return handleResetCamera();
    const { w, h, y } = buildingDimRef.current, d = Math.max(w, h, 30) * 1.25;
    const north = ((Number(shared?.site?.rotationDeg) || 0) + (v === "north" ? 0 : 180)) * Math.PI / 180;
    ctl.target.set(0, y, 0);
    // A hair off the axis: looking exactly straight down has no defined up direction.
    if (v === "top") cam.position.set(0, y + d, 0.01); else cam.position.set(Math.sin(north) * d, y + d * 0.45, -Math.cos(north) * d);
    ctl.update();
  };
  const offset = -currentDateObj.getTimezoneOffset() / 60;
  const zone = ({ 7: "WIB", 8: "WITA", 9: "WIT" } as Record<number, string>)[offset] ?? "waktu komputer";
  const keepPictures = async (kind: "view" | "shade") => {
    const shoot = shootRef.current;
    if (!shoot || !projectId || !session) return;
    setIsPlaying(false);
    setKeep({ busy: true, note: "Menyimpan gambar" });
    const at = (d: Date) => `${d.toLocaleDateString("id-ID", { day: "numeric", month: "long" })}, pukul ${String(d.getHours()).padStart(2, "0")}.${String(d.getMinutes()).padStart(2, "0")} ${zone}`;
    try {
      const dates = kind === "view" ? [currentDateObj] : SHADE_TIMES.map(([day, hour]) => { const d = new Date(`${simDate.slice(0, 4)}-${day}T00:00:00`); d.setHours(hour); return d; });
      const shots: Array<{ blob: Blob; caption: string }> = [];
      for (const d of dates) shots.push({ blob: await shoot(d), caption: at(d) });
      drawSunRef.current?.(currentDateObj);
      await storePictures(projectId, session, kind, shots, panelCount);
      setKeep({ busy: false, note: "Tersimpan. Gambarnya ada di Laporan." });
    } catch (e) {
      drawSunRef.current?.(currentDateObj);
      setKeep({ busy: false, note: (e as Error).message });
    }
  };
  return (
    <View3DFrame
      projectId={projectId ?? undefined}
      canvas={<div ref={hostRef} className="s2-3d-host" />}
      notice={<>{glFailed && <WebGLUnavailable lang="id" />}<RoofTypeAsk projectId={projectId} message={NO_SLOPE} className="s2-roof-ask" /></>}
      modules={panelCount} kwp={capacity} obstacles={obstacleCount}
      sun={sunInfo} date={simDate} hour={simHour} playing={isPlaying} curves={curves}
      zone={zone} onKeep={projectId && !glFailed && !map3d.on ? (k) => void keepPictures(k) : undefined} keep={keep} mapKey={map3d.section}
      surface={surfaceMode} ridge={ridgeAxis} fit={roofFitMode}
      surfaces={[["auto", "Otomatis"], ["roof-segments", "Mengikuti segmen"], ["roof-gable", "Pelana"], ["roof-multi-2", "Pelana, 2 bentang"], ["roof-multi-3", "Pelana, 3 bentang"], ["roof-multi-4", "Pelana, 4 bentang"], ["roof-single", "Miring satu arah"], ["roof-flat", "Datar"], ["terrain", "Kontur tanah"], ["flat", "Tanah datar"]]}
      size={{ ...activeBuildingDim, wall: wallHeight, pitch: roofPitchDeg || segmentPitch }} pitchFollows={!roofPitchDeg} onPitchFollow={() => setRoofPitchDeg(0)}
      saved={lastSavedTime} dem={surfaceMode === "terrain" ? { busy: demLoading, note: demStatus } : null}
      onDate={setSimDate} onHour={setSimHour} onPlay={() => setIsPlaying((v) => !v)} onView={look}
      onZoom={(f) => (f < 1 ? handleZoomIn() : handleZoomOut())}
      onSurface={(v) => setSurfaceMode(v as typeof surfaceMode)} onRidge={setRidgeAxis}
      onFit={(f) => { setRoofFitMode(f); setCustomRoofW(0); setCustomRoofH(0); }}
      onSize={({ w, h, wall, pitch }) => {
        if (w || h) { setCustomRoofW(w ?? activeBuildingDim.w); setCustomRoofH(h ?? activeBuildingDim.h); setRoofFitMode("custom"); }
        if (wall) { setWallHeight(wall); if (eaveM) void session?.patch((doc: any) => setHeight(doc, wall)); }
        if (pitch) setRoofPitchDeg(pitch);
      }}
      onDxf={(f) => void readDxf(f)} dxfNote={dxfImportMsg} onDem={() => void fetchDem()}
    />
  );
}
