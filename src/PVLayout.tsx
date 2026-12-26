import { useHeldPins } from "./v2/useHeldPins";
import { PlanEquipmentLayer, PlanEquipmentPanel } from "./v2/PlanEquipment";
import { ModuleLayer } from "./pv/ModuleLayer";
import { addModule, moveModules, type Edit } from "./pv/moduleEdit";
import { modulesIn } from "./pv/pick";
import { getProjectDefaultLayout } from "./defaultProjectsData";
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { CanvasPeers, PeerAvatars, toSite } from "./collab/Peers";
import { OneEuro } from "./collab/motion";
import { applyOps, type Doc, type Op } from "./collab/ops";
import { useLayoutSession } from "./collab/session";
import { CommandBox } from "./v2/CommandBox";
import { dxfToDwg } from "./v2/dwg";
import { useDraw } from "./v2/draw/useDraw";
import { DrawLayer } from "./v2/draw/DrawLayer";
import { DrawPanel } from "./v2/draw/DrawPanel";
import { cadLetters, typedLetter } from "./v2/draw/typing";
import { patchDrawing, readDrawing, DRAW_KEYS, type Drawing, type Ref as DrawRef } from "./v2/draw/model";
import { drawn } from "./v2/draw/emit";
import type { Change as DrawChange } from "./v2/draw/ops";
import { displacement, oneNumber, type Command } from "./v2/commands";
import { keepoutsOf, roofSides, suggestedElectrical, siteCoords } from "./v2/design";
import { pictureAt } from "./v2/roofMap";
import { localName, shortName } from "./v2/format";
import { readUi } from "./v2/flag";
import { KeepoutInspector, LAYERS, LayoutFrame, NumberField, SegmentInspector, type Pane, type Tool } from "./v2/LayoutFrame";
import { Section } from "./v2/ui";
import WiringPane from "./v2/WiringPane";
import { reveal } from "./v2/reveal";
import type { ModuleId } from "./v2/steps";
import { setPick, usePick } from "./v2/pick";
import { useDual } from "./v2/Dual";
import { DraftLayer, isDraftTool } from "./v2/DraftLayer";
import RoofKitPanel from "./v2/RoofKitPanel";
import { offModules, offOf, omitModules, restoreModules, type OffModule } from "./v2/roof/omit";
import { canShade, moduleLoss } from "./v2/roof/shade";
import { ShadeLegend, ShadeMapLayer, type Sunlit } from "./v2/roof/ShadeMap";
import Heights from "./v2/roof/Heights";
import RoofExtras from "./v2/roof/RoofExtras";
import { useRoofChecks } from "./v2/roof/useRoofChecks";
import { ladderNear, laddersOf, putLadder } from "./v2/roof/ladder";
import RoofMarks from "./v2/roof/RoofMarks";
import VariantTabs from "./v2/roof/VariantTabs";
import { addVariant, removeVariant, switchVariant } from "./v2/roof/variants";
import { redoAt, undoAt, variantKey, type Stepped } from "./v2/roof/variantHistory";
import { blocks, outlineOf as edgeOf, setbackOf } from "./pv/shape";
import { clearances, guardOf, tooNear, type Guard } from "./v2/roof/rules";
import { fireExtra, fireReport } from "./v2/roof/fire";
import { FireLayer, StrengthLayer } from "./v2/roof/MapLayer";
import { MapLine, FirePanel, StrengthPanel, type Jump } from "./v2/roof/MapPanel";
import { STRENGTH_CLASSES, strengthClass } from "./v2/roof/mapClass";
import { SHADE_CLASSES, shadeSummary } from "./v2/roof/shadeClass";
import { takeMap, type MapKind } from "./v2/roof/mapState";
import { CHECK_LABEL, onlyCheck, type CheckKind, strength } from "./v2/roof/strength";
import type { SavedLayout } from "./engine/layoutStore";
import { deriveDesign } from "./v2/design";
import { planOf } from "./v2/drawings";
import ObstacleShape from "./v2/ObstacleShape";
import { WalkwayHelp } from "./v2/LayoutHelp";
import { turnBack, withoutService, type Service } from "./pv/service";
import { LINE_KINDS, SERVICE_MM, proposeLines, roofLinesOf, serviceNeeds, trayPaths, type LineKind, type RoofKit, type RoofLine, type RoofLines } from "./v2/roofKit";
import { AreaHandles } from "./v2/AreaHandles";
import { CanvasMenu, type CanvasTarget } from "./v2/CanvasMenu";
import { badArea, calibrate, draftCorners, fill, follow, isStarter, isUntouched, middles, moveBy, moveTogether, nearestEdge, nextName, overlayBox, rectOf, renumber, roomFor, setEdge, snap, starterPolygon, tidy, type Pt } from "./v2/draft";
import { readDraft, drawingText } from "./v2/draftImage";
import { saveGeom, useGeoms } from "./v2/underlay/useGeoms";
import { UnderlayCanvas } from "./v2/underlay/UnderlayCanvas";
import { UnderlayPanel } from "./v2/underlay/UnderlayPanel";
import { UnderlayTool } from "./v2/underlay/UnderlayTool";
import { loadSource, saveSource, type Source } from "./v2/underlay/source";
import { isTracing, useSeeThrough } from "./v2/underlay/useSeeThrough";
import { alignOverlay, placeOf, takeOver, toCanvas, underOf, type Key, type Placed } from "./v2/underlay/find";
import { bestRows, rowsAlong } from "./v2/bestRows";
import { layoutDxf } from "./v2/drawings";
import { parseDxf, stemOf } from "./v2/dxf";
import { applyChanges, compare, type Change } from "./v2/underlay/dxfBack";
import { DxfBackMarks, DxfBackPanel, type Review } from "./v2/underlay/DxfBackPanel";
import { shadeSources } from "./v2/shading";
import { searchDraft, type Hit } from "./v2/similar";
import { planScale } from "./pv/slope";
import { apart, around, asLine, covers, faces, lineOf, outline, overlap, placed, spin } from "./pv/turned";
import { deleteFile, fileUrl, putFile } from "./v2/files";
import {
  Download,
  Grid2X2,
  MousePointer2,
  RotateCcw,
  Trash2,
  WandSparkles,
  ImagePlus,
  Ruler,
  X,
  Globe,
  MapPin,
  Undo2,
  Redo2,
  Copy,
  RotateCw,
  CheckSquare,
  Zap,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Hand,
  Plus,
  Eye,
  EyeOff,
  Layers,
  Ban,
  Square,
  Sliders,
  Check,
  Compass,
  Table,
  Activity,
  CheckCircle2,
  Save,
  Share2,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen, TriangleAlert,
} from "lucide-react";
import GoogleMapsModal from "./GoogleMapsModal";
import * as api from "./api";
import EngineRunPanel from "./engine/EngineRunPanel";
import AdvancedPanel from "./engine/AdvancedPanel";
import KeepoutsPanel, { type KeepoutPatch, type KeepoutTool } from "./pv/KeepoutsPanel";
import { ElectricalWiringPanel } from "./pv/ElectricalWiringPanel";
import { PreliminarySLD, downloadPreliminarySldDxf } from "./PreliminarySLD";
import {
  recommendInverter,
  ELECTRICAL_DEFAULTS,
  solveElectricalDesign,
  type ElectricalDesignConfig,
} from "./electricalEngine";
import { pushSnapshot } from "./pv/history";
import {
  deleteObstacle, deleteWalkway, sameKeepout, toKeepoutViews,
  updateObstacleRect, updateWalkwayRect, isValidRect,
  type KeepoutRef,
} from "./pv/keepoutModel";
import { normalizeOverlay, updateOverlay, type Overlay } from "./pv/overlayModel";
import { EMPTY_ENGINE_INPUTS, type EngineInputs } from "./engine/types/local";
import { AUTHENTIC_PV_MODULES, useCatalogVersion } from "./pvDatabase";

type Lang = "en" | "id";
/** `rot` turns the module clockwise around its own centre; x, y, w and h are those before turning. */
export type Panel = { id: number; x: number; y: number; w: number; h: number; rot?: number; segmentId?: string };
export type SystemType = "Rooftop" | "Ground-mounted";
export type Obstacle = { id: number; x: number; y: number; w: number; h: number; label: string; heightM?: number; visible?: boolean; /** Under steel mesh and level with the roof: no modules on it, no shadow from it. */ type?: "skylight"; shape?: "circle" | "polygon"; pts?: Array<{ u: number; v: number }>; clearMm?: number };

export interface FieldSegment {
  id: string;
  name: string;
  color: string;
  polygon: Array<{ x: number; y: number }>;
  orientation: "landscape" | "portrait";
  tilt: number;
  azimuth: number;
  gap: number; // mm
  setback: number; // mm
  /** A setback of its own for edge i, from corner i to the next; null takes `setback`. */
  edgeSetbacks?: Array<number | null>;
  service?: Service;
  moduleWatts: number;
  moduleWidth: number; // mm
  moduleHeight: number; // mm
  moduleId?: string;
  /** Rows that stand on one table, and the free distance to the next table in mm. Unset: rows only have `gap` between them. */
  tableRows?: number;
  rowSpacing?: number;
  /** Modules side by side before a path, and how wide that path is in mm. Unset: only `gap` between them. */
  groupCols?: number;
  colSpacing?: number;
  /** Rows turned clockwise from level on the canvas, -90 to 90 degrees. */
  rotation?: number;
  /** Power limit: filling stops here. */
  maxKwp?: number;
  /** Set when the modules are drawn as they look from above on a slope: how far the canvas is turned from north up. */
  slopeNorth?: number;
  panels: Panel[];
  /** Switched off: drawn hatched, never counted (v2/roof/omit.ts). */
  omitted?: OffModule[];
  /** Parapet on each edge, mm (v2/roof/building.ts). */
  parapets?: Array<number | null>;
  visible: boolean;
}

/** Enough to fill the screen with half a metre of a 200 m roof. */
const MAX_ZOOM = 400;
export interface Walkway {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  label?: string;
  visible?: boolean;
}

export interface LayerState {
  siteBoundary: boolean;
  fieldSegments: boolean;
  pvModules: boolean;
  keepouts: boolean;
  walkway: boolean;
  roofBuilding: boolean;
  satellite: boolean;
  segmentLabels?: boolean;
  /** Inverters, AC panels and the cables between them. */
  equipment?: boolean;
}

export type Site = {
  /** Missing until somebody picks a place: a guessed point would give this project the sun of another city. */
  coordinates?: { lat: number; lng: number };
  address: string;
  polygonPoints?: Array<{ lat: number; lng: number }>;
  polygonCorners?: Array<{ x: number; y: number }>;
  rotationDeg?: number;
  imageSpanM?: number;
  pitchDegrees?: number;
  azimuthDegrees?: number;
  googleSolarData?: any;
  boxes?: Array<{
    id: string;
    name: string;
    color: string;
    center: { lat: number; lng: number };
    widthM: number;
    heightM: number;
    rotationAngle: number;
  }>;
  cropPaddingM?: number;
  imageCenterMm?: { x: number; y: number };
};

const STORAGE_KEY = "solar-apps-pv-layout-v1";
/** A stored electrical choice, completed with the defaults. */
function electricalOf(doc: any): ElectricalDesignConfig {
  const raw = doc?.electricalConfig;
  if (raw && typeof raw === "object") {
    return {
      ...raw,
      inverterId: raw.inverterId || "huawei-sun2000-10ktl-m1",
      inverterCount: raw.inverterCount || 1,
      secondaryInverterId: raw.secondaryInverterId ?? null,
      secondaryInverterCount: raw.secondaryInverterCount ?? 0,
      stringCableId: raw.stringCableId || ELECTRICAL_DEFAULTS.stringCableId,
      acCableId: raw.acCableId || "",
      manualModulesPerString: raw.manualModulesPerString ?? null,
      manualStrings: raw.manualStrings ?? null,
      tMinC: raw.tMinC ?? ELECTRICAL_DEFAULTS.tMinC,
      tMaxCellC: raw.tMaxCellC ?? ELECTRICAL_DEFAULTS.tMaxCellC,
      inverterPins: Array.isArray(raw.inverterPins) ? raw.inverterPins : [],
      mdpPin: raw.mdpPin ?? null,
      cableAirC: raw.cableAirC ?? null,
      acLaying: raw.acLaying ?? null,
    };
  }
  const initPanels = Array.isArray(doc?.segments)
    ? doc.segments.flatMap((s: any) => s.panels || []).length
    : Array.isArray(doc?.panels)
      ? doc.panels.length
      : 0;
  const initKwp = (initPanels * 580) / 1000 || 10;
  const rec = recommendInverter(initKwp);
  return {
    inverterId: rec.inverter.id,
    inverterCount: rec.count,
    secondaryInverterId: null,
    secondaryInverterCount: 0,
    ...ELECTRICAL_DEFAULTS,
    acCableId: "",
    manualModulesPerString: null,
    inverterPins: [],
    mdpPin: null,
  };
}

const defaults = {
  system: "Rooftop" as SystemType,
  areaWidth: 65000,
  areaHeight: 34000,
  moduleWidth: 2278,
  moduleHeight: 1134,
  gap: 20,
  rows: 4,
  cols: 8,
  watts: 580,
  tilt: 10,
  orientation: "landscape" as "landscape" | "portrait",
  setback: 300,
  obstacleWidth: 3000,
  obstacleHeight: 3000,
  moduleId: "",
};


function storageKey(userId: string, projectId: string | null) {
  return `${STORAGE_KEY}:${userId}:${projectId ?? "unassigned"}`;
}

function projectStorageKey(projectId: string | null) {
  return `${STORAGE_KEY}:project:${projectId ?? "unassigned"}`;
}

function countLayoutPanels(data: any): number {
  if (!data || typeof data !== "object") return 0;
  if (Array.isArray(data.panels) && data.panels.length > 0) return data.panels.length;
  if (Array.isArray(data.segments)) {
    return data.segments.reduce((acc: number, s: any) => acc + (Array.isArray(s?.panels) ? s.panels.length : 0), 0);
  }
  return 0;
}

function isLayoutRicher(candidate: any, baseline: any): boolean {
  if (!candidate || typeof candidate !== "object") return false;
  if (!baseline || typeof baseline !== "object") return true;

  const countC = countLayoutPanels(candidate);
  const countB = countLayoutPanels(baseline);

  if (countC > countB) return true;
  if (countC < countB) return false;

  if (candidate.backgroundImage && !baseline.backgroundImage) return true;
  if (!candidate.backgroundImage && baseline.backgroundImage) return false;

  const segsC = Array.isArray(candidate.segments) ? candidate.segments.length : 0;
  const segsB = Array.isArray(baseline.segments) ? baseline.segments.length : 0;
  if (segsC > segsB) return true;

  const overlaysC = Array.isArray(candidate.overlays) ? candidate.overlays.length : 0;
  const overlaysB = Array.isArray(baseline.overlays) ? baseline.overlays.length : 0;
  if (overlaysC > overlaysB) return true;

  return false;
}

const SEGMENT_PALETTE = ["#3b82f6", "#8b5cf6", "#f97316", "#10b981", "#f43f5e", "#06b6d4", "#eab308"];

/**
 * Insets a polygon (mm) by the setback. A side the setback uses up completely is dropped, so the
 * result never turns inside out; nothing left is an empty polygon.
 */
export function computeInsetPolygon(
  corners: Array<{ x: number; y: number }>,
  setback: number | number[]
): Array<{ x: number; y: number }> {
  if (!corners || corners.length < 3 || (Array.isArray(setback) ? setback.every((v) => v <= 0) : setback <= 0)) return corners;
  let area = 0;
  corners.forEach((p, i) => { const q = corners[(i + 1) % corners.length]; area += p.x * q.y - q.x * p.y; });
  const turn = area > 0 ? 1 : -1;
  // Each side as its first corner, direction and length.
  let sides = corners.flatMap((p, i) => {
    const q = corners[(i + 1) % corners.length], len = Math.hypot(q.x - p.x, q.y - p.y);
    return len === 0 ? [] : [{ p, dx: (q.x - p.x) / len, dy: (q.y - p.y) / len, len, in: Array.isArray(setback) ? setback[i] ?? 0 : setback }];
  });
  while (sides.length >= 3) {
    const moved = sides.map((s) => ({ ...s, x: s.p.x - s.in * turn * s.dy, y: s.p.y + s.in * turn * s.dx }));
    const points: Array<{ x: number; y: number }> = [];
    for (let i = 0; i < moved.length; i++) {
      const a = moved[(i - 1 + moved.length) % moved.length], b = moved[i], cross = a.dx * b.dy - a.dy * b.dx;
      if (Math.abs(cross) < 1e-6) {
        // Two sides facing each other with nothing between them: no room is left.
        if (a.dx * b.dx + a.dy * b.dy < 0) return [];
        // A point in the middle of a straight edge moves in with that edge.
        points.push({ x: b.x, y: b.y });
      } else {
        const t = ((b.x - a.x) * b.dy - (b.y - a.y) * b.dx) / cross;
        points.push({ x: a.x + t * a.dx, y: a.y + t * a.dy });
      }
    }
    // The side that ran out first has the smallest setback at which its length reached zero.
    let gone = -1, first = Infinity;
    sides.forEach((s, i) => {
      const a = points[i], b = points[(i + 1) % points.length], left = (b.x - a.x) * s.dx + (b.y - a.y) * s.dy;
      if (left < 0 && s.len / (s.len - left) < first) { gone = i; first = s.len / (s.len - left); }
    });
    if (gone < 0) return points.map((q) => ({ x: Math.round(q.x), y: Math.round(q.y) }));
    sides = sides.filter((_, i) => i !== gone);
  }
  return [];
}

function isPointInPolygon(
  x: number,
  y: number,
  poly: Array<{ x: number; y: number }>
): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x, yi = poly[i].y;
    const xj = poly[j].x, yj = poly[j].y;
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/** Tolerance (mm) for a module that fits the setback polygon exactly. */
const FIT_EPS_MM = 0.5;

export function isPanelInsidePolygon(
  p: Pick<Panel, "x" | "y" | "w" | "h">,
  poly: Array<{ x: number; y: number }>, e = FIT_EPS_MM,
): boolean {
  // A module that fits the inset polygon exactly has its corners ON the edge, where even-odd
  // ray casting is unreliable (float noise decides). Test the rectangle shrunk by FIT_EPS_MM so an
  // exact fit counts as inside; 0.5 mm is far below any real clearance.
  const corners = [
    { x: p.x + e, y: p.y + e },
    { x: p.x + p.w - e, y: p.y + e },
    { x: p.x + p.w - e, y: p.y + p.h - e },
    { x: p.x + e, y: p.y + p.h - e },
  ];
  if (!corners.every(c => isPointInPolygon(c.x, c.y, poly))) return false;
  // In a shape with a notch all four corners can be inside while an edge runs through the module.
  return poly.length <= 4 || !poly.some((a, i) => edgeCrosses(a, poly[(i + 1) % poly.length], corners[0], corners[2]));
}

/** Whether the line a-b runs through the inside of the box between two corners. */
function edgeCrosses(a: { x: number; y: number }, b: { x: number; y: number }, lo: { x: number; y: number }, hi: { x: number; y: number }): boolean {
  let t0 = 0, t1 = 1;
  for (const [p, q] of [[a.x - b.x, a.x - lo.x], [b.x - a.x, hi.x - a.x], [a.y - b.y, a.y - lo.y], [b.y - a.y, hi.y - a.y]]) {
    if (p === 0) { if (q <= 0) return false; continue; }
    const r = q / p;
    if (p < 0) t0 = Math.max(t0, r); else t1 = Math.min(t1, r);
  }
  return t0 < t1 - 1e-9;
}

/** Module ids, never the same twice: not between two roofs filled in the same moment, and above any made earlier. */
let lastPanelId = 0;
const newPanelId = (above = 0): number => (lastPanelId = Math.max(lastPanelId + 1, above + 1, Date.now()));

export function generatePanelsForSegment(
  seg: FieldSegment,
  obstacles: Obstacle[] = [],
  walkways: Walkway[] = [],
  guard: Guard = { clear: [] }
): Panel[] {
  const boundary = seg.polygon && seg.polygon.length >= 3 ? seg.polygon : [
    { x: 0, y: 0 },
    { x: 20000, y: 0 },
    { x: 20000, y: 10000 },
    { x: 0, y: 10000 },
  ];
  const rot = seg.rotation || 0;
  // Rows are laid level on a canvas that is turned back, then turned into place.
  const level = turnBack(boundary, rot), setbackPoly = withoutService(computeInsetPolygon(level, setbackOf(seg)), level, seg.service, rot);
  if (setbackPoly.length < 3) return [];

  const isLandscape = seg.orientation === "landscape";
  const modW = isLandscape ? Math.max(seg.moduleWidth, seg.moduleHeight) : Math.min(seg.moduleWidth, seg.moduleHeight);
  const modH = isLandscape ? Math.min(seg.moduleWidth, seg.moduleHeight) : Math.max(seg.moduleWidth, seg.moduleHeight);
  // Seen from above, a module on a slope takes less room than its own length.
  const seen = planScale(seg), planW = Math.round(modW * seen.x * 10) / 10, planH = Math.round(modH * seen.y * 10) / 10;

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const pt of setbackPoly) {
    if (pt.x < minX) minX = pt.x;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.y > maxY) maxY = pt.y;
  }

  const stepX = (modW + seg.gap) * seen.x;
  const stepY = (modH + seg.gap) * seen.y;
  const result: Panel[] = [];

  const collidesWithObsOrWalk = (p: { x: number; y: number; w: number; h: number }) => {
    for (const obs of obstacles) if (blocks(obs, p)) return true;
    for (const w of walkways) if (overlap(p, w)) return true;
    return false;
  };

  const off = offOf({ ...seg, panels: [] });
  const extra = seg.rowSpacing ? Math.max(0, seg.rowSpacing - seg.gap) : 0, perTable = Math.max(1, Math.round(seg.tableRows || 1));
  const path = seg.colSpacing ? Math.max(0, seg.colSpacing - seg.gap) : 0, perGroup = Math.max(1, Math.round(seg.groupCols || 1));
  // Corners are whole millimetres, so a slanted edge is never perfectly level after turning.
  const eps = rot ? 2 : FIT_EPS_MM;
  // A block of modules stops at the longest the rules allow, and a walkway of theirs follows.
  let blockY = minY, lastY = -Infinity;
  for (let y = minY, row = 1; y <= maxY - planH + eps; y += stepY + (row % perTable ? 0 : extra), row++) {
    if (guard.widthMm && y + planH - blockY > guard.widthMm + eps) blockY = y = Math.max(y, lastY + guard.pathMm!);
    if (y > maxY - planH + eps) break;
    lastY = y + planH;
    let blockX = minX, lastX = -Infinity;
    for (let x = minX, col = 1; x <= maxX - planW + eps; x += stepX + (col % perGroup ? 0 : path), col++) {
      if (guard.lengthMm && x + planW - blockX > guard.lengthMm + eps) blockX = x = Math.max(x, lastX + guard.pathMm!);
      if (x > maxX - planW + eps) break;
      lastX = x + planW;
      const flat: Panel = { id: newPanelId(), x, y, w: planW, h: planH, segmentId: seg.id };
      if (!isPanelInsidePolygon(flat, setbackPoly, eps)) continue;
      const candidate = placed(flat, rot);
      if (!collidesWithObsOrWalk(candidate) && !tooNear(candidate, guard.clear) && !off.some((o) => overlap(o, candidate, 2))) result.push(candidate);
    }
  }
  return result;
}

function loadSaved(userId: string, projectId: string | null): any {
  try {
    // 1. Try project-scoped shared key first
    if (projectId) {
      const projRaw = localStorage.getItem(projectStorageKey(projectId));
      if (projRaw) {
        const parsed = JSON.parse(projRaw);
        if (parsed?.settings || parsed?.segments || (Array.isArray(parsed?.panels) && parsed.panels.length > 0)) {
          return parsed;
        }
      }
    }
    // 2. Try current user scoped key
    const raw = localStorage.getItem(storageKey(userId, projectId));
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.settings || parsed?.segments || (Array.isArray(parsed?.panels) && parsed.panels.length > 0)) {
        return parsed;
      }
    }
    // 3. Scan localStorage for ANY user draft for this project
    if (projectId) {
      let richest: any = null;
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith(`${STORAGE_KEY}:`) && k.endsWith(`:${projectId}`)) {
          const itemRaw = localStorage.getItem(k);
          if (itemRaw) {
            try {
              const parsed = JSON.parse(itemRaw);
              if (isLayoutRicher(parsed, richest)) {
                richest = parsed;
              }
            } catch {}
          }
        }
      }
      if (richest) return richest;
    }
  } catch { /* ignore */ }
  const defaultData = getProjectDefaultLayout(projectId);
  if (defaultData) return defaultData as any;
  return null;
}

interface HistoryEntry extends Stepped {
  segments: FieldSegment[];
  obstacles: Obstacle[];
  walkways: Walkway[];
  roofLines: RoofLines;
  drawing: Drawing;
  overlays: Overlay[];
}

const NO_LINES: RoofLines = {};
const DRAG_SAVE_MS = 500;
/** What may be stored of an electrical setup whose inverter is only suggested: the settings people made themselves. */
const madeSettings = (c: ElectricalDesignConfig, own: ReadonlySet<string>): Partial<ElectricalDesignConfig> =>
  Object.fromEntries(Object.entries(c).filter(([k]) => own.has(k) && !/^(inverterId|inverterCount|moduleId|secondaryInverter)/.test(k)));

export default function PVLayout({
  lang,
  userId,
  projectId = null,
  projectName = null,
  projectType = null,
  place = null,
  onNavigateToReport, go, planScale,
}: {
  lang: Lang;
  userId: string;
  projectId?: string | null;
  projectName?: string | null;
  projectType?: SystemType | null;
  /** Where the project is, for a layout that has no point of its own yet. */
  place?: { lat: number; lng: number } | null;
  onNavigateToReport?: () => void;
  go?: (m: ModuleId) => void;
  /** The scale of the plan sheet, for the size of writing on the canvas. */
  planScale?: () => number | null;
}) {
  const saved = useMemo(() => loadSaved(userId, projectId), [userId, projectId]);
  useCatalogVersion();
  const isId = lang === "id";
  const [engineInputs, setEngineInputsState] = useState<EngineInputs>({ ...EMPTY_ENGINE_INPUTS, ...(saved?.engine_inputs ?? {}) });
  const engineInputsRef = useRef<EngineInputs>(engineInputs);
  const setEngineInputs = (next: EngineInputs) => {
    engineInputsRef.current = next;
    setEngineInputsState(next);
    saveDraftRef.current?.();
  };
  const saveDraftRef = useRef<(() => void) | null>(null);

  // Shared editing. `sharedDoc` is the stored document that the state of this same render came from;
  // it changes in the same batch as that state, so a save only sends what this person changed.
  const session = useLayoutSession(projectId);
  const [sharedDoc, setSharedDoc] = useState<Doc | null>(null);
  const canvasRef = useRef<SVGGElement>(null);
  const pointerFilter = useRef({ x: new OneEuro(), y: new OneEuro() });

    const [isSaving, setIsSaving] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [cloudSynced, setCloudSynced] = useState(false);
  const [lastSavedTime, setLastSavedTime] = useState<string>("");

  const normalizeSite = (raw: any): Site | null => {
    if (!raw || typeof raw !== "object") return null;
    const coordinates = siteCoords({ site: raw } as any, place as any) ?? undefined;
    return {
      ...raw,
      coordinates,
      address: raw.address || raw.name || projectName || "",
      polygonCorners: Array.isArray(raw.polygonCorners) && raw.polygonCorners.length >= 3
        ? raw.polygonCorners
        : [
            { x: 0, y: 0 },
            { x: 65000, y: 0 },
            { x: 65000, y: 34000 },
            { x: 0, y: 34000 },
          ],
    };
  };

  // Helper to apply loaded layout from server or local store
  const applyLayoutData = (data: any) => {
    if (!data || typeof data !== "object") return;
    // The stored layout replaces what this browser remembered. Merging would bring back values somebody removed, and save them again.
    engineInputsRef.current = { ...EMPTY_ENGINE_INPUTS, ...(data.engine_inputs ?? {}) };
    setEngineInputsState(engineInputsRef.current);
    setSettings({ ...defaults, ...(data.settings ?? {}), system: projectType ?? data.settings?.system ?? defaults.system });

    if (Array.isArray(data.segments) && data.segments.length > 0) {
      setSegments(data.segments);
      setActiveSegmentId((prev: string) => (data.segments.some((s: FieldSegment) => s.id === prev) ? prev : data.segments[0].id));
    } else if (Array.isArray(data.panels) && data.panels.length > 0) {
      const fallbackSeg: FieldSegment = {
        id: "seg-a",
        name: "Segment A",
        color: "#3b82f6",
        polygon: data.site?.polygonCorners ?? [
          { x: 0, y: 0 },
          { x: data.settings?.areaWidth ?? defaults.areaWidth, y: 0 },
          { x: data.settings?.areaWidth ?? defaults.areaWidth, y: data.settings?.areaHeight ?? defaults.areaHeight },
          { x: 0, y: data.settings?.areaHeight ?? defaults.areaHeight },
        ],
        orientation: (data.settings?.orientation ?? defaults.orientation) as "landscape" | "portrait",
        tilt: data.settings?.tilt ?? defaults.tilt,
        azimuth: data.settings?.azimuth ?? 0,
        gap: data.settings?.gap ?? defaults.gap,
        setback: data.settings?.setback ?? defaults.setback,
        moduleWatts: data.settings?.panelWatts ?? data.settings?.watts ?? defaults.watts,
        moduleWidth: data.settings?.panelWidth ?? data.settings?.moduleWidth ?? defaults.moduleWidth,
        moduleHeight: data.settings?.panelHeight ?? data.settings?.moduleHeight ?? defaults.moduleHeight,
        moduleId: data.settings?.moduleId,
        panels: data.panels,
        visible: true,
      };
      setSegments([fallbackSeg]);
      setActiveSegmentId("seg-a");
    }

    setWalkways(Array.isArray(data.walkways) ? data.walkways : []);
    setObstacles(Array.isArray(data.obstacles) ? data.obstacles : []);
    if (data.site) {
      const normalized = normalizeSite(data.site);
      if (normalized) setSite(normalized);
    }
    setBackgroundImage(typeof data.backgroundImage === "string" ? data.backgroundImage : "");
    if (typeof data.backgroundOpacity === "number") setBackgroundOpacity(data.backgroundOpacity);
    setOverlays((Array.isArray(data.overlays) ? data.overlays : []).map(normalizeOverlay).filter((o: Overlay | null): o is Overlay => !!o));
    if (data.layers) setLayers(prev => ({ ...prev, ...data.layers }));
    inverterChosen.current = !!data.electricalConfig?.inverterId;
    ownElectrical.current = new Set(Object.keys(data.electricalConfig ?? {}));
    setElectricalConfig(electricalOf(data));
  };

  // Remote Cloud Sync on Mount & Project Switch
  useEffect(() => {
    if (!projectId || !session) return;

    let isMounted = true;
    setIsSyncing(true);
    setSharedDoc(null);
    let stopListening = () => {};

    session.open().then(async (remoteLayout) => {
      if (!isMounted || !remoteLayout) return;
      setIsSyncing(false);
      setSharedDoc(remoteLayout);
      stopListening = session.onRemote(applyRemoteOps);

      const localCandidate = saved;

      if (remoteLayout && (Array.isArray(remoteLayout.segments) || Array.isArray(remoteLayout.panels))) {
        // PostgreSQL Cloud Server is always the single source of truth
        applyLayoutData(remoteLayout);
        setCloudSynced(true);
        if (remoteLayout.savedAt) setLastSavedTime(remoteLayout.savedAt);
        try {
          localStorage.setItem(storageKey(userId, projectId), JSON.stringify(remoteLayout));
          localStorage.setItem(projectStorageKey(projectId), JSON.stringify(remoteLayout));
        } catch {}
        if (readUi() === "v1") setNotice(isId ? "✅ Desain terbaru berhasil disinkronkan dari Cloud Server Sonus." : "Latest layout synced from Sonus Cloud Server.");
      } else if (localCandidate && isLayoutRicher(localCandidate, remoteLayout)) {
        // Only upload local draft if server has no layout yet
        setNotice(isId ? "🔄 Menyimpan draft lokal ke Cloud Server..." : "Uploading local draft to Cloud Server...");
        const { ops, done } = session.save(localCandidate, remoteLayout);
        setSharedDoc((prev) => applyOps(prev, ops));
        const ok = await done;
        if (ok && isMounted) {
          setCloudSynced(true);
          const nowStr = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
          setLastSavedTime(nowStr);
          setNotice(isId ? `✅ Desain berhasil disinkronkan ke Cloud Server (${nowStr})!` : `Design synced to Cloud Server (${nowStr})!`);
        }
      }
    }).catch(err => {
      console.warn("Could not sync remote layout:", err);
      if (isMounted) setIsSyncing(false);
    });

    return () => { isMounted = false; stopListening(); };
  }, [projectId, session]);

  /** Takes over what others changed and nothing else, so an unfinished drag here carries on. */
  const applyRemoteOps = (ops: Op[]) => {
    const has = (key: string) => ops.some((o) => o.p[0] === key);
    const part = <T,>(key: string, value: T): T => applyOps({ [key]: value }, ops.filter((o) => o.p[0] === key))[key];
    setSharedDoc((prev) => applyOps(prev, ops));
    if (has("segments")) setSegments((prev) => part("segments", prev));
    if (has("obstacles")) setObstacles((prev) => part("obstacles", prev));
    if (has("walkways")) setWalkways((prev) => part("walkways", prev));
    // Undo steps get the change too; otherwise undoing our own edit would also undo theirs.
    if (has("roofLines")) linesRef.current = part("roofLines", linesRef.current);
    // A variant switch replaces the drawing; earlier steps keep what they were. One somebody else made starts the steps afresh.
    if (has("variantId")) {
      const doc = session?.doc as any;
      if (!ownStep.current && doc) { setHistory([entryOf(doc)]); setHistoryIndex(0); }
    } else if (has("segments") || has("obstacles") || has("walkways") || has("roofLines") || has("overlays") || DRAW_KEYS.some(has)) {
      const here = variantKey(session?.doc as any);
      setHistory((prev) => prev.map((h) => ({
        ...h, obstacles: part("obstacles", h.obstacles),
        ...((h.variant ?? here) === here && { segments: part("segments", h.segments), walkways: part("walkways", h.walkways), roofLines: part("roofLines", h.roofLines) }),
        overlays: has("overlays") ? (part("overlays", h.overlays) as unknown[]).map(normalizeOverlay).filter((o): o is Overlay => !!o) : h.overlays,
        drawing: DRAW_KEYS.some(has) ? (Object.fromEntries(DRAW_KEYS.map((k) => [k, part(k, h.drawing[k])])) as unknown as Drawing) : h.drawing,
      })));
    }
    if (has("settings")) setSettings((prev: any) => part("settings", prev));
    if (has("electricalConfig")) {
      for (const o of ops) if (o.p[0] === "electricalConfig") {
        const now: Record<string, unknown> = o.p.length === 1 ? (o.v as any) ?? {} : { [o.p[1]]: o.v };
        for (const k of Object.keys(now)) ownElectrical.current.add(k);
        if ("inverterId" in now || o.p.length === 1) inverterChosen.current = !!now.inverterId;
      }
      // A variant without its own setting must not keep a half-empty one.
      setElectricalConfig((prev) => { const now = part("electricalConfig", prev); return { ...ELECTRICAL_DEFAULTS, ...now, inverterPins: now.inverterPins ?? [], mdpPin: now.mdpPin ?? null }; });
    }
    if (has("engine_inputs")) {
      engineInputsRef.current = part("engine_inputs", engineInputsRef.current);
      setEngineInputsState(engineInputsRef.current);
    }
    if (has("overlays")) setOverlays((prev) => (part("overlays", prev) as unknown[]).map(normalizeOverlay).filter((o): o is Overlay => !!o));
    for (const { p, v } of ops) {
      if (p[0] === "site") { const next = normalizeSite(v); if (next) setSite(next); }
      if (p[0] === "backgroundImage" && typeof v === "string") setBackgroundImage(v);
      if (p[0] === "backgroundOpacity" && typeof v === "number") setBackgroundOpacity(v);
    }
  };

  const handleManualSave = async () => {
    setIsSaving(true);
    const now = new Date();
    const timeStr = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    const ok = await saveDraft(segments, obstacles, walkways, site, backgroundImage, backgroundOpacity);
    setIsSaving(false);
    setLastSavedTime(timeStr);
    if (ok) {
      setCloudSynced(true);
      setNotice(isId ? `✅ Desain berhasil disimpan! Membuka Laporan Engineering...` : `Layout saved! Redirecting to Engineering Report...`);
    } else {
      setNotice(isId ? `💾 Desain tersimpan di komputer (${timeStr}). Membuka Laporan Engineering...` : `Saved locally (${timeStr}). Opening Engineering Report...`);
    }
    // Redirect into tab Laporan Engineering
    setTimeout(() => {
      if (onNavigateToReport) {
        onNavigateToReport();
      } else if (projectId) {
        window.location.href = `/design/${projectId}/report`;
      }
    }, 350);
  };

  const [settings, setSettings] = useState({
    ...defaults,
    system: projectType ?? defaults.system,
    ...(saved?.settings ?? {})
  });

  // Multi-segment state
  const initialSegments = useMemo<FieldSegment[]>(() => {
    if (saved?.segments && Array.isArray(saved.segments) && saved.segments.length > 0) {
      return saved.segments;
    }
    // If legacy panels exist without segments, create default Segment A
    if (saved?.panels && Array.isArray(saved.panels) && saved.panels.length > 0) {
      return [{
        id: "seg-a",
        name: "Segment A",
        color: "#3b82f6",
        polygon: saved?.site?.polygonCorners ?? [
          { x: 0, y: 0 },
          { x: saved.settings?.areaWidth ?? defaults.areaWidth, y: 0 },
          { x: saved.settings?.areaWidth ?? defaults.areaWidth, y: saved.settings?.areaHeight ?? defaults.areaHeight },
          { x: 0, y: saved.settings?.areaHeight ?? defaults.areaHeight },
        ],
        orientation: (saved.settings?.orientation ?? defaults.orientation) as "landscape" | "portrait",
        tilt: saved.settings?.tilt ?? defaults.tilt,
        azimuth: saved.settings?.azimuth ?? 0,
        gap: saved.settings?.gap ?? defaults.gap,
        setback: saved.settings?.setback ?? defaults.setback,
        moduleWatts: saved.settings?.panelWatts ?? saved.settings?.watts ?? defaults.watts,
        moduleWidth: saved.settings?.panelWidth ?? saved.settings?.moduleWidth ?? defaults.moduleWidth,
        moduleHeight: saved.settings?.panelHeight ?? saved.settings?.moduleHeight ?? defaults.moduleHeight,
        moduleId: saved.settings?.moduleId,
        panels: saved.panels,
        visible: true,
      }];
    }
    // Default 3 segments if fresh Mas Silueta project
    if (projectId === "proj-mas-silueta-224kwp" || projectId?.includes("mas-silueta")) {
      const defaultLayout = getProjectDefaultLayout(projectId) as any;
      if (defaultLayout?.segments) return defaultLayout.segments;
    }
    // Standard fresh single segment
    return [{
      id: "seg-a",
      name: "Segment A",
      color: "#3b82f6",
      polygon: [
        { x: 2000, y: 2000 },
        { x: (settings.areaWidth || defaults.areaWidth) - 2000, y: 2000 },
        { x: (settings.areaWidth || defaults.areaWidth) - 2000, y: (settings.areaHeight || defaults.areaHeight) - 2000 },
        { x: 2000, y: (settings.areaHeight || defaults.areaHeight) - 2000 },
      ],
      orientation: "landscape",
      tilt: 10,
      azimuth: 0,
      gap: 20,
      setback: 300,
      moduleWatts: 580,
      moduleWidth: 2278,
      moduleHeight: 1134,
      panels: [],
      visible: true,
    }];
  }, [saved, projectId, settings.areaWidth, settings.areaHeight]);

  const [segments, setSegments] = useState<FieldSegment[]>(initialSegments);
  const [activeSegmentId, setActiveSegmentId] = useState<string>(initialSegments[0]?.id || "seg-a");
  const [walkways, setWalkways] = useState<Walkway[]>(saved?.walkways ?? []);
  const [obstacles, setObstacles] = useState<Obstacle[]>(saved?.obstacles ?? []);
  const [backgroundImage, setBackgroundImage] = useState<string>(saved?.backgroundImage ?? "");
  const [backgroundOpacity, setBackgroundOpacity] = useState<number>(saved?.backgroundOpacity ?? 0.85);
  const [overlays, setOverlays] = useState<Overlay[]>(() =>
    Array.isArray(saved?.overlays) ? (saved.overlays as unknown[]).map((raw: unknown) => normalizeOverlay(raw)).filter((o: Overlay | null): o is Overlay => !!o) : []
  );
  // Live refs keep pointer-up persistence independent of the last pointer-move render (the segment
  // drag handler has a known stale-state issue; new keepout drags do not copy that pattern).
  const walkwaysRef = useRef<Walkway[]>(walkways);
  walkwaysRef.current = walkways;
  const obstaclesRef = useRef<Obstacle[]>(obstacles);
  obstaclesRef.current = obstacles;
  const [site, setSite] = useState<Site | null>(
    saved?.site
      ? normalizeSite(saved.site)
      : {
          coordinates: place ?? undefined,
          address: projectName || "",
          polygonCorners: [
            { x: 0, y: 0 },
            { x: 65000, y: 0 },
            { x: 65000, y: 34000 },
            { x: 0, y: 34000 },
          ],
        }
  );

  // UI state
  const STEP_SLUGS: Record<number, string> = { 1: "site", 2: "mechanical", 3: "keepouts", 4: "electrical", 5: "advanced" };
  const SLUG_TO_STEP: Record<string, number> = { site: 1, mechanical: 2, keepouts: 3, electrical: 4, advanced: 5 };
  const [activeStep, setActiveStep] = useState<number>(() => {
    try {
      const s = new URLSearchParams(window.location.search).get("step")?.toLowerCase() || "";
      if (s && SLUG_TO_STEP[s]) return SLUG_TO_STEP[s];
    } catch {}
    return 2;
  }); // 1: Site GIS, 2: Mechanical, 3: Keepouts, 4: Electrical, 5: Advanced

  useEffect(() => {
    try {
      const url = new URL(window.location.href);
      const slug = STEP_SLUGS[activeStep] || "mechanical";
      if (url.searchParams.get("step") !== slug) {
        url.searchParams.set("step", slug);
        window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
      }
    } catch {}
  }, [activeStep]);
  const [leftPanelOpen, setLeftPanelOpen] = useState<boolean>(true);
  const [rightPanelOpen, setRightPanelOpen] = useState<boolean>(true);
  const [electricalViewMode, setElectricalViewMode] = useState<"map" | "sld">("map");
  const [electricalConfig, setElectricalConfig] = useState<ElectricalDesignConfig>(() => electricalOf(saved));
  const suggestedConfig = useRef(electricalConfig);
  /** Whether a person picked the inverter. Comparing with the last suggestion is not enough: a save from an older render would then store the suggestion before it as a choice. */
  const inverterChosen = useRef(!!saved?.electricalConfig?.inverterId);
  /** Settings somebody made, such as a cable or a dragged pin. The rest is suggested. */
  const ownElectrical = useRef(new Set<string>(Object.keys(saved?.electricalConfig ?? {})));
  const changeElectrical = (patch: Partial<ElectricalDesignConfig>) => {
    for (const k of Object.keys(patch)) ownElectrical.current.add(k);
    if (patch.inverterId || patch.inverterCount || patch.secondaryInverterId) inverterChosen.current = true;
    setElectricalConfig((prev) => ({ ...prev, ...patch }));
  };
  const [draggingElecPin, setDraggingElecPin] = useState<{ kind: "inverter" | "mdp"; index?: number } | null>(null);
  const elecPinDragStartRef = useRef<{ mouseX: number; mouseY: number; initialX: number; initialY: number } | null>(null);
  const [activeLeftTab, setActiveLeftTab] = useState<"segment" | "module">("segment");
  const [toolMode, setToolMode] = useState<Tool>("select");
  const [isMapsModalOpen, setIsMapsModalOpen] = useState(false);
  const v2 = readUi() === "v2";
  const wrapRef = useRef<HTMLDivElement>(null);
  /** The segment as it was when a drag began, and whether its modules may be laid again while dragging. */
  const dragFrom = useRef<FieldSegment | null>(null);
  const liveFill = useRef(false);
  const [livePanels, setLivePanels] = useState<{ id: string; panels: Panel[] } | null>(null);
  const lastTool = useRef<Tool>("polygon");
  const clip = useRef<{ segment: FieldSegment } | { keepout: "walkway" | "obstacle"; rect: { x: number; y: number; w: number; h: number; label?: string; heightM?: number } } | { refs: DrawRef[] } | null>(null);
  const [menu, setMenu] = useState<CanvasTarget | null>(null);
  /** Kept in this tab so another page of the same PDF can be shown. */
  const draftFile = useRef(new Map<string, { file: File; page: number; pages: number; refs: File[] }>());
  /** The underlay the panel and the scale tool work on, and what the pointer does with it. */
  const [activeUnder, setActiveUnder] = useState<string | null>(null);
  const [seeThrough, setSeeThrough] = useSeeThrough();
  const [underMode, setUnderMode] = useState<"move" | "take" | "align" | null>(null);
  const [underBusy, setUnderBusy] = useState("");
  const [dxfReview, setDxfReview] = useState<Review | null>(null);
  const dxfInput = useRef<HTMLInputElement>(null), reloadInput = useRef<HTMLInputElement>(null), reloading = useRef("");
  const [notice, setNotice] = useState("");
  const imageInputRef = useRef<HTMLInputElement>(null);

  // Layers Visibility
  const [layers, setLayers] = useState<LayerState>({
    siteBoundary: true,
    fieldSegments: true,
    pvModules: true,
    keepouts: true,
    walkway: true,
    roofBuilding: true,
    satellite: true,
    equipment: true,
  });

  // Selection & drag state
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  /** How far the selected modules are being dragged, in mm. */
  const [moving, setMoving] = useState<Pt | null>(null);
  const justMoved = useRef(false);
  const picked = usePick(), dual = useDual().on;
  const pickModule = useCallback((id: number, add: boolean) => { if (!add && !justMoved.current) setPick({ kind: "module", id }); setSelectedIds((prev) => {
    // The click that ends a drag is not a choice.
    if (justMoved.current) return prev;
    if (!add) return new Set([id]);
    const next = new Set(prev);
    if (!next.delete(id)) next.add(id);
    return next;
  }); }, []);
  /** Segments picked together with Shift. They count as long as the segment in the inspector is one of them. */
  const [pickedSegments, setPickedSegments] = useState<ReadonlySet<string>>(new Set());
  const group = useMemo(() => { const g = segments.filter((s) => pickedSegments.has(s.id)).map((s) => s.id); return new Set(g.length > 1 && g.includes(activeSegmentId) ? g : []); }, [segments, pickedSegments, activeSegmentId]);
  const [typing, setTyping] = useState<boolean | string>(false);
  const [selectedKeepout, setSelectedKeepout] = useState<KeepoutRef | null>(null);
  const [draggingKeepout, setDraggingKeepout] = useState<KeepoutRef | null>(null);
  /** Where the select tool was pressed. It becomes a selection rectangle once the pointer has moved. */
  const pickFrom = useRef<{ clientX: number; clientY: number; x: number; y: number; /** The selected module that was pressed. */ grab?: number } | null>(null);
  const keepoutDragStartRef = useRef<{
    ref: KeepoutRef;
    mouseX: number;
    mouseY: number;
    initial: { x: number; y: number; w: number; h: number };
    moved: boolean;
  } | null>(null);

  // Dragging segments & corners state
  const [draggingSegmentId, setDraggingSegmentId] = useState<string | null>(null);
  const dragSegmentStartRef = useRef<{ mouseX: number; mouseY: number; initialPoly: Array<{ x: number; y: number }> }>({
    mouseX: 0,
    mouseY: 0,
    initialPoly: [],
  });
  const [draggingCorner, setDraggingCorner] = useState<{ segId: string; cornerIndex: number } | null>(null);
  const dragCornerStartRef = useRef<{ mouseX: number; mouseY: number; initialPt: { x: number; y: number } }>({
    mouseX: 0,
    mouseY: 0,
    initialPt: { x: 0, y: 0 },
  });
  const [drawingRect, setDrawingRect] = useState<{ startX: number; startY: number; currentX: number; currentY: number } | null>(null);
  const [drawingKind, setDrawingKind] = useState<"segment" | "keepout" | "walkway" | "pick" | null>(null);

  // Viewport Pan & Zoom
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const isPanningRef = useRef(false);
  const panStartRef = useRef({ x: 0, y: 0 });
  const isSpacePressedRef = useRef(false);
  const svgRef = useRef<SVGSVGElement>(null);

  // History for Undo/Redo
  const [history, setHistory] = useState<HistoryEntry[]>([{
    segments: initialSegments,
    obstacles: saved?.obstacles ?? [],
    walkways: saved?.walkways ?? [],
    roofLines: {},
    drawing: readDrawing(null),
    overlays,
  }]);
  const [historyIndex, setHistoryIndex] = useState(0);
  /** True while a change to the variants made here is being sent, so it is not mistaken for somebody else's. */
  const ownStep = useRef(false);
  const sendStep = (change: (d: any) => any) => { ownStep.current = true; void session?.patch(change); ownStep.current = false; };

  // Kept only in the shared document; the ref is what the next step of the history gets.
  const roofLines: RoofLines = (sharedDoc as any)?.roofLines ?? NO_LINES, linesRef = useRef(roofLines);
  linesRef.current = roofLines;
  /** false: the project has not arrived yet, or there is none to store in. */
  const saveLines = (next: RoofLines): boolean => {
    if (!session || !sharedDoc) { setNotice("Buka proyek yang tersimpan dulu untuk memakai perlengkapan atap."); return false; }
    const { ops } = session.save({ roofLines: next }, sharedDoc);
    linesRef.current = next;
    setSharedDoc((prev) => applyOps(prev, ops));
    return true;
  };
  const changeLines = (next: RoofLines) => { if (saveLines(next)) pushHistory(segments, obstacles, walkways); };
  const addLine = (kind: LineKind, points: Array<{ x: number; y: number }>) => {
    changeLines({ ...linesRef.current, [`${kind}-${Date.now()}`]: { kind, points: points.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) })) } });
    setNotice(`${LINE_KINDS[kind].label} ditambahkan.`);
  };
  const proposeKit = () => {
    if (new Set(shownLines.filter((l) => l.kind !== "fence").map((l) => l.kind)).size === 3) { setNotice("Tray, pipa dan tali pengaman sudah ada. Hapus dulu yang ingin diusulkan ulang."); return; }
    const t = Date.now(), as = (list: FieldSegment[]) => ({ settings, segments: list, site, roofLines: linesRef.current }) as any;
    // First the room for the lines, then the modules, as on a real roof.
    const needs = serviceNeeds(as(segments)), next = needs.size ? refit(segments.map((s) => (needs.has(s.id) ? { ...s, service: needs.get(s.id) } : s))) : segments;
    const made = proposeLines(as(next)), count = (list: FieldSegment[]) => list.reduce((n, s) => n + (s.visible === false ? 0 : s.panels.length), 0), before = count(segments), after = count(next);
    if (!made.length) { setNotice("Tidak ada tempat untuk jalur di sisi atas modul. Hapus baris modul paling atas, atau gambar jalurnya sendiri."); return; }
    if (!saveLines({ ...linesRef.current, ...Object.fromEntries(made.map((l, i): [string, RoofLine] => [`${l.kind}-${t + i}`, l])) })) return;
    store(next);
    setNotice(`${made.length} jalur diusulkan. ${after < before ? `Jalur servis ${SERVICE_MM / 1000} m disediakan, modul dari ${before} jadi ${after}. ` : ""}Cocokkan dengan atap.`);
  };
  const saveKit = (p: Partial<RoofKit>) => { void session?.patch((doc: any) => ({ ...doc, roofKit: { ...doc.roofKit, ...p } })).then((ok) => setNotice(ok ? "Tersimpan." : "Belum tersimpan. Mencoba lagi otomatis.")); };

  // The free drawing, also kept only in the shared document. The ref holds it until the document catches up.
  const storedDrawing = useMemo(() => readDrawing(sharedDoc), [(sharedDoc as any)?.drawObjects, (sharedDoc as any)?.drawLayers, (sharedDoc as any)?.drawBlocks, (sharedDoc as any)?.drawStyles]);
  const drawingRef = useRef(storedDrawing);
  drawingRef.current = storedDrawing;
  const saveDrawing = (next: Drawing): boolean => {
    if (!session || !sharedDoc) { setNotice("Buka proyek yang tersimpan dulu untuk menggambar."); return false; }
    const { ops } = session.save(next as any, sharedDoc);
    drawingRef.current = next;
    setSharedDoc((prev) => applyOps(prev, ops));
    return true;
  };

  // Undo starts at the stored layout, not at what was on screen before it arrived.
  const loaded = sharedDoc !== null;
  useEffect(() => {
    if (!loaded) return;
    setHistory([{ segments, obstacles, walkways, roofLines, drawing: storedDrawing, overlays, variant: variantKey(sharedDoc as any) }]);
    setHistoryIndex(0);
  }, [loaded]);

  const entryOf = (doc: any): HistoryEntry => ({
    segments: doc.segments ?? [], obstacles: doc.obstacles ?? [], walkways: doc.walkways ?? [], roofLines: doc.roofLines ?? NO_LINES, drawing: readDrawing(doc),
    overlays: overlaysRef.current, variant: variantKey(doc),
  });
  /** A switch, a new variant or a removal: one step of the history, taken back by `back`. */
  const variantStep = (change: (d: any) => any, back: (d: any) => any) => {
    if (!session?.doc) return;
    sendStep(change);
    const next = pushSnapshot(history, historyIndex, { ...entryOf(session.doc), step: { back, forth: change } });
    setHistory(next.entries); setHistoryIndex(next.index); setSelectedIds(new Set()); setSelectedKeepout(null);
  };

  /** What the next step of the history gets; a slider being dragged changes the list without one. */
  const overlaysRef = useRef(overlays), seenOverlays = useRef(overlays);
  if (seenOverlays.current !== overlays) overlaysRef.current = seenOverlays.current = overlays;

  const activeSegment = useMemo(() => {
    return segments.find(s => s.id === activeSegmentId) || segments[0] || null;
  }, [segments, activeSegmentId]);

  // Flattened panels for backwards compatibility & 3D Twin sync
  const allPanels = useMemo<Panel[]>(() => {
    return segments.filter(s => s.visible).flatMap(s => s.panels);
  }, [segments]);
  /** The same modules with their roof plane, for the strings. */
  const sidedPanels = useMemo(() => {
    const shown = segments.filter((s) => s.visible), sides = roofSides(shown);
    return shown.flatMap((s, i) => s.panels.map((p) => ({ ...p, side: sides[i] })));
  }, [segments]);

  // Aggregate Key Metrics
  const totalModul = allPanels.length;
  const totalCapacityKwp = useMemo(() => {
    return segments.filter(s => s.visible).reduce((sum, s) => {
      return sum + (s.panels.length * (s.moduleWatts || 580)) / 1000;
    }, 0);
  }, [segments]);

  const totalModuleArea = useMemo(() => {
    return segments.filter(s => s.visible).reduce((sum, s) => {
      const areaPerMod = ((s.moduleWidth || 2278) * (s.moduleHeight || 1134)) / 1e6;
      return sum + s.panels.length * areaPerMod;
    }, 0);
  }, [segments]);

  const totalRoofArea = useMemo(() => {
    return Math.max(1, (settings.areaWidth * settings.areaHeight) / 1e6);
  }, [settings.areaWidth, settings.areaHeight]);

  const areaUtilizationPct = useMemo(() => {
    return Math.min(100, (totalModuleArea / totalRoofArea) * 100);
  }, [totalModuleArea, totalRoofArea]);

  // Auto-save layout with LocalStorage + Server Cloud Persistence
  const saveDraft = async (
    nextSegments: FieldSegment[] = segments,
    nextObstacles: Obstacle[] = obstacles,
    nextWalkways: Walkway[] = walkways,
    nextSite: Site | null = site,
    nextBg: string = backgroundImage,
    nextBgOpacity: number = backgroundOpacity,
    nextOverlays: Overlay[] = overlays,
    nextSettings = settings
  ): Promise<boolean> => {
    const flattened = nextSegments.filter(s => s.visible).flatMap(s => s.panels);
    const nowStr = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    const payload = {
      projectId,
      settings: nextSettings,
      segments: nextSegments,
      walkways: nextWalkways,
      obstacles: nextObstacles,
      panels: flattened,
      site: nextSite,
      backgroundImage: nextBg,
      backgroundOpacity: nextBgOpacity,
      overlays: nextOverlays,
      layers,
      // The suggestion is not a choice: storing it would show it to everyone as the chosen inverter, and freeze it while the roof still changes.
      electricalConfig: inverterChosen.current ? electricalConfig : madeSettings(electricalConfig, ownElectrical.current),
      savedAt: nowStr,
      engine_inputs: engineInputsRef.current,
    };
    try {
      localStorage.setItem(storageKey(userId, projectId), JSON.stringify(payload));
      if (projectId) {
        localStorage.setItem(projectStorageKey(projectId), JSON.stringify(payload));
      }
    } catch { /* ignore storage error */ }
    if (projectId) {
      // Until the stored layout has arrived there is nothing to compare with, and saving could overwrite it.
      if (!session || !sharedDoc) return false;
      const { ops, done } = session.save(payload, sharedDoc);
      setSharedDoc((prev) => applyOps(prev, ops));
      const ok = await done;
      setCloudSynced(ok);
      return ok;
    }
    return true;
  };

  saveDraftRef.current = () => saveDraft();

  // A drag is stored while it is still going on, so others see it move and a crash loses at most the last moment.
  // It waits for the previous save, and longer on a large drawing, so the pointer never lags behind.
  const isDragging = !!(draggingSegmentId || draggingCorner || draggingKeepout || draggingElecPin);
  useEffect(() => {
    if (!isDragging) return;
    let timer = 0;
    const tick = () => {
      const t0 = performance.now();
      if (session?.state !== "saving") saveDraftRef.current?.();
      timer = window.setTimeout(tick, Math.max(DRAG_SAVE_MS, (performance.now() - t0) * 10));
    };
    timer = window.setTimeout(tick, DRAG_SAVE_MS);
    return () => window.clearTimeout(timer);
  }, [isDragging, session]);
  /** The system took the pointer away (a call, a gesture, a dialog): keep what is on screen. */
  const endDrag = () => {
    setDrawingRect(null);
    pickFrom.current = null;
    setMoving(null);
    isPanningRef.current = false;
    if (!isDragging) return;
    setDraggingSegmentId(null); setDraggingCorner(null); setDraggingKeepout(null); setDraggingElecPin(null);
    keepoutDragStartRef.current = null; elecPinDragStartRef.current = null;
    if (draggingSegmentId || draggingCorner) { settleDrag(); return; }
    if (draggingKeepout) { settleKeepouts(obstacles, walkways); return; }
    pushHistory(segments, obstacles, walkways);
    void saveDraft();
  };


  /** `merge` replaces the last step, so one command is one step of undo. */
  const pushHistory = (nextSegs: FieldSegment[], nextObs: Obstacle[], nextWalks: Walkway[], merge = false) => {
    const nextEntry: HistoryEntry = { segments: nextSegs, obstacles: nextObs, walkways: nextWalks, roofLines: linesRef.current, drawing: drawingRef.current, overlays: overlaysRef.current, variant: variantKey(sharedDoc as any) };
    const next = pushSnapshot(history, merge && historyIndex > 0 && !history[historyIndex]?.step ? historyIndex - 1 : historyIndex, nextEntry);
    setHistory(next.entries);
    setHistoryIndex(next.index);
  };

  const restoreHistoryEntry = (target: HistoryEntry) => {
    setSegments(target.segments);
    setObstacles(target.obstacles);
    setWalkways(target.walkways);
    if (target.roofLines !== linesRef.current) saveLines(target.roofLines);
    if (target.drawing !== drawingRef.current) saveDrawing(target.drawing);
    setSelectedKeepout((prev) => {
      if (!prev) return null;
      const exists = prev.kind === "walkway"
        ? target.walkways.some((w) => w.id === prev.id)
        : target.obstacles.some((o) => o.id === prev.id);
      return exists ? prev : null;
    });
    const under = v2 ? target.overlays : overlaysRef.current;
    if (under !== overlaysRef.current) { overlaysRef.current = under; setOverlays(under); }
    saveDraft(target.segments, target.obstacles, target.walkways, site, backgroundImage, backgroundOpacity, under);
  };

  const handleUndo = () => {
    const to = undoAt(history, historyIndex);
    if (!to) return;
    if (to.change) sendStep(to.change); else restoreHistoryEntry(to.restore!);
    setHistoryIndex(to.index);
  };

  const handleRedo = () => {
    const to = redoAt(history, historyIndex);
    if (!to) return;
    if (to.change) sendStep(to.change); else restoreHistoryEntry(to.restore!);
    setHistoryIndex(to.index);
  };

  // --- Drawing, v2 -------------------------------------------------------------------------------
  const starter = v2 && isStarter(segments);
  const draft = overlays.find((o) => o.id === activeUnder) ?? [...overlays].reverse().find((o) => o.id.startsWith("draft-")) ?? null;
  const pickTool = (t: Tool) => {
    setUnderMode(null);
    if (t !== "select" && t !== "pan" && t !== "scale" && t !== "place") lastTool.current = t;
    if (t === "skylight" || t in LINE_KINDS) setActiveStep(6);
    if (t === "polygon" || t === "rectangle") setActiveStep(2);
    if (t === "keepout" || t === "walkway") setActiveStep(3);
    if (t !== "select" && t !== "pan") setMapFields(true);
    if (t !== "pan") setSelectedIds(new Set());
    setMenu(null);
    setToolMode(t);
  };
  /** Corners a new point can land on. */
  const cornersOf = (except: string | null): Pt[] => [
    ...(starter ? [] : segments.filter((s) => s.visible && s.id !== except).flatMap((s) => s.polygon)),
    ...[...obstacles, ...walkways].filter((o) => o.visible !== false).flatMap((o) => rectOf({ x: o.x, y: o.y }, { x: o.x + o.w, y: o.y + o.h })),
    ...overlays.flatMap(draftCorners),
    // Free drawing is something to aim at too.
    ...drawTargets,
  ];
  const midsOf = (): Pt[] => [
    ...(starter ? [] : segments.filter((s) => s.visible).flatMap((s) => middles(s.polygon))),
    ...[...obstacles, ...walkways].filter((o) => o.visible !== false).flatMap((o) => middles(rectOf({ x: o.x, y: o.y }, { x: o.x + o.w, y: o.y + o.h }))),
  ];
  /** The project's rules on edges, skylights, the hatch and fire walls bind while modules are placed, not afterwards. */
  const guardFor = (seg: { id: string; polygon: Pt[] }, list: Obstacle[]) => guardOf({ ...(sharedDoc as any), segments: [...segments.filter((s) => s.id !== seg.id), { ...segments.find((s) => s.id === seg.id), ...seg }], obstacles: list }, seg.id);
  const generate = (seg: FieldSegment, o: Obstacle[] = [], w: Walkway[] = []) => generatePanelsForSegment(seg, o, w, guardFor(seg, o));
  const keepClear = { obstacles, walkways, guard: (seg: FieldSegment) => guardFor(seg, obstacles) };
  /** Modules follow the segments that changed. */
  const refit = (next: FieldSegment[], now: { obstacles: Obstacle[]; walkways: Walkway[] } = keepClear): FieldSegment[] => {
    if (!v2) return next;
    const was = history[historyIndex] ?? now, kept: string[] = [];
    const out = next.map((s) => {
      const before = segments.find((x) => x.id === s.id);
      if (!before || (before === s && was.obstacles === now.obstacles && was.walkways === now.walkways)) return s;
      const r = follow(before, s, segments, was, now, generate);
      if (r.kept) kept.push(shortName(s.name));
      return r.segment;
    });
    if (kept.length) setNotice(`Modul di ${kept.join(", ")} pernah diedit satu per satu, jadi tidak diisi ulang otomatis.`);
    return renumber(out);
  };
  const store = (next: FieldSegment[]) => { setSegments(next); pushHistory(next, obstacles, walkways); void saveDraft(next); };
  /** Stores a change to single modules, or says why it is not possible. */
  const applyEdit = (e: Edit, done = "") => {
    if ("why" in e) { setNotice(`Tidak bisa ditaruh di situ. ${e.why}`); return; }
    store(e.segments); setSelectedIds(new Set(e.ids)); setNotice(done);
  };
  const settleKeepouts = (o: Obstacle[], w: Walkway[]) => {
    const next = refit(segments, { obstacles: o, walkways: w });
    if (next !== segments) setSegments(next);
    pushHistory(next, o, w);
    void saveDraft(next, o, w);
  };
  const beginCornerDrag = (seg: FieldSegment) => {
    dragFrom.current = seg;
    liveFill.current = v2 && seg.panels.length > 0 && seg.panels.length < 4000 && isUntouched(seg, segments, keepClear, generate);
  };
  const settleDrag = () => {
    const from = dragFrom.current;
    dragFrom.current = null;
    setLivePanels(null);
    if (!v2 || !from) { void saveDraft(segments, obstacles, walkways); pushHistory(segments, obstacles, walkways); return; }
    const now = segments.find((s) => s.id === from.id);
    if (!now) return;
    const polygon = tidy(now.polygon), why = badArea(polygon);
    if (why) { setNotice(why); setSegments(segments.map((s) => (s.id === from.id ? { ...s, polygon: from.polygon } : s))); void saveDraft(segments.map((s) => (s.id === from.id ? { ...s, polygon: from.polygon } : s))); return; }
    if (polygon.length === from.polygon.length && polygon.every((p, i) => p.x === from.polygon[i].x && p.y === from.polygon[i].y)) { setSegments(segments.map((s) => (s.id === from.id ? { ...s, polygon: from.polygon } : s))); return; }
    const r = follow(from, { ...now, polygon }, segments, keepClear, keepClear, generate);
    if (r.kept) setNotice(`Modul di ${shortName(now.name)} pernah diedit satu per satu, jadi tidak diisi ulang otomatis.`);
    store(renumber(segments.map((s) => (s.id === from.id ? r.segment : s))));
  };
  const reshape = (seg: FieldSegment, polygon: Pt[]) => {
    const p = tidy(polygon), why = badArea(p);
    if (why) { setNotice(why); return; }
    store(refit(segments.map((s) => (s.id === seg.id ? { ...s, polygon: p } : s))));
  };
  /** On a roof, modules are drawn as they look from above. Ground tables keep their real size; their drawings count on it. */
  const seenFromAbove = (s: FieldSegment): FieldSegment => ({ ...s, slopeNorth: settings.system === "Ground-mounted" ? undefined : site?.rotationDeg || 0 });
  const middleOf = (p: Pt[]): Pt => ({ x: p.reduce((n, q) => n + q.x, 0) / p.length, y: p.reduce((n, q) => n + q.y, 0) / p.length });
  /** A new segment full of modules, with the settings of the segment worked on last. */
  const areaFrom = (polygon: Pt[], rest: FieldSegment[], keep: { obstacles: Obstacle[]; walkways: Walkway[] }) => {
    const base = activeSegment ?? segments[0];
    const seg: FieldSegment = seenFromAbove({ ...base, id: `seg-${Date.now()}-${rest.length}`, name: nextName(rest.map((s) => s.name)), color: SEGMENT_PALETTE[rest.length % SEGMENT_PALETTE.length], polygon, rotation: undefined, maxKwp: undefined, panels: [], visible: true });
    const lay = (s: FieldSegment) => fill(s, rest, keep, generate);
    // Tables on the ground face the sun, whatever the plot looks like.
    return settings.system === "Ground-mounted" ? { segment: { ...seg, panels: lay(seg) }, before: 0 } : bestRows(seg, north, lay);
  };
  /** A drawn outline becomes a segment. */
  const addArea = (polygon: Pt[]) => {
    const rest = starter ? [] : segments;
    const rows = areaFrom(polygon, rest, keepClear), seg = rows.segment, more = seg.rotation ? seg.panels.length - rows.before : 0;
    const alone = rest.length ? generate(seg, obstacles, walkways).length : seg.panels.length;
    const under = alone > seg.panels.length ? rest.filter((o) => o.visible !== false && o.panels.some((p) => covers(p, middleOf(polygon)) || polygon.some((q) => covers(p, q)) || isPointInPolygon(p.x + p.w / 2, p.y + p.h / 2, polygon))).map((o) => shortName(o.name)) : [];
    if (alone && !seg.panels.length) { setNotice(`Area ini sudah terisi modul ${under.join(", ") || "segmen lain"}, jadi tidak ditambahkan.`); return; }
    store(renumber([...rest, seg]));
    setActiveSegmentId(seg.id);
    setSelectedKeepout(null);
    setActiveStep(2);
    setToolMode("select");
    setNotice(seg.panels.length ? `${seg.panels.length.toLocaleString("id-ID")} modul di ${seg.name}.${seg.rotation ? ` Baris sejajar sisi atap${more > 0 ? `, ${more.toLocaleString("id-ID")} modul lebih banyak daripada baris lurus` : ""}.` : ""}${under.length ? ` Bagian yang sudah dipakai ${under.join(", ")} dilewati.` : ""}` : `${seg.name} terlalu sempit untuk modul ini.`);
  };
  const north = site?.rotationDeg || 0;
  // Free drawing ------------------------------------------------------------------------------
  const commitDraw = (c: DrawChange, merge: boolean): boolean => {
    const nextDrawing = patchDrawing(drawingRef.current, c);
    if (nextDrawing !== drawingRef.current && !saveDrawing(nextDrawing)) return false;
    // With nothing left of the roof, the empty starter segment comes back.
    const segs = c.segments && (c.segments.length ? c.segments : starter ? undefined : [{ ...segments[0], id: "seg-a", name: "Segment A", panels: [], polygon: starterPolygon(settings.areaWidth, settings.areaHeight) }]);
    const nextSegs = segs ?? segments, nextObs = c.obstacles ?? obstacles, nextWalks = c.walkways ?? walkways;
    if (segs) { setSegments(segs); if (!segs.some((s) => s.id === activeSegmentId)) setActiveSegmentId(segs[0].id); }
    if (c.obstacles) setObstacles(c.obstacles);
    if (c.walkways) setWalkways(c.walkways);
    pushHistory(nextSegs, nextObs, nextWalks, merge);
    if (segs || c.obstacles || c.walkways) void saveDraft(nextSegs, nextObs, nextWalks);
    return true;
  };
  const drawWorld = useMemo(() => ({ ...storedDrawing, segments: starter ? [] : segments, obstacles, walkways, modules: layers.pvModules ? allPanels : [], north }), [storedDrawing, starter, segments, obstacles, walkways, allPanels, layers.pvModules, north]);
  const drawTargets = useMemo(() => drawn(drawWorld).flatMap((o): Pt[] => (o.t === "line" ? o.pts : o.t === "circle" ? [o.c] : [])), [storedDrawing]);
  const zoomTo = useRef<(a: { x: number; y: number }, b: { x: number; y: number }) => void>(() => {});
  const { geoms, loading: geomsLoading, failed: geomsFailed } = useGeoms(projectId ?? undefined, overlays);
  const underItems = useMemo(() => overlays.map((o) => ({ o, g: geoms.get(o.id) })), [overlays, geoms]);
  const placedUnder = useMemo(() => underItems.filter((u): u is Placed => !!u.g), [underItems]);
  const under = useMemo(() => (v2 && placedUnder.length ? underOf(placedUnder) : undefined), [placedUnder]);
  const draftUnder = useMemo(() => { const u = placedUnder.filter((p) => p.o.id === draft?.id); return u.length ? underOf(u) : undefined; }, [placedUnder, draft?.id]);
  useEffect(() => { if (toolMode !== "select" || activeStep !== 1) setUnderMode(null); }, [toolMode, activeStep]);
  const draw = useDraw({
    under,
    zoomTo: (a, b) => zoomTo.current(a, b),
    world: drawWorld, generate: generate, otherTool: toolMode !== "select" && toolMode !== "pan",
    outer: [...(selectedKeepout ? [{ k: selectedKeepout.kind === "obstacle" ? "b" : "w", id: String(selectedKeepout.id) } as DrawRef] : []), ...[...group].map((id): DrawRef => ({ k: "s", id }))],
    picked: selectedIds.size, commit: commitDraw, notify: setNotice,
    pickModules: (ids) => setSelectedIds(new Set(ids)), repeatTool: () => pickTool(lastTool.current), open: () => setActiveStep(7),
    planScale,
    sheet: { paper: (sharedDoc as any)?.paper, scale: Number((sharedDoc as any)?.settings?.sheetScales?.layout) || undefined },
    quiet: () => { setToolMode("select"); setSelectedIds(new Set()); setSelectedKeepout(null); setPickedSegments(new Set()); setMenu(null); },
  });
  /** Rows run along one edge of the roof and face across it, on the side nearest to the azimuth so far. */
  const alignTo = (seg: FieldSegment, edge: number) => {
    const { rotation, azimuth } = rowsAlong(lineOf(seg.polygon[edge], seg.polygon[(edge + 1) % seg.polygon.length]), seg.azimuth, north);
    const next = refit(segments.map((s) => (s.id === seg.id ? { ...s, rotation: rotation || undefined, azimuth } : s))), now = next.find((s) => s.id === seg.id)!;
    store(next);
    // A segment edited by hand keeps its modules, and refit has said so.
    if (!now.panels.length || (now.panels[0].rot ?? 0) === rotation) setNotice(`Baris sejajar tepi, menghadap ${azimuth.toLocaleString("id-ID")}°. ${now.panels.length ? `${now.panels.length.toLocaleString("id-ID")} modul.` : "Isi segmen dengan modul untuk melihatnya."}`);
  };
  /** The same choice for a segment that already exists. Modules somebody placed by hand stay as they are. */
  const alignBest = (seg: FieldSegment) => {
    const lay = (s: FieldSegment) => fill(s, segments, keepClear, generate);
    if (seg.panels.length && !isUntouched(seg, segments, keepClear, generate)) { setNotice(`Modul di ${shortName(seg.name)} pernah diedit satu per satu, jadi arah barisnya tidak diubah.`); return; }
    const { segment, before } = bestRows(seg, north, lay), more = segment.panels.length - before;
    if (segment.rotation === seg.rotation) { setNotice(`Baris sudah sejajar sisi atap, ${before.toLocaleString("id-ID")} modul.`); return; }
    store(renumber(segments.map((s) => (s.id === seg.id ? segment : s))));
    setNotice(`Baris sejajar sisi atap, menghadap ${segment.azimuth.toLocaleString("id-ID")}°. ${segment.panels.length.toLocaleString("id-ID")} modul, ${more === 0 ? "sama banyak" : `${Math.abs(more).toLocaleString("id-ID")} ${more > 0 ? "lebih banyak" : "lebih sedikit"}`}.`);
  };
  const shade = useMemo(() => {
    if (!v2 || !activeSegment?.panels.length || !site?.coordinates || draggingKeepout || draggingSegmentId || draggingCorner) return undefined;
    const ground = settings.system === "Ground-mounted", here = { segments, obstacles, settings, site } as any;
    const { missing, obstacles: high } = shadeSources(here, ground);
    if (!missing.length && !canShade(here, ground, high)) return undefined;
    return { missing, lost: missing.length ? [] : moduleLoss(here, ground, activeSegment.panels, high, site.coordinates.lat, north) };
  }, [v2, segments, activeSegment?.id, obstacles, settings, site, north, draggingKeepout, draggingSegmentId, draggingCorner]);
  const [shadeLimit, setShadeLimit] = useState(5);
  // The whole roof at once, only while the map is open; dragging keeps the last picture away instead of showing a wrong one.
  const [map, setMap] = useState<MapKind | null>(takeMap), sunMap = map === "sun";
  // While a map is on the inspector shows it, unless somebody asked for the object's own fields.
  const [mapFields, setMapFields] = useState(false);
  useEffect(() => {
    const on = (e: Event) => { setMap((e as CustomEvent<MapKind>).detail); setMapFields(false); }, fields = () => setMapFields(true);
    window.addEventListener("s2-map", on); window.addEventListener("s2-fields", fields);
    return () => { window.removeEventListener("s2-map", on); window.removeEventListener("s2-fields", fields); };
  }, []);
  const [mapCheck, setMapCheck] = useState<CheckKind | null>(null);
  const sunlit = useMemo<Sunlit | null>(() => {
    if (!sunMap || !site?.coordinates || draggingKeepout || draggingSegmentId || draggingCorner) return null;
    const ground = settings.system === "Ground-mounted", here = { segments, obstacles, settings, site } as any, panels = segments.filter((s) => s.visible !== false).flatMap((s) => s.panels);
    if (!panels.length) return null;
    const { missing, obstacles: high } = shadeSources(here, ground);
    return { panels, missing, lost: missing.length ? [] : moduleLoss(here, ground, panels, high, site.coordinates.lat, north) };
  }, [sunMap, segments, obstacles, settings, site, north, draggingKeepout, draggingSegmentId, draggingCorner]);
  const busy = !!(draggingKeepout || draggingSegmentId || draggingCorner);
  // The maps read the very document the other screens read, with what is being edited here on top.
  const mapDoc = useMemo(() => (!map || sunMap || busy ? null : ({ ...(sharedDoc as any), segments, obstacles, walkways, roofLines, site, settings: { ...settings, ...(sharedDoc as any)?.settings } } as SavedLayout)), [map, busy, sharedDoc, segments, obstacles, walkways, roofLines, site, settings]);
  const mapProject = projectId ? ({ id: projectId, name: projectName ?? "Proyek", type: settings.system, ...place } as any) : null;
  const mapDesign = useMemo(() => (mapDoc ? deriveDesign(mapDoc, mapProject) : null), [mapDoc]);
  const [trySpeed, setTrySpeed] = useState<number | null>(null), shownSpeed = useDeferredValue(trySpeed);
  const held = useMemo(() => (map === "strength" && mapDoc ? strength(mapDesign!, mapDoc, shownSpeed ?? undefined) : null), [map, mapDoc, mapDesign, shownSpeed]);
  const shown = useMemo(() => held && onlyCheck(held, mapCheck), [held, mapCheck]);
  const fire = useMemo(() => {
    if (map !== "fire" || !mapDoc) return null;
    return { findings: fireReport(mapDoc, mapDesign!, fireExtra(mapDesign!, planOf(mapDesign!, mapDoc))), clear: clearances(mapDoc) };
  }, [map, mapDoc, mapDesign]);
  const jump = (j: Jump) => {
    if (j.to === "layout") { setActiveStep(6); setMapFields(true); } else go?.(j.to);
    if (j.at) void reveal(j);
  };
  const roof = useRoofChecks({ ...sharedDoc, segments, obstacles, walkways, roofLines, settings, site } as any, !!(draggingKeepout || draggingSegmentId || draggingCorner));
  /** Modules over the limit go. Under a power limit, sunnier places elsewhere on the segment take over. */
  const trimShade = (percent: number) => {
    if (!activeSegment || !shade || !site?.coordinates) return;
    const k = keepClear, whole = activeSegment.maxKwp && isUntouched(activeSegment, segments, k, generate) ? fill({ ...activeSegment, maxKwp: undefined }, segments, k, generate) : null;
    const from = whole ?? activeSegment.panels;
    // The shaded ones stay on the drawing, switched off; under a power limit a sunnier place can take over.
    const dark = new Set(activeSegment.panels.filter((_, i) => shade.lost[i] * 100 > percent).map((p) => p.id));
    let [cut] = omitModules([activeSegment], dark);
    if (whole) {
      const ground = settings.system === "Ground-mounted", more = fill(cut, segments, k, generate), here = { segments: segments.map((s) => (s.id === cut.id ? { ...cut, panels: more } : s)), obstacles, settings, site } as any;
      const lost = moduleLoss(here, ground, more, shadeSources(here, ground).obstacles, site.coordinates.lat, north);
      cut = { ...cut, panels: more.filter((_, i) => lost[i] * 100 <= percent).slice(0, roomFor(activeSegment)) };
    }
    store(renumber(segments.map((s) => (s.id === activeSegment.id ? cut : s))));
    setNotice(`${dark.size.toLocaleString("id-ID")} modul dimatikan karena bayangan.`);
  };
  const pickSegment = (id: string, add: boolean) => {
    const next = new Set(group.size ? group : activeSegment ? [activeSegment.id] : []);
    if (!add) { setPickedSegments(new Set()); setActiveSegmentId(id); return; }
    if (next.has(id) && next.size > 1) { next.delete(id); if (activeSegmentId === id) setActiveSegmentId([...next][0]); } else { next.add(id); setActiveSegmentId(id); }
    setPickedSegments(next.size > 1 ? next : new Set());
  };
  const removeSegments = (ids: string[]) => {
    setPickedSegments(new Set());
    const left = segments.filter((s) => !ids.includes(s.id));
    if (left.length === segments.length) return;
    if (!left.length) { store([{ ...segments[0], id: "seg-a", name: "Segment A", panels: [], polygon: starterPolygon(settings.areaWidth, settings.areaHeight) }]); setActiveSegmentId("seg-a"); }
    else { store(refit(left)); setActiveSegmentId(left[0].id); }
    setNotice(`${ids.length} segmen dihapus. Ctrl+Z mengembalikannya.`);
  };
  /** Keeps them on the drawing but out of every count. */
  const omitPicked = (ids: ReadonlySet<number> = selectedIds) => {
    if (!ids.size) return;
    store(omitModules(segments, ids)); setSelectedIds(new Set());
    setNotice(`${ids.size.toLocaleString("id-ID")} modul dimatikan. Tetap tergambar, tidak dihitung.`);
  };
  /** The segments a command works on. */
  const chosen = (): FieldSegment[] => (starter ? [] : group.size ? segments.filter((s) => group.has(s.id)) : activeSegment ? [activeSegment] : []);
  const commands = (): Command[] => {
    const none = "Belum ada segmen. Gambar dulu dengan PL atau REC.", tool = (label: string, t: Tool, ...names: string[]): Command => ({ label, names, run: () => pickTool(t) });
    const set = (label: string, key: "tilt" | "azimuth", least: number, most: number, takes: string, ...names: string[]): Command => ({ label, names, takes, run: (rest) => {
      const v = oneNumber(rest), list = chosen();
      if (!list.length) return none;
      if (v === null || v < least || v > most) return `Tulis angka ${least} sampai ${most}.`;
      store(refit(segments.map((s) => (list.includes(s) ? { ...s, [key]: v } : s))));
    } });
    return [
      tool("Gambar area", "polygon", "pl", "l", "pline", "line", "area"), tool("Gambar kotak", "rectangle", "rec", "rectang", "kotak"),
      tool("Penghalang", "keepout", "obs", "penghalang"), tool("Jalur jalan", "walkway", "jalan"), tool("Ukur jarak", "measure", "di", "dist", "ukur"),
      { label: "Geser yang dipilih", names: ["m", "move", "geser"], takes: "2,5 0", run: (rest) => {
        const d = displacement(rest);
        if (!d) return "Tulis jarak ke kanan dan ke atas dalam meter, misalnya M 2,5 0, atau panjang<sudut: M 2,5<90.";
        if (selectedIds.size) { applyEdit(moveModules(segments, selectedIds, d, keepClear)); return; }
        const list = chosen();
        if (!list.length) return none;
        store(moveTogether(segments, new Set(list.map((s) => s.id)), d, keepClear, generate));
      } },
      { label: "Salin", names: ["co", "copy", "cp", "salin"], run: () => { if (!selectedKeepout && starter) return none; copyPicked(); } },
      { label: "Hapus yang dipilih", names: ["e", "erase", "del", "hapus"], run: () => {
        if (selectedIds.size) deleteSelected(); else if (selectedKeepout) deleteKeepout(selectedKeepout); else if (chosen().length) removeSegments(chosen().map((s) => s.id)); else return none;
      } },
      set("Kemiringan segmen", "tilt", 0, 60, "10", "tilt", "miring"), set("Azimut segmen", "azimuth", 0, 360, "180", "az", "azimut"),
      { label: "Isi dengan modul", names: ["h", "hatch", "isi"], run: () => { const list = chosen(); if (!list.length) return none; fillSegments(list); } },
      { label: "Sejajarkan modul ke sisi atap", names: ["al", "align", "sejajar"], run: () => { const list = chosen(); if (!list.length) return none; if (list.length > 1) return "Pilih satu segmen saja."; alignBest(list[0]); } },
      { label: "Masukkan DXF yang sudah diedit, lihat perubahannya", names: ["dxfin", "masukkandxf", "compare"], run: () => dxfInput.current?.click() },
      ...(draft ? [{ label: "Muat ulang gambar acuan (XREF reload)", names: ["reload", "muatulang"], run: () => reloadUnder(draft.id) },
        { label: "Lepas gambar acuan (XREF detach)", names: ["detach", "lepas"], run: () => { if (draft.locked) return "Gambar acuan ini terkunci."; removeUnder(draft); } }] : []),
      { label: "Gambar acuan: tambah dan atur (XREF)", names: ["xr", "xref", "xa", "xattach", "acuan"], run: () => { pickTool("select"); setActiveStep(1); } },
      ...(draft ? [tool("Atur skala gambar acuan", "scale", "sc", "scale", "skala"),
        { label: "Ambil garis gambar acuan ke gambar", names: ["ambil", "pdfimport"], run: () => startUnder(draft.id, "take") },
        { label: "Luruskan gambar acuan 2 titik", names: ["luruskanacuan", "alignref"], run: () => { if (draft.locked) return "Gambar acuan ini terkunci."; startUnder(draft.id, "align"); } },
        { label: "Pindahkan gambar acuan", names: ["pindahacuan"], run: () => { if (draft.locked) return "Gambar acuan ini terkunci."; startUnder(draft.id, "move"); } }] : []),
      ...(Object.keys(LINE_KINDS) as Array<keyof typeof LINE_KINDS>).map((k) => tool(LINE_KINDS[k].label, k, k)),
      ...(session ? [{ label: "Varian layout baru (new variant)", names: ["varian", "variant"], run: () => { const from = (session.doc as any)?.variantId ?? "v0", id = Date.now(); variantStep((d) => addVariant(d, id), (d) => removeVariant(switchVariant(d, from), `v${id}`)); setNotice("Varian baru dibuat. Ganti di tab kiri atas."); } }] : []),
      { label: "Periksa jalur, pemberat, tangga (walkway rule, ballast, ladder)", names: ["aturan", "pemberat", "ballast", "tangga", "ladder"], run: () => { pickTool("select"); setActiveStep(6); } },
      { label: "Matikan modul terpilih (omit)", names: ["matikan", "omit"], run: () => { if (!selectedIds.size) return "Pilih modulnya dulu di gambar."; omitPicked(); } },
      { label: "Nyalakan semua modul (restore)", names: ["nyalakan", "restore"], run: () => { if (!offModules(segments).length) return "Tidak ada modul yang dimatikan."; store(restoreModules(segments)); } },
      { label: "Pilih semua modul", names: ["all", "semua"], run: () => { pickTool("select"); setSelectedIds(new Set(allPanels.map((p) => p.id))); } },
      { label: "Pas ke layar", names: ["z", "ze", "zoom"], run: () => { setZoom(1); setPan({ x: 0, y: 0 }); } },
      { label: "Urungkan", names: ["u", "undo"], run: () => handleUndo() }, { label: "Ulangi", names: ["redo"], run: () => handleRedo() },
      ...LAYERS.map(([key, label]): Command => ({ label: `${layers[key as keyof LayerState] ? "Sembunyikan" : "Tampilkan"} ${label.toLowerCase()}`, names: ["la", "layer"], run: () => setLayers((prev) => ({ ...prev, [key]: !prev[key as keyof LayerState] })) })),
      { label: "Unduh gambar DXF", names: ["dxf", "dxfout"], run: () => handleExportDxf() }, { label: "Unduh gambar DWG", names: ["dwg", "dwgout"], run: () => { void handleExportDwg(); } }, { label: "Simpan", names: ["save", "qsave"], run: () => { void saveDraft(); setNotice("Tersimpan. Perubahan memang disimpan otomatis."); } },
    ];
  };
  /** Drawn objects travel with whatever was chosen along with them. */
  const drawnClip = () => (draw.sel.some((r) => r.k === "o") ? { refs: draw.sel } : null);
  const pasteClip = () => {
    const c = clip.current;
    if (!c || !("refs" in c)) pickTool("place");
    else if (!draw.paste(c.refs)) setNotice("Objek yang disalin sudah dihapus.");
  };
  const copyPicked = () => {
    const k = selectedKeepout && keepoutViews.find((v) => sameKeepout(v, selectedKeepout));
    if (k) clip.current = { keepout: k.kind, rect: { x: k.x, y: k.y, w: k.w, h: k.h, heightM: obstacles.find((o) => k.kind === "obstacle" && o.id === k.id)?.heightM } };
    else if (activeSegment && !starter) clip.current = { segment: activeSegment };
    else return;
    pickTool("place");
  };
  const clipOutline = (): Pt[] | null => { const c = clip.current; return !c || "refs" in c ? null : "segment" in c ? c.segment.polygon : rectOf(c.rect, { x: c.rect.x + c.rect.w, y: c.rect.y + c.rect.h }); };
  const placeCopy = (dx: number, dy: number) => {
    const c = clip.current;
    if (!c || "refs" in c) return;
    if ("segment" in c) {
      const src = c.segment, k = keepClear, id = `seg-${Date.now()}`, polygon = moveBy(src.polygon, dx, dy);
      const seg: FieldSegment = { ...src, id, name: nextName(segments.map((s) => s.name)), color: SEGMENT_PALETTE[segments.length % SEGMENT_PALETTE.length], polygon };
      seg.panels = src.panels.length ? fill(seg, segments, k, generate) : [];
      store(renumber([...segments, seg]));
      setActiveSegmentId(id); setActiveStep(2);
    } else {
      const r = { x: Math.round(c.rect.x + dx), y: Math.round(c.rect.y + dy), w: c.rect.w, h: c.rect.h };
      if (c.keepout === "walkway") {
        const next = [...walkways, { id: `w-${Date.now()}`, ...r, label: `Jalur jalan ${walkways.length + 1}` }];
        setWalkways(next); settleKeepouts(obstacles, next); setSelectedKeepout({ kind: "walkway", id: next[next.length - 1].id });
      } else {
        const next = [...obstacles, { id: Date.now(), ...r, label: `Penghalang ${obstacles.length + 1}`, heightM: c.rect.heightM }];
        setObstacles(next); settleKeepouts(next, walkways); setSelectedKeepout({ kind: "obstacle", id: next[next.length - 1].id });
      }
      setActiveStep(3);
    }
    setToolMode("select");
  };

  // Underlays: received drawings and pictures under the drawing
  const canvasIsFree = starter && !backgroundImage && !obstacles.length && !walkways.length;
  /** Files of removed underlays stay while undo can bring them back, and are deleted on leaving the screen. */
  const dropped = useRef(new Set<string>());
  const dropFiles = (o: Overlay) => { for (const id of [/\/files\/(photo-[\w-]+)$/.exec(o.dataUrl)?.[1], ...(o.vec ?? []), ...(o.sources ?? []).flatMap((s) => s.ids)]) if (id) dropped.current.add(id); };
  useEffect(() => () => {
    const used = JSON.stringify(overlaysRef.current);
    if (projectId) for (const id of dropped.current) if (!used.includes(id)) void deleteFile(projectId, id).catch(() => undefined);
  }, []);
  const removeUnder = (o: Overlay) => {
    dropFiles(o); setUnderMode(null);
    if (toolMode === "scale" && o.id === draft?.id) pickTool("select");
    applyOverlays(overlays.filter((x) => x.id !== o.id));
    setNotice(`${o.name} dihapus. Ctrl+Z mengembalikannya.`);
  };
  const addDraft = async (file: File, page = 1, replace?: string, picked?: File[]) => {
    setNotice("Membuka gambar acuan."); setActiveStep(1); setUnderBusy("Membuka berkas");
    try {
      const sum = [...new Uint8Array(await crypto.subtle.digest("SHA-256", await file.arrayBuffer()))].slice(0, 8).map((b) => b.toString(16).padStart(2, "0")).join("");
      const before = latest.current.overlays.find((x) => x.id === replace), another = before && draftFile.current.get(before.id)?.file !== file;
      if (another && before.src === sum && !picked) { setNotice("Berkas sama, tidak ada yang berubah."); setUnderBusy(""); return; }
      const refs = picked ?? (replace ? draftFile.current.get(replace)?.refs ?? (await keptFiles(before)).slice(1) : []);
      const pic = await readDraft(file, page, setUnderBusy, refs), id = `photo-${crypto.randomUUID()}`;
      setUnderBusy("Menyimpan");
      let src = "";
      if (projectId) { await putFile(projectId, id, pic.blob); src = fileUrl(projectId, id); }
      else src = await new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(new Error("Gambar tidak terbaca.")); r.readAsDataURL(pic.blob); });
      const vec = pic.geom ? await saveGeom(projectId ?? undefined, pic.geom) : undefined;
      let sources: Source[] | undefined;
      if (projectId && (pic.absent || refs.length)) {
        const kept = await Promise.all([file, ...refs].map((f) => saveSource(projectId, f))).catch(() => [null]);
        if (kept.every((s) => s !== null)) sources = kept as Source[];
        else pic.note = `${pic.note ?? ""} Berkas aslinya tidak tersimpan (terlalu besar atau server menolak): setelah halaman dimuat ulang, pilih lagi.`.trim();
      }
      latest.current.addUnder({ id: `draft-${id}`, name: file.name, mime: "image/jpeg", sources, absent: pic.absent, src: sum, dataUrl: src, x: 0, y: 0, w: 1, h: 1, opacity: 0.75, visible: true, ...(vec ? { vec, org: pic.org } : { corners: pic.corners }) }, pic, replace);
      draftFile.current.set(`draft-${id}`, { file, page: pic.page, pages: pic.pages, refs });
    } catch (e) { setNotice((e as Error).message); }
    setUnderBusy("");
  };
  const changedNote = (was?: number, now?: number) => `Berkas berubah${was !== undefined && now !== undefined ? `: ${was.toLocaleString("id-ID")} garis menjadi ${now.toLocaleString("id-ID")}` : ""}`;
  /** The files a drawing refers to. After a page reload the drawing itself has to be among them. */
  const keptFiles = async (o?: Overlay): Promise<File[]> => (projectId && o?.sources ? Promise.all(o.sources.map((s) => loadSource(projectId, s))).catch(() => []) : []);
  const addRefs = async (id: string, files: File[]) => {
    const o = overlays.find((x) => x.id === id), had = draftFile.current.get(id), wanted = new Set((o?.absent ?? []).map(stemOf));
    const [main, ...others] = had ? [had.file, ...had.refs] : await keptFiles(o);
    const host = main ?? files.find((f) => !wanted.has(stemOf(f.name)));
    if (!host) { setNotice(`Pilih juga berkas utamanya (${o?.name}) bersama berkas rujukannya.`); return; }
    void addDraft(host, 1, id, [...others, ...files.filter((f) => f !== host)]);
  };
  const reloadUnder = (id: string) => { reloading.current = id; reloadInput.current?.click(); };
  const readBack = async (file: File) => {
    pickTool("select"); setActiveStep(1); setUnderBusy("Membandingkan DXF");
    try {
      setDxfReview({ ...compare(parseDxf(await drawingText(file)), { obstacles, walkways, segments: starter ? [] : segments, draw: drawWorld, exported: exportParts() }), file: file.name, off: new Set() });
    } catch (e) { setNotice((e as Error).message); }
    setUnderBusy("");
  };
  const applyBack = (chosen: Change[]) => {
    const r = applyChanges({ obstacles, walkways, segments: starter ? [] : segments, draw: drawWorld }, chosen), o = r.obstacles as Obstacle[], w = r.walkways as Walkway[];
    const given = r.segments as FieldSegment[];
    // Modules taken from the file stand as they are; only the other areas are filled again.
    let next = refit(given, { obstacles: o, walkways: w }).map((s) => (r.edited.has(s.id) ? given.find((x) => x.id === s.id) ?? s : s));
    for (const polygon of r.areas) next = [...next, areaFrom(polygon, next, { obstacles: o, walkways: w }).segment];
    if (!commitDraw({ segments: renumber(next), obstacles: o, walkways: w, objects: r.objects, layers: r.layers }, false)) return;
    setNotice(`${chosen.length} perubahan dari DXF diterapkan. Ctrl+Z mengembalikannya.`);
    setDxfReview(null);
  };
  /** Nothing is drawn yet: the canvas becomes as large as the underlay. */
  const canvasAsDraft = (o: Overlay) => {
    const box = overlayBox(o);
    const nextSettings = { ...settings, areaWidth: Math.max(4000, Math.ceil(box.w)), areaHeight: Math.max(4000, Math.ceil(box.h)) };
    const next = [{ ...segments[0], polygon: starterPolygon(nextSettings.areaWidth, nextSettings.areaHeight) }];
    return { o: { ...o, x: Math.round(o.x - box.x), y: Math.round(o.y - box.y) }, nextSettings, next };
  };
  /** Stores the first underlay together with the canvas it has resized. */
  const storeFirst = (all: Overlay[], next: FieldSegment[], nextSettings: typeof settings) => {
    const was: HistoryEntry = { variant: variantKey(sharedDoc as any), segments: next, obstacles, walkways, roofLines, drawing: drawingRef.current, overlays: overlaysRef.current };
    overlaysRef.current = all;
    setSettings(nextSettings); setSegments(next); setOverlays(all);
    setHistory([was, { ...was, overlays: all }]); setHistoryIndex(1);
    void saveDraft(next, obstacles, walkways, site, backgroundImage, backgroundOpacity, all, nextSettings);
  };
  const addUnder = (o: Overlay, pic: Awaited<ReturnType<typeof readDraft>>, replace?: string) => {
    const old = overlays.find((x) => x.id === replace), rest = overlays.filter((x) => x !== old);
    // A second CAD file of the same set lies where its own coordinates put it over the first; so does a
    // newer version of one file, whose outer lines may have moved.
    const mate = pic.org && (old?.org ? old : rest.find((x) => x.org));
    const kept = old && { name: old.name, opacity: old.opacity, tint: old.tint, visible: old.visible, locked: old.locked, off: old.off,
      changed: old.src && old.src !== o.src ? changedNote(geoms.get(old.id)?.paths.length, pic.geom?.paths.length) : old.changed };
    if (old && !mate) o = { ...o, x: old.x, y: old.y, w: old.w, h: Math.round((old.w * pic.h) / pic.w), rot: old.rot };
    else if (mate && pic.org) {
      const k = mate.w / mate.org![2], w = pic.org[2] * k, h = (w * pic.h) / pic.w;
      // Its centre, in the millimetres of the first file, then on the canvas.
      const at = toCanvas(placeOf(mate, { w: mate.org![2], h: (mate.org![2] * mate.h) / mate.w }), pic.org[0] + pic.org[2] / 2 - mate.org![0], mate.org![1] - pic.org[1] + (pic.org[2] * pic.h) / pic.w / 2);
      o = { ...o, x: Math.round(at.x - w / 2), y: Math.round(at.y - h / 2), w: Math.round(w), h: Math.round(h), rot: mate.rot };
    } else if (pic.mm) o = { ...o, w: Math.round(pic.mm.w), h: Math.round(pic.mm.h) };
    else {
      const k = Math.min(settings.areaWidth / pic.w, settings.areaHeight / pic.h), w = Math.round(pic.w * k), h = Math.round(pic.h * k);
      o = { ...o, x: Math.round((settings.areaWidth - w) / 2), y: Math.round((settings.areaHeight - h) / 2), w, h };
    }
    if (kept) o = { ...o, ...kept };
    else if (rest.length) o.tint = rest.length % 5 || undefined;
    if (old) dropFiles(old);
    const all = old ? overlays.map((x) => (x === old ? o : x)) : [...overlays, o];
    setActiveUnder(o.id);
    if (toolMode === "scale") pickTool(starter ? "polygon" : "select");
    if (pic.mm && canvasIsFree && !rest.length) { const c = canvasAsDraft(o); storeFirst([c.o], c.next, c.nextSettings); }
    else applyOverlays(all);
    if (old) { setNotice(o.changed && o.changed !== old.changed ? `${o.name} dimuat ulang. ${o.changed}. Ctrl+Z mengembalikan yang lama.` : pic.note ?? ""); return; }
    setZoom(1); setPan({ x: 0, y: 0 });
    setActiveStep(1);
    const m = (v: number) => (v / 1000).toLocaleString("id-ID", { maximumFractionDigits: 1 });
    if (pic.mm) { pickTool(starter ? "polygon" : "select"); setNotice(`Ukuran asli dari DXF: ${m(o.w)} × ${m(o.h)} m.${pic.note ? ` ${pic.note}` : ""}`); }
    else if (mate) { pickTool("select"); setNotice(pic.note ?? ""); }
    else { setToolMode("scale"); setNotice(pic.note ?? ""); }
  };
  const scaleDraft = (a: Pt, b: Pt, length: number, straight: boolean) => {
    if (!draft) return;
    const o = calibrate(draft, a, b, length, straight);
    if (canvasIsFree && overlays.length === 1) { const c = canvasAsDraft(o); storeFirst([c.o], c.next, c.nextSettings); }
    else applyOverlays(overlays.map((x) => (x.id === draft.id ? o : x)));
    setZoom(1); setPan({ x: 0, y: 0 });
    pickTool(starter ? "polygon" : "select");
  };
  const startUnder = (id: string, mode: "move" | "take" | "align") => {
    pickTool("select"); setActiveStep(1); setActiveUnder(id); setUnderMode(mode);
    if (!overlays.find((o) => o.id === id)?.visible) applyOverlays(overlays.map((o) => (o.id === id ? { ...o, visible: true } : o)));
  };
  const takeUnder = (keys: Key[]) => {
    const u = placedUnder.find((p) => p.o.id === draft?.id);
    if (!u) return;
    const got = takeOver(u, keys, Object.values(drawingRef.current.drawLayers)), n = Object.keys(got.objects).length;
    if (!n) { setNotice("Tidak ada yang bisa diambil dari pilihan itu."); return; }
    draw.apply({ objects: got.objects, layers: got.layers });
    setNotice(`${n.toLocaleString("id-ID")} objek masuk ke gambar. Ctrl+Z mengembalikannya.`);
  };

  /** An empty drawing starts on the satellite picture of the project's location. Only shown: it is stored with the first edit. */
  const suggested = useRef("");
  const showLocation = () => {
    const again = !!suggested.current && backgroundImage === suggested.current;
    const at = again ? place : siteCoords({ site } as any, place as any), key = window.GOOGLE_MAPS_API_KEY;
    // A stored picture, even an empty one, is somebody's choice.
    if (!at || !key || !(canvasIsFree || (again && starter && !obstacles.length && !walkways.length)) || overlays.length || typeof sharedDoc?.backgroundImage === "string") return;
    const pic = pictureAt(at, key), mm = Math.round(pic.spanM * 1000);
    const next = [{ ...segments[0], polygon: starterPolygon(mm, mm) }];
    setSettings({ ...settings, areaWidth: mm, areaHeight: mm }); setSegments(next);
    setHistory([{ segments: next, obstacles, walkways, roofLines, drawing: drawingRef.current, overlays: overlaysRef.current, variant: variantKey(sharedDoc as any) }]); setHistoryIndex(0);
    setSite({ address: projectName || "", ...site, coordinates: at, polygonCorners: rectOf({ x: 0, y: 0 }, { x: mm, y: mm }), rotationDeg: 0, imageSpanM: pic.spanM, imageCenterMm: { x: mm / 2, y: mm / 2 } });
    setBackgroundImage(pic.src); suggested.current = pic.src;
  };
  // An empty drawing opens ready to draw.
  const opened = useRef(false);
  useEffect(() => {
    if (!v2 || opened.current || (projectId && !sharedDoc)) return;
    opened.current = true;
    if (starter) { showLocation(); pickTool("polygon"); }
  }, [v2, projectId, sharedDoc, starter]);
  // The point may still be on its way to the server when this opens.
  useEffect(() => { if (suggested.current) showLocation(); }, [place?.lat, place?.lng]);
  // A picture or a copied segment can be pasted, a file can be dropped (LayoutFrame).
  const latest = useRef({ paste: (_: ClipboardEvent) => {}, addUnder: addUnder, overlays });
  latest.current = {
    overlays, addUnder,
    paste: (e) => {
      if (/^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName ?? "") || isMapsModalOpen) return;
      const file = [...(e.clipboardData?.files ?? [])][0];
      if (file) { e.preventDefault(); void addDraft(file); } else if (clip.current) { e.preventDefault(); pasteClip(); }
    },
  };
  useEffect(() => {
    if (!v2) return;
    const on = (e: ClipboardEvent) => latest.current.paste(e);
    window.addEventListener("paste", on);
    return () => window.removeEventListener("paste", on);
  }, [v2]);
  /** Drawing keys. True when the key was used. */
  const keysV2 = (e: KeyboardEvent): boolean => {
    const k = e.key.toLowerCase();
    if (e.ctrlKey || e.metaKey) {
      const drawnRefs = (k === "c" || k === "d") && !window.getSelection()?.toString() ? drawnClip() : null;
      if (drawnRefs) { clip.current = drawnRefs; if (k === "d") pasteClip(); else setNotice("Disalin. Ctrl+V lalu klik untuk menaruh."); return true; }
      if (k === "c" && !window.getSelection()?.toString() && (selectedKeepout || !starter)) {
        const tool = toolMode; copyPicked(); setToolMode(tool); setNotice("Disalin. Ctrl+V lalu klik untuk menaruh.");
        return true;
      }
      if (k === "d") { copyPicked(); return true; }
      if (k === "k") { setMenu(null); setTyping(true); return true; }
      return false;
    }
    if (e.altKey) return false;
    const way = ({ arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] } as Record<string, [number, number]>)[k];
    if (way && selectedIds.size && toolMode === "select") {
      // Along the rows, also when they are turned.
      const step = e.shiftKey ? 500 : 50, rot = segments.find((s) => s.panels.some((p) => selectedIds.has(p.id)))?.rotation || 0;
      applyEdit(moveModules(segments, selectedIds, spin({ x: way[0] * step, y: way[1] * step }, rot), keepClear));
      return true;
    }
    if (e.code === "Space" && e.shiftKey) { setLayers((prev) => ({ ...prev, pvModules: !prev.pvModules })); return true; }
    const command = typedLetter(e, toolMode === "select", activeStep === 7 || cadLetters());
    if (command) { setToolMode("select"); setMenu(null); setTyping(command); return true; }
    const tool = ({ p: "polygon", r: "rectangle", k: "keepout", w: "walkway", m: "measure" } as Record<string, Tool>)[k];
    if (tool) { pickTool(tool); return true; }
    // Enter repeats the last tool, as in CAD, unless a button has the focus.
    if (k === "enter" && toolMode === "select" && (document.activeElement === document.body || !document.activeElement)) { pickTool(lastTool.current); return true; }
    return false;
  };
  const openMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    if (toolMode !== "select" && toolMode !== "pan") return;
    const at = toSite(canvasRef, e.clientX, e.clientY, originX, originY, scale), r = wrapRef.current?.getBoundingClientRect();
    if (!at || !r) return;
    const tol = 10 * mmPerPx(), inBox = (o: { x: number; y: number; w: number; h: number }) => at.x >= o.x && at.x <= o.x + o.w && at.y >= o.y && at.y <= o.y + o.h;
    const target: CanvasTarget = { left: e.clientX - r.left, top: e.clientY - r.top, at };
    const keep = [...keepoutViews].reverse().find((v) => v.visible && inBox(v));
    if (keep) { target.keepout = { kind: keep.kind, id: keep.id }; setSelectedKeepout(target.keepout); setActiveStep(3); }
    else if (!starter) {
      const shown = segments.filter((s) => s.visible), byModule = [...shown].reverse().find((s) => s.panels.some((p) => covers(p, at)));
      const seg = byModule ?? [...shown].reverse().find((s) => isPointInPolygon(at.x, at.y, s.polygon)) ?? shown.find((s) => nearestEdge(s.polygon, at).off <= tol);
      if (seg) {
        target.segment = seg.id;
        target.module = seg.panels.find((p) => covers(p, at))?.id;
        const corner = seg.polygon.findIndex((p) => Math.hypot(p.x - at.x, p.y - at.y) <= tol), edge = nearestEdge(seg.polygon, at);
        if (corner >= 0) target.corner = corner; else if (edge.off <= tol) target.edge = edge;
        setActiveSegmentId(seg.id); setSelectedKeepout(null); setActiveStep(2);
      }
    }
    setMenu(target);
  };
  const menuItems = (t: CanvasTarget): Array<[string, () => void, string?] | null> => {
    const seg = segments.find((s) => s.id === t.segment), items: Array<[string, () => void, string?] | null> = [];
    if (t.keepout) items.push(["Salin", copyPicked, "Ctrl+D"], ["Hapus", () => deleteKeepout(t.keepout as KeepoutRef), "Del"]);
    if (seg) {
      const dead = offOf(seg).find((o) => covers(o, t.at));
      if (dead) items.push(["Nyalakan modul ini", () => store(restoreModules(segments, new Set([dead.id])))]);
      if (t.module !== undefined && !(selectedIds.size > 1 && selectedIds.has(t.module))) {
        const i = seg.id === activeSegment?.id && shade ? seg.panels.findIndex((p) => p.id === t.module) : -1, lost = i >= 0 ? shade!.lost[i] : undefined;
        items.push([`Matikan modul ini${lost === undefined || Math.round(lost * 1000) === 0 ? "" : `, teduh ${(lost * 100).toLocaleString("id-ID", { maximumFractionDigits: 1 })} %`}`, () => omitPicked(new Set([t.module!]))]);
      }
      if (selectedIds.size > 1) items.push([`Matikan ${selectedIds.size.toLocaleString("id-ID")} modul terpilih`, () => omitPicked()]);
      if (t.module !== undefined && !(selectedIds.size > 1 && selectedIds.has(t.module))) items.push(["Hapus modul ini", () => store(segments.map((s) => (s.id === seg.id ? { ...s, panels: s.panels.filter((p) => p.id !== t.module) } : s)))]);
      if (t.module === undefined && isPointInPolygon(t.at.x, t.at.y, seg.polygon)) items.push(["Tambah modul di sini", () => applyEdit(addModule(segments, seg.id, t.at, keepClear), "Modul ditambahkan. Seret atau tekan panah untuk menggeser.")]);
      if (selectedIds.size > 1) items.push([`Hapus ${selectedIds.size.toLocaleString("id-ID")} modul terpilih`, deleteSelected, "Del"]);
      if (t.corner !== undefined && seg.polygon.length > 3) items.push(["Hapus sudut ini", () => reshape(seg, seg.polygon.filter((_, i) => i !== t.corner))]);
      if (t.edge) items.push(["Sejajarkan modul ke tepi ini", () => alignTo(seg, t.edge!.edge)]);
      if (settings.system !== "Ground-mounted") items.push(["Sejajarkan modul ke sisi atap", () => alignBest(seg)]);
      if (items.length) items.push(null);
      items.push(["Salin segmen", copyPicked, "Ctrl+D"], [seg.panels.length ? "Isi ulang modul" : "Isi dengan modul", () => handleGenerateSegmentPanels(seg.id)]);
      if (session) items.push([ladderNear(sharedDoc as any, t.at) ? "Sudah ada tangga di sini" : "Taruh tangga di sini", () => void session.patch((d) => putLadder(d, t.at, `ladder-${Date.now()}`))]);
      if (seg.panels.length) items.push(["Kosongkan modul", () => handleClearSegmentPanels(seg.id)]);
      items.push(null, ["Hapus segmen", () => handleDeleteSegment(seg.id)]);
    }
    if (!t.keepout && !seg) items.push(["Gambar area", () => pickTool("polygon"), "P"], ["Gambar kotak", () => pickTool("rectangle"), "R"], ["Penghalang", () => pickTool("keepout"), "K"], ["Pas ke layar", () => { setZoom(1); setPan({ x: 0, y: 0 }); }, "F"]);
    if (clip.current && !t.keepout) items.push(null, ["Tempel", pasteClip, "Ctrl+V"]);
    return items;
  };

  // Obstacles that look alike on the draft
  const [alike, setAlike] = useState<{ id: number; least: number; hits: Hit[] } | null>(null);
  const alikeShown = alike && selectedKeepout?.kind === "obstacle" && selectedKeepout.id === alike.id ? alike.hits.filter((h) => h.score >= alike.least && !obstacles.some((o) => overlap(o, h))) : [];
  useEffect(() => setAlike(null), [selectedKeepout?.id]);
  const findAlike = async () => {
    const like = obstacles.find((o) => o.id === selectedKeepout?.id);
    if (!like || !draft) return;
    setNotice("Mencari di gambar acuan.");
    try {
      const hits = await searchDraft(draft, like), inside = (x: number, y: number) => segments.some((s) => s.visible && isPointInPolygon(x, y, s.polygon));
      // On a roof the search stays on the roofs.
      const near = !starter && inside(like.x + like.w / 2, like.y + like.h / 2) ? hits.filter((h) => inside(h.x + h.w / 2, h.y + h.h / 2)) : hits;
      setAlike(near.length ? { id: like.id, least: 0.7, hits: near } : null);
      setNotice(near.length ? "" : "Tidak ada yang mirip di gambar acuan.");
    } catch (e) { setNotice((e as Error).message); }
  };
  const addAlike = () => {
    const like = obstacles.find((o) => o.id === alike?.id);
    if (!like) return;
    const t = Date.now(), kind = like.label.replace(/\s+\d+$/, "");
    const next = [...obstacles, ...alikeShown.map((h, i) => ({ id: t + i, x: h.x, y: h.y, w: h.w, h: h.h, label: `${kind} ${obstacles.length + 1 + i}`, heightM: like.heightM, ...(like.type && { type: like.type }) }))];
    setAlike(null); setObstacles(next); settleKeepouts(next, walkways);
    setNotice(`${alikeShown.length.toLocaleString("id-ID")} penghalang ditambahkan.`);
  };

  const applyOverlays = (next: Overlay[]) => {
    overlaysRef.current = next;
    setOverlays(next);
    if (v2) pushHistory(segments, obstacles, walkways);
    saveDraft(segments, obstacles, walkways, site, backgroundImage, backgroundOpacity, next);
  };

  // --- Keepouts / Walkways ---
  const pickedPath = useMemo(() => {
    if (!dual || !picked || picked.kind === "module" || picked.kind === "all") return dual && picked?.kind === "all" ? allPanels.map(outline).join("") : "";
    const want = new Set(picked.ids);
    return allPanels.filter((p) => want.has(p.id)).map(outline).join("");
  }, [dual, picked, allPanels]);
  const shownLines = useMemo(() => roofLinesOf({ roofLines } as any), [roofLines]);
  const keepoutViews = useMemo(() => toKeepoutViews(walkways, obstacles), [walkways, obstacles]);

  const focusKeepout = (ref: KeepoutRef) => {
    setSelectedKeepout(ref);
    setSelectedIds(new Set());
    setToolMode("select");
  };

  const deleteKeepout = (ref: KeepoutRef) => {
    if (ref.kind === "walkway") {
      const nextWalkways = deleteWalkway(walkways, String(ref.id));
      setWalkways(nextWalkways);
      setSelectedKeepout(null);
      settleKeepouts(obstacles, nextWalkways);
    } else {
      const nextObstacles = deleteObstacle(obstacles, Number(ref.id));
      setObstacles(nextObstacles);
      setSelectedKeepout(null);
      settleKeepouts(nextObstacles, walkways);
    }
    setNotice(isId ? "Objek dihapus." : "Keepout object deleted.");
  };

  const patchKeepout = (ref: KeepoutRef, patch: KeepoutPatch) => {
    if (ref.kind === "walkway") {
      const { heightM: _heightM, ...walkwayPatch } = patch;
      void _heightM;
      const next = updateWalkwayRect(walkwaysRef.current, String(ref.id), walkwayPatch);
      walkwaysRef.current = next;
      setWalkways(next);
    } else {
      const next = updateObstacleRect(obstaclesRef.current, Number(ref.id), patch);
      obstaclesRef.current = next;
      setObstacles(next);
    }
  };

  const commitKeepoutEdit = () => {
    const liveWalkways = walkwaysRef.current;
    const liveObstacles = obstaclesRef.current;
    settleKeepouts(liveObstacles, liveWalkways);
  };

  const toggleKeepoutVisibility = (ref: KeepoutRef) => {
    const current = keepoutViews.find((v) => sameKeepout(v, ref));
    if (!current) return;
    const nextVisible = !current.visible;
    if (ref.kind === "walkway") {
      const nextWalkways = updateWalkwayRect(walkways, String(ref.id), { visible: nextVisible });
      setWalkways(nextWalkways);
      pushHistory(segments, obstacles, nextWalkways);
      saveDraft(segments, obstacles, nextWalkways);
    } else {
      const nextObstacles = updateObstacleRect(obstacles, Number(ref.id), { visible: nextVisible });
      setObstacles(nextObstacles);
      pushHistory(segments, nextObstacles, walkways);
      saveDraft(segments, nextObstacles, walkways);
    }
  };

  const createKeepoutFromRect = (kind: "keepout" | "walkway" | "skylight", x: number, y: number, w: number, h: number) => {
    if (kind === "walkway") {
      const newWalkway: Walkway = {
        id: `w-${Date.now()}`,
        x, y, w, h,
        label: `${isId ? "Jalur jalan" : "Walkway"} ${walkways.length + 1}`,
      };
      const nextWalkways = [...walkways, newWalkway];
      setWalkways(nextWalkways);
      setSelectedKeepout({ kind: "walkway", id: newWalkway.id });
      settleKeepouts(obstacles, nextWalkways);
      setNotice(isId ? "Jalur jalan ditambahkan." : "New walkway drawn.");
    } else {
      const sky = kind === "skylight";
      const newObstacle: Obstacle = {
        id: Date.now(),
        x, y, w, h,
        label: sky ? `Skylight ${obstacles.filter((o) => o.type === "skylight").length + 1}` : `${isId ? "Penghalang" : "Keepout"} ${obstacles.length + 1}`,
        ...(sky && { type: "skylight" as const, heightM: 0 }),
      };
      const nextObstacles = [...obstacles, newObstacle];
      setObstacles(nextObstacles);
      setSelectedKeepout({ kind: "obstacle", id: newObstacle.id });
      settleKeepouts(nextObstacles, walkways);
      setNotice(sky ? "Skylight ditambahkan. Modul menghindarinya." : isId ? "Penghalang ditambahkan. Isi tingginya supaya bayangannya dihitung." : "New keepout drawn.");
    }
    setSelectedIds(new Set());
    // A roof has many of these: the tool stays on until Esc.
    if (!v2) setToolMode("select");
  };

  const beginKeepoutDrag = (e: React.PointerEvent, view: { kind: "walkway" | "obstacle"; id: string | number; x: number; y: number; w: number; h: number }) => {
    const ref: KeepoutRef = { kind: view.kind, id: view.id };
    setSelectedKeepout(ref);
    setSelectedIds(new Set());
    setDraggingKeepout(ref);
    keepoutDragStartRef.current = {
      ref,
      mouseX: e.clientX,
      mouseY: e.clientY,
      initial: { x: view.x, y: view.y, w: view.w, h: view.h },
      moved: false,
    };
    (e.currentTarget as any).setPointerCapture?.(e.pointerId);
  };

  const deleteSelected = () => {
    const next = segments.map(s => ({ ...s, panels: s.panels.filter(p => !selectedIds.has(p.id)) }));
    setSegments(next);
    setSelectedIds(new Set());
    pushHistory(next, obstacles, walkways);
    saveDraft(next);
  };

  const beginSegmentDrag = (e: ReactPointerEvent, seg: FieldSegment) => {
    e.stopPropagation();
    dragFrom.current = seg;
    setActiveSegmentId(seg.id);
    setDraggingSegmentId(seg.id);
    dragSegmentStartRef.current = { mouseX: e.clientX, mouseY: e.clientY, initialPoly: seg.polygon.map(p => ({ ...p })) };
    (e.currentTarget as any).setPointerCapture(e.pointerId);
  };

  // --- Segment Management ---
  const handleAddSegment = () => {
    const letter = String.fromCharCode(65 + segments.length);
    const color = SEGMENT_PALETTE[segments.length % SEGMENT_PALETTE.length];
    const newId = `seg-${Date.now()}`;
    const offset = (segments.length * 8000) % Math.max(10000, settings.areaHeight - 10000);
    const newSeg: FieldSegment = {
      id: newId,
      name: `${isId ? "Segmen" : "Segment"} ${letter}`,
      color,
      polygon: [
        { x: 3000, y: 2000 + offset },
        { x: Math.max(10000, settings.areaWidth - 3000), y: 2000 + offset },
        { x: Math.max(10000, settings.areaWidth - 3000), y: Math.min(settings.areaHeight - 2000, 8000 + offset) },
        { x: 3000, y: Math.min(settings.areaHeight - 2000, 8000 + offset) },
      ],
      orientation: "landscape",
      tilt: 10,
      azimuth: 0,
      gap: 20,
      setback: 300,
      moduleWatts: 580,
      moduleWidth: 2278,
      moduleHeight: 1134,
      panels: [],
      visible: true,
    };
    const next = [...segments, newSeg];
    setSegments(next);
    setActiveSegmentId(newId);
    pushHistory(next, obstacles, walkways);
    saveDraft(next);
    setNotice(isId ? `Segmen baru (${newSeg.name}) berhasil ditambahkan.` : `New segment (${newSeg.name}) added.`);
  };

  const handleUpdateActiveSegment = (key: keyof FieldSegment, value: any) => {
    if (!activeSegment) return;
    const next = segments.map(s => s.id === activeSegment.id ? { ...s, [key]: value } : s);
    setSegments(next);
    saveDraft(next);
  };

  const handleSelectModulePreset = (moduleId: string) => {
    const mod = AUTHENTIC_PV_MODULES.find(m => m.id === moduleId);
    // The layout needs the module footprint; a catalog item without dimensions cannot be placed.
    if (!mod || !activeSegment || mod.widthMm === undefined || mod.heightMm === undefined) return;
    const width = Math.max(mod.widthMm, mod.heightMm);
    const height = Math.min(mod.widthMm, mod.heightMm);
    const nextSettings = { ...settings, moduleId: mod.id };
    const next = segments.map(s =>
      s.id === activeSegment.id
        ? {
            ...s,
            moduleId: mod.id,
            moduleWidth: width,
            moduleHeight: height,
            moduleWatts: mod.powerWp,
          }
        : s
    );
    const settled = refit(next);
    setSettings(nextSettings);
    setSegments(settled);
    if (v2) pushHistory(settled, obstacles, walkways);
    saveDraft(settled, obstacles, walkways, site, backgroundImage, backgroundOpacity, overlays, nextSettings);
  };

  const segBounds = useMemo(() => {
    if (!activeSegment?.polygon || activeSegment.polygon.length < 3) return { x: 3000, y: 2000, w: 20000, h: 10000 };
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const pt of activeSegment.polygon) {
      if (pt.x < minX) minX = pt.x;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.y < minY) minY = pt.y;
      if (pt.y > maxY) maxY = pt.y;
    }
    return {
      x: minX,
      y: minY,
      w: Math.max(0, maxX - minX),
      h: Math.max(0, maxY - minY),
    };
  }, [activeSegment?.polygon]);

  const handleUpdateSegmentGeometry = (newXm: number, newYm: number, newWm: number, newHm: number) => {
    if (!activeSegment) return;
    const x = Math.round(newXm * 1000);
    const y = Math.round(newYm * 1000);
    const w = Math.max(0, Math.round(newWm * 1000));
    const h = Math.max(0, Math.round(newHm * 1000));
    const newPoly = [
      { x, y },
      { x: x + w, y },
      { x: x + w, y: y + h },
      { x, y: y + h },
    ];
    const next = refit(segments.map(s => s.id === activeSegment.id ? { ...s, polygon: newPoly } : s));
    setSegments(next);
    if (v2) pushHistory(next, obstacles, walkways);
    saveDraft(next);
  };

  const handleDeleteSegment = (segId: string) => {
    if (segments.length <= 1 && v2) {
      // Back to an empty drawing, ready for the first segment.
      const next = [{ ...segments[0], id: "seg-a", name: "Segment A", panels: [], polygon: starterPolygon(settings.areaWidth, settings.areaHeight) }];
      setSegments(next); setActiveSegmentId("seg-a");
      pushHistory(next, obstacles, walkways);
      saveDraft(next);
      setNotice("Segmen dihapus.");
      return;
    }
    if (segments.length <= 1) {
      setNotice(isId ? "Minimal harus ada 1 segmen field." : "At least one segment must exist.");
      return;
    }
    const next = segments.filter(s => s.id !== segId);
    setSegments(next);
    if (activeSegmentId === segId) {
      setActiveSegmentId(next[0]?.id || "");
    }
    pushHistory(next, obstacles, walkways);
    saveDraft(next);
    setNotice(isId ? "Segmen berhasil dihapus." : "Segment deleted.");
  };

  const handleToggleSegmentVisibility = (segId: string) => {
    const next = segments.map(s => s.id === segId ? { ...s, visible: !s.visible } : s);
    setSegments(next);
    saveDraft(next);
  };

  const handleGenerateSegmentPanels = (segId: string) => {
    const found = segments.find(s => s.id === segId);
    if (!found) return;
    const target = v2 ? seenFromAbove(found) : found;
    const generated = v2 ? fill(target, segments, keepClear, generate) : generate(target, obstacles, walkways);
    const filled = segments.map(s => s.id === segId ? { ...target, panels: generated } : s), next = v2 ? renumber(filled) : filled;
    setSegments(next);
    pushHistory(next, obstacles, walkways);
    saveDraft(next);
    setNotice(v2 ? `${generated.length.toLocaleString("id-ID")} modul di ${shortName(target.name)}.` : isId ? `⚡ ${generated.length} modul berhasil digenerate untuk ${target.name}.` : `⚡ ${generated.length} modules generated for ${target.name}.`);
  };

  /** Fills several segments in one step, so one undo takes it back. */
  const fillSegments = (list: FieldSegment[]) => {
    const visible = list.filter((s) => s.visible !== false);
    // Numbered above every module there is, whoever made it.
    const above = list.reduce((m, s) => s.panels.reduce((n, p) => Math.max(n, p.id), m), 0);
    // One after the other, so two outlines that overlap never put two modules in the same place.
    const done: FieldSegment[] = [];
    const next = list.map((s) => {
      if (!visible.includes(s)) return s;
      const seg = seenFromAbove(s), full = { ...seg, panels: fill(seg, done, keepClear, generate).map((p) => ({ ...p, id: newPanelId(above) })) };
      done.push(full);
      return full;
    });
    setSegments(next);
    setSelectedIds(new Set());
    pushHistory(next, obstacles, walkways);
    saveDraft(next);
    setNotice(`${visible.reduce((n, s) => n + next.find((x) => x.id === s.id)!.panels.length, 0).toLocaleString("id-ID")} modul di ${visible.length} segmen.`);
  };

  /** Puts the module or the arrangement of the active segment on every segment. Drawn modules stay as they are until refilled. */
  const copyToAll = (what: "module" | "rows") => {
    if (!activeSegment) return;
    const { moduleId, moduleWatts, moduleWidth, moduleHeight, orientation, gap, setback, tableRows, rowSpacing, groupCols, colSpacing } = activeSegment;
    const next = refit(segments.map((s) => ({ ...s, ...(what === "module" ? { moduleId, moduleWatts, moduleWidth, moduleHeight } : { orientation, gap, setback, tableRows, rowSpacing, groupCols, colSpacing }) })));
    setSegments(next);
    pushHistory(next, obstacles, walkways);
    saveDraft(next);
    setNotice(`${what === "module" ? `Modul ${moduleWatts} W` : "Susunan ini"} dipakai di ${segments.length} segmen.`);
  };

  const fitSegmentToMap = () => {
    const pad = Number(site?.cropPaddingM ?? 5), areaW = settings.areaWidth / 1000, areaH = settings.areaHeight / 1000;
    const w = Number(site?.boxes?.[0]?.widthM) || Math.max(5, areaW - pad * 2), h = Number(site?.boxes?.[0]?.heightM) || Math.max(5, areaH - pad * 2);
    handleUpdateSegmentGeometry(Math.max(0, (areaW - w) / 2), Math.max(0, (areaH - h) / 2), w, h);
    setNotice(`Segmen sekarang ${w.toFixed(1).replace(".", ",")} × ${h.toFixed(1).replace(".", ",")} m, sama dengan area peta.`);
  };

  const handleClearSegmentPanels = (segId: string) => {
    const target = segments.find(s => s.id === segId);
    if (!target) return;
    const next = segments.map(s => s.id === segId ? { ...s, panels: [], omitted: [] } : s);
    setSegments(next);
    pushHistory(next, obstacles, walkways);
    saveDraft(next);
    setNotice(isId ? `Panel pada ${target.name} telah dikosongkan.` : `Panels in ${target.name} cleared.`);
  };

  // Google Maps scanner callback
  const handleGoogleMapsApply = (data: {
    widthMm: number;
    heightMm: number;
    imageSrc: string;
    imageSpanM?: number;
    coordinates: { lat: number; lng: number };
    address: string;
    polygonPoints?: Array<{ lat: number; lng: number }>;
    polygonCornersMm?: Array<{ x: number; y: number }>;
    rotationDeg?: number;
    pitchDegrees?: number;
    azimuthDegrees?: number;
    googleSolarData?: any;
    segmentsData?: Array<{
      id: string;
      name: string;
      color: string;
      polygonCornersMm: Array<{ x: number; y: number }>;
      widthM: number;
      heightM: number;
      areaM2: number;
      rotationDeg: number;
    }>;
  }) => {
    const nextSettings = { ...settings, areaWidth: data.widthMm, areaHeight: data.heightMm };
    const nextSite: Site = {
      coordinates: data.coordinates,
      address: data.address,
      polygonPoints: data.polygonPoints,
      polygonCorners: data.polygonCornersMm,
      rotationDeg: data.rotationDeg || 0,
      imageSpanM: data.imageSpanM,
      pitchDegrees: data.pitchDegrees,
      azimuthDegrees: data.azimuthDegrees,
      googleSolarData: data.googleSolarData,
      boxes: (data as any).boxes,
      cropPaddingM: (data as any).cropPaddingM,
      imageCenterMm: (data as any).imageCenterMm,
    };
    setSettings(nextSettings);
    setSite(nextSite);
    if (data.imageSrc) {
      setBackgroundImage(data.imageSrc);
      setLayers(prev => ({ ...prev, satellite: true }));
    }

    // Site (GIS) only marks GPS location & crops satellite imagery — keep existing Field Segments & panels intact!
    const nextSegments = starter ? [{ ...segments[0], polygon: starterPolygon(data.widthMm, data.heightMm) }] : segments;
    if (starter) setSegments(nextSegments);
    pushHistory(nextSegments, obstacles, walkways);
    saveDraft(nextSegments, obstacles, walkways, nextSite, data.imageSrc, backgroundOpacity, overlays, nextSettings);
    setActiveStep(2);
    setActiveLeftTab("segment");
    setNotice(
      isId
        ? "✅ Titik lokasi & citra satelit berhasil di-crop! Silakan atur atau edit bidang atap di Field Segment."
        : "✅ Location & cropped satellite image applied! Edit roof areas in Field Segment."
    );
  };

  // Keyboard listeners (Space to pan, Ctrl+Z, Ctrl+Y, Ctrl+A, Delete)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const activeEl = document.activeElement;
      if (activeEl && (activeEl.tagName === "INPUT" || activeEl.tagName === "SELECT" || activeEl.tagName === "TEXTAREA")) return;
      // Enter in a field may already have closed it, so the key is judged by where it was pressed.
      if (e.target instanceof HTMLElement && /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (v2) { void saveDraft(); setNotice("Tersimpan. Perubahan memang disimpan otomatis."); }
        else handleManualSave();
        return;
      }
      if (v2 && keysV2(e)) { e.preventDefault(); return; }
      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        if (e.key === "Escape") { setPick(null); setSelectedIds(new Set()); setPickedSegments(new Set()); setSelectedKeepout(null); return; }
        if (e.key === "v" || e.key === "V") { setToolMode("select"); return; }
        if (e.key === "h" || e.key === "H") { setToolMode("pan"); return; }
        if (e.key === "f" || e.key === "F") { setZoom(1); setPan({ x: 0, y: 0 }); return; }
      }
      if (e.code === "Space" && !e.repeat) {
        isSpacePressedRef.current = true;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        handleRedo();
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a") {
        e.preventDefault();
        setSelectedIds(new Set(allPanels.map(p => p.id)));
      }
      if (e.key === "Delete" || e.key === "Backspace") {
        if (selectedKeepout) {
          e.preventDefault();
          if (selectedKeepout.kind === "walkway") {
            const nextWalkways = deleteWalkway(walkways, String(selectedKeepout.id));
            setWalkways(nextWalkways);
            settleKeepouts(obstacles, nextWalkways);
          } else {
            const nextObstacles = deleteObstacle(obstacles, Number(selectedKeepout.id));
            setObstacles(nextObstacles);
            settleKeepouts(nextObstacles, walkways);
          }
          setSelectedKeepout(null);
          return;
        }
        if (selectedIds.size > 0) {
          e.preventDefault();
          deleteSelected();
        }
      }
    };
    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space") isSpacePressedRef.current = false;
    };
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
    };
  }, [segments, obstacles, walkways, selectedIds, selectedKeepout, historyIndex, history, sharedDoc, toolMode, activeSegmentId]);

  const selectionTag = selectedKeepout
    ? `${selectedKeepout.kind === "walkway" ? "walkways" : "obstacles"}/${selectedKeepout.id}`
    : activeSegmentId ? `segments/${activeSegmentId}` : null;
  useEffect(() => { session?.presence({ at: "layout", sel: selectionTag }); }, [session, selectionTag]);
  useEffect(() => () => { session?.leaveCanvas(); session?.presence({ sel: null }); }, [session]);

  const outlineOf = (tag: string) => {
    const at = tag.indexOf("/");
    const id = tag.slice(at + 1);
    if (tag.startsWith("segments/")) return segments.find((s) => s.id === id)?.polygon ?? null;
    const r = tag.startsWith("walkways/") ? walkways.find((w) => w.id === id) : obstacles.find((o) => String(o.id) === id);
    return r ? [{ x: r.x, y: r.y }, { x: r.x + r.w, y: r.y }, { x: r.x + r.w, y: r.y + r.h }, { x: r.x, y: r.y + r.h }] : null;
  };

  // Equipment keeps clear of obstacles; while one is dragged the places may lag a frame behind.
  const heldObstacles = useDeferredValue(obstacles), heldWalkways = useDeferredValue(walkways), keepouts = useMemo(() => keepoutsOf({ obstacles: heldObstacles, walkways: heldWalkways }), [heldObstacles, heldWalkways]);
  // Electrical Auto-Sizing, Stringing, Spatial Clustering & IEC Conductor Solution
  // Until somebody picks an inverter, v2 follows the suggestion the Listrik screens show for this many modules.
  const layoutKwp = useMemo(() => segments.reduce((n, g) => n + (g.visible ? g.panels.length * (g.moduleWatts || 0) : 0), 0) / 1000, [segments]);
  useEffect(() => {
    if (readUi() !== "v2" || !layoutKwp || inverterChosen.current) return;
    const seg = segments[0];
    suggestedConfig.current = suggestedElectrical({
      panels: sidedPanels, watts: seg.moduleWatts || 580, widthMm: seg.moduleWidth || 2278, heightMm: seg.moduleHeight || 1134,
      areaW: settings.areaWidth || 220000, areaH: settings.areaHeight || 120000, moduleId: seg.moduleId ?? null, dcKwp: layoutKwp, perString: electricalConfig.manualModulesPerString, keepouts,
    }).config;
    setElectricalConfig((prev) => ({ ...suggestedConfig.current, ...madeSettings(prev, ownElectrical.current) }));
  }, [layoutKwp, sidedPanels, keepouts, !electricalConfig.inverterId, electricalConfig.manualModulesPerString]);

  const electricalSolution = useMemo(() => {
    const seg = activeSegment || segments[0];
    return solveElectricalDesign(
      sidedPanels,
      seg?.moduleWatts || 580,
      seg?.moduleWidth || 2278,
      seg?.moduleHeight || 1134,
      settings.areaWidth || 65000,
      settings.areaHeight || 34000,
      { ...electricalConfig, moduleId: seg?.moduleId || (settings as any).moduleId || electricalConfig.moduleId },
      keepouts,
      trayPaths({ roofLines } as any)
    );
  }, [sidedPanels, keepouts, roofLines, activeSegment, segments, settings.areaWidth, settings.areaHeight, electricalConfig]);

  useHeldPins(segments, electricalSolution, changeElectrical, setNotice);

  /** Largest label scale, in mm, at which no two pieces of equipment overlap. A label is about 46 by 21. */
  const pinRoom = useMemo(() => {
    const s = electricalSolution, at = [...s.inverterPins, ...(s.acPanels.length > 1 ? s.acPanels : []), s.mdpPin];
    let room = Infinity;
    at.forEach((a, i) => { for (let k = i + 1; k < at.length; k++) room = Math.min(room, Math.max(Math.abs(a.x - at[k].x) / 46, Math.abs(a.y - at[k].y) / 21)); });
    return room;
  }, [electricalSolution]);

  const handleAutoRecommendInverter = () => {
    const dcKwp = (allPanels.length * (activeSegment?.moduleWatts || 580)) / 1000 || 10;
    const rec = recommendInverter(dcKwp);
    inverterChosen.current = true;
    setElectricalConfig(prev => ({
      ...prev,
      inverterId: rec.inverter.id,
      inverterCount: rec.count,
      manualModulesPerString: null,
      inverterPins: [],
    }));
    setNotice(isId
      ? `⚡ Auto-Sizing: ${rec.count}× ${rec.inverter.manufacturer} ${rec.inverter.model} (${rec.inverter.ratedPowerKw * rec.count} kWac)`
      : `⚡ Auto-Sized: ${rec.count}× ${rec.inverter.model}`);
  };

  // Export CAD DXF
  const exportParts = () => ({
    modules: allPanels, off: offModules(segments), areas: starter ? [] : segments.filter((seg) => seg.visible).map((seg) => ({ name: seg.name, pts: seg.polygon, modules: seg.panels.length })),
    site: site?.polygonCorners ?? null, obstacles, walkways, lines: roofLinesOf({ roofLines } as any), draw: drawWorld,
  });
  const handleExportDxf = () => {
    const dxf = layoutDxf(exportParts());
    const blob = new Blob([dxf], { type: "application/dxf" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `SolarApp-2D-Layout-${projectId || "CAD"}.dxf`;
    a.click();
    URL.revokeObjectURL(url);
    setNotice(isId ? "File DXF (AutoCAD) berhasil diunduh!" : "DXF file downloaded!");
  };

  const handleExportDwg = async () => {
    setNotice("Membuat DWG...");
    try {
      const url = URL.createObjectURL(await dxfToDwg(layoutDxf(exportParts()))), a = document.createElement("a");
      a.href = url;
      a.download = `SolarApp-2D-Layout-${projectId || "CAD"}.dwg`;
      a.click();
      URL.revokeObjectURL(url);
      setNotice("File DWG berhasil diunduh!");
    } catch (e) { setNotice(e instanceof Error ? e.message : "DWG gagal dibuat. Unduh DXF-nya."); }
  };

  // Export CSV BoQ
  const handleExportCsv = () => {
    let csv = "Segment,Modul ID,X (mm),Y (mm),Lebar (mm),Panjang (mm),Putar (derajat),Watt (Wp)\n";
    segments.forEach(seg => {
      seg.panels.forEach(p => {
        csv += `"${seg.name}",${p.id},${p.x},${p.y},${p.w},${p.h},${p.rot ?? 0},${seg.moduleWatts}\n`;
      });
    });
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `SolarApp-BoQ-Modules-${projectId || "Layout"}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setNotice(isId ? "Daftar modul CSV BoQ berhasil diunduh!" : "Module CSV BoQ downloaded!");
  };

  // Canvas Geometry calculations
  const viewBoxW = 1000;
  const viewBoxH = 600;
  const siteW = settings.areaWidth || 65000;
  const siteH = settings.areaHeight || 34000;
  const scale = useMemo(() => {
    return Math.min((viewBoxW * 0.88) / siteW, (viewBoxH * 0.82) / siteH);
  }, [siteW, siteH]);

  const originX = (viewBoxW - siteW * scale) / 2;
  const originY = (viewBoxH - siteH * scale) / 2;
  zoomTo.current = (a, b) => {
    const next = Math.min(MAX_ZOOM, Math.max(0.4, 0.92 * Math.min(viewBoxW / (Math.max(1, Math.abs(a.x - b.x)) * scale), viewBoxH / (Math.max(1, Math.abs(a.y - b.y)) * scale))));
    setZoom(next);
    setPan({ x: next * (viewBoxW / 2 - originX - ((a.x + b.x) / 2) * scale), y: next * (viewBoxH / 2 - originY - ((a.y + b.y) / 2) * scale) });
  };
  /** The drawing is fitted into whatever room it gets, so one drawing unit is rarely one screen pixel. */
  // Lines and labels keep one size on screen at any zoom and window size, like a drafting program.
  const [fit, setFit] = useState(1);
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const o = new ResizeObserver(() => setFit(Math.min(el.clientWidth / viewBoxW, el.clientHeight / viewBoxH) || 1));
    o.observe(el);
    return () => o.disconnect();
  }, []);
  const px = 1 / (zoom * fit);
  /** Equipment labels keep their size on screen, down to half where they would cover each other. */
  const pin = Math.min(px, Math.max(px / 2, pinRoom * scale));
  const coarse = useMemo(() => window.matchMedia?.("(pointer:coarse)").matches ?? false, []);
  const unitsPerPx = () => 1 / (svgRef.current?.getScreenCTM()?.a || 1);
  const mmPerPx = () => unitsPerPx() / (scale * zoom);
  // Same function on every render, reading the newest values, so the modules are not redrawn while the pointer moves.
  const locateRef = useRef({ now: null as null | ((x: number, y: number) => { x: number; y: number } | null), fn: (x: number, y: number) => locateRef.current.now?.(x, y) ?? null });
  locateRef.current.now = (x, y) => toSite(canvasRef, x, y, originX, originY, scale);
  // The satellite image is north-up and then turned by this much, so north turns with it.
  const northDeg = site?.rotationDeg || 0;
  // Longest round length that fits the scale bar at this zoom.
  const barMaxM = 100 / fit / (scale * zoom) / 1000;
  const barStep = 10 ** Math.floor(Math.log10(barMaxM));
  const barM = [5, 2, 1].map((n) => n * barStep).find((n) => n <= barMaxM) ?? barStep;
  const barUnits = barM * 1000 * scale * zoom;

  // Background image upload
  const handleBackgroundUpload = (file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = e => {
      const src = e.target?.result as string;
      setBackgroundImage(src);
      saveDraft(segments, obstacles, walkways, site, src);
      setNotice(isId ? "Citra latar satelit berhasil diunggah." : "Satellite background uploaded.");
    };
    reader.readAsDataURL(file);
  };

  const touches = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ x: number; y: number; d: number; zoom: number; pan: { x: number; y: number }; inv: DOMMatrix } | null>(null);
  const twoFingers = () => {
    const [a, b] = [...touches.current.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) };
  };
  const liftFinger = (e: ReactPointerEvent) => {
    if (!touches.current.delete(e.pointerId) || !pinch.current) return;
    // The finger still down must not start drawing or dragging.
    e.stopPropagation();
    if (!touches.current.size) pinch.current = null;
  };

  /** With underlays, they are painted on a canvas of their own, between the map picture and the drawing. */
  const underCanvas = v2 && overlays.length > 0;
  const satellite = (clip = "site-boundary-clip") => layers.satellite && backgroundImage && (() => {
                  const rotDeg = site?.rotationDeg || 0;
                  const centerX = site?.imageCenterMm ? originX + site.imageCenterMm.x * scale : originX + (siteW * scale) / 2;
                  const centerY = site?.imageCenterMm ? originY + site.imageCenterMm.y * scale : originY + (siteH * scale) / 2;
                  const spanM = site?.imageSpanM || (Math.hypot(siteW, siteH) / 1000);
                  const imgPixelSize = spanM * 1000 * scale;

                  // Normalize angle to [-180, 180]: e.g. 334° becomes -26° (counter-clockwise up to level)
                  const normalizedAngle = ((rotDeg % 360) + 360) % 360;
                  const svgRotateAngle = normalizedAngle > 180 ? normalizedAngle - 360 : normalizedAngle;

                  return (
                    <g clipPath={`url(#${clip})`}>
                      <g transform={`rotate(${svgRotateAngle}, ${centerX}, ${centerY})`}>
                        <image
                          href={backgroundImage}
                          x={centerX - imgPixelSize / 2}
                          y={centerY - imgPixelSize / 2}
                          width={imgPixelSize}
                          height={imgPixelSize}
                          preserveAspectRatio="xMidYMid meet"
                          opacity={backgroundOpacity}
                          pointerEvents="none"
                        />
                      </g>
                    </g>
                  );
                })();

  const canvas = (
          <div
            className="pv-canvas-wrap"
            ref={wrapRef}
            onContextMenu={e => { if (v2) openMenu(e); }}
            style={{
              flex: 1,
              position: "relative",
              overflow: "hidden",
              minHeight: 480,
              background: "#080e0a",
              cursor: toolMode === "pan" ? "grab" : "default",
            }}
            onPointerDownCapture={e => {
              if (e.pointerType !== "touch") return;
              touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
              if (touches.current.size !== 2) return;
              // The first finger may have started moving something; that ends here.
              endDrag();
              const m = svgRef.current?.getScreenCTM();
              if (m) pinch.current = { ...twoFingers(), zoom, pan, inv: m.inverse() };
              e.stopPropagation();
            }}
            onPointerMoveCapture={e => {
              if (!touches.current.has(e.pointerId)) return;
              touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
              const s = pinch.current;
              if (!s) return;
              e.stopPropagation();
              if (touches.current.size !== 2) return;
              const now = twoFingers(), a = new DOMPoint(s.x, s.y).matrixTransform(s.inv), b = new DOMPoint(now.x, now.y).matrixTransform(s.inv);
              const next = Math.min(MAX_ZOOM, Math.max(0.4, s.zoom * (now.d / Math.max(1, s.d))));
              const about = (from: number, to: number, mid: number, off: number) => to - mid - (next / s.zoom) * (from - mid - off);
              setZoom(next);
              setPan({ x: about(a.x, b.x, viewBoxW / 2, s.pan.x), y: about(a.y, b.y, viewBoxH / 2, s.pan.y) });
            }}
            onPointerUpCapture={liftFinger}
            onPointerCancelCapture={liftFinger}
            onPointerDown={e => {
              if (toolMode === "pan" || isSpacePressedRef.current || e.button === 1) {
                isPanningRef.current = true;
                panStartRef.current = { x: e.clientX * unitsPerPx() - pan.x, y: e.clientY * unitsPerPx() - pan.y };
                (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
              } else if (toolMode === "keepout" || toolMode === "walkway") {
                const at = toSite(canvasRef, e.clientX, e.clientY, originX, originY, scale);
                if (at) {
                  const metricX = Math.round(at.x);
                  const metricY = Math.round(at.y);
                  setDrawingRect({ startX: metricX, startY: metricY, currentX: metricX, currentY: metricY });
                  setDrawingKind(toolMode);
                  (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
                }
              } else if (toolMode === "rectangle" || toolMode === "polygon") {
                const at = toSite(canvasRef, e.clientX, e.clientY, originX, originY, scale);
                if (at) {
                  const metricX = Math.round(at.x);
                  const metricY = Math.round(at.y);
                  setDrawingRect({ startX: metricX, startY: metricY, currentX: metricX, currentY: metricY });
                  setDrawingKind("segment");
                  (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
                }
              } else if (toolMode === "select") {
                setSelectedKeepout(null);
                const at = e.button === 0 && !draggingElecPin && toSite(canvasRef, e.clientX, e.clientY, originX, originY, scale);
                // No pointer capture yet: a press without movement must still reach the module as a click.
                const grab = at && v2 && !e.shiftKey && selectedIds.size ? segments.filter((s) => s.visible).flatMap((s) => s.panels).find((p) => selectedIds.has(p.id) && covers(p, at))?.id : undefined;
                if (at) pickFrom.current = { clientX: e.clientX, clientY: e.clientY, x: Math.round(at.x), y: Math.round(at.y), grab };
              }
            }}
            onPointerLeave={() => {
              pointerFilter.current.x.reset();
              pointerFilter.current.y.reset();
              session?.leaveCanvas();
            }}
            onPointerMove={e => {
              const f = pointerFilter.current;
              const smooth = toSite(canvasRef, f.x.next(e.clientX, e.timeStamp), f.y.next(e.clientY, e.timeStamp), originX, originY, scale);
              const exact = toSite(canvasRef, e.clientX, e.clientY, originX, originY, scale);
              if (smooth && exact) session?.cursor(smooth, exact);
              if (draggingElecPin && elecPinDragStartRef.current) {
                const dx = (e.clientX - elecPinDragStartRef.current.mouseX) * mmPerPx();
                const dy = (e.clientY - elecPinDragStartRef.current.mouseY) * mmPerPx();
                const nx = Math.round(elecPinDragStartRef.current.initialX + dx);
                const ny = Math.round(elecPinDragStartRef.current.initialY + dy);
                if (draggingElecPin.kind === "mdp") {
                  changeElectrical({ mdpPin: { id: "mdp-main", label: "MDP / PLN", x: nx, y: ny, userDragged: true } });
                } else if (typeof draggingElecPin.index === "number") {
                  const pinIdx = draggingElecPin.index;
                  ownElectrical.current.add("inverterPins");
                  setElectricalConfig(prev => {
                    const pins = electricalSolution.inverterPins.map((p, i) =>
                      i === pinIdx ? { ...p, x: nx, y: ny, userDragged: true } : p
                    );
                    return { ...prev, inverterPins: pins };
                  });
                }
                return;
              }
              const from = pickFrom.current;
              // Modules that are already selected move; anything else starts a selection rectangle.
              if (from?.grab !== undefined && (moving || Math.hypot(e.clientX - from.clientX, e.clientY - from.clientY) > 4)) {
                if (!moving) (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
                if (exact) setMoving({ x: exact.x - from.x, y: exact.y - from.y });
                return;
              }
              if (from && !drawingRect && Math.hypot(e.clientX - from.clientX, e.clientY - from.clientY) > 4) {
                setDrawingRect({ startX: from.x, startY: from.y, currentX: from.x, currentY: from.y });
                setDrawingKind("pick");
                (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
                return;
              }
              if (isPanningRef.current) {
                setPan({ x: e.clientX * unitsPerPx() - panStartRef.current.x, y: e.clientY * unitsPerPx() - panStartRef.current.y });
              } else if (drawingRect) {
                const at = toSite(canvasRef, e.clientX, e.clientY, originX, originY, scale);
                if (at) {
                  const metricX = Math.round(at.x);
                  const metricY = Math.round(at.y);
                  setDrawingRect(prev => prev ? { ...prev, currentX: metricX, currentY: metricY } : null);
                }
              } else if (draggingKeepout && keepoutDragStartRef.current) {
                const dx = (e.clientX - keepoutDragStartRef.current.mouseX) * mmPerPx();
                const dy = (e.clientY - keepoutDragStartRef.current.mouseY) * mmPerPx();
                if (Math.abs(dx) > 0.01 || Math.abs(dy) > 0.01) keepoutDragStartRef.current.moved = true;
                const nextRect = {
                  x: Math.round(keepoutDragStartRef.current.initial.x + dx),
                  y: Math.round(keepoutDragStartRef.current.initial.y + dy),
                };
                if (draggingKeepout.kind === "walkway") {
                  setWalkways(prev => updateWalkwayRect(prev, String(draggingKeepout.id), nextRect));
                } else {
                  setObstacles(prev => updateObstacleRect(prev, Number(draggingKeepout.id), nextRect));
                }
              } else if (draggingSegmentId) {
                const dx = (e.clientX - dragSegmentStartRef.current.mouseX) * mmPerPx();
                const dy = (e.clientY - dragSegmentStartRef.current.mouseY) * mmPerPx();
                const updatedPoly = dragSegmentStartRef.current.initialPoly.map(p => ({
                  x: Math.round(p.x + dx),
                  y: Math.round(p.y + dy),
                }));
                setSegments(prev => prev.map(s => s.id === draggingSegmentId ? { ...s, polygon: updatedPoly } : s));
              } else if (draggingCorner) {
                const dx = (e.clientX - dragCornerStartRef.current.mouseX) * mmPerPx();
                const dy = (e.clientY - dragCornerStartRef.current.mouseY) * mmPerPx();
                if (v2) {
                  const seg = segments.find(s => s.id === draggingCorner.segId);
                  if (!seg) return;
                  const start = dragCornerStartRef.current.initialPt, own = seg.polygon.filter((_, i) => i !== draggingCorner.cornerIndex);
                  const at = snap({ x: start.x + dx, y: start.y + dy }, { points: [], targets: [...own, ...cornersOf(seg.id)], tol: 9 * mmPerPx(), off: e.ctrlKey || e.metaKey }).at;
                  const next = { ...seg, polygon: seg.polygon.map((p, i) => (i === draggingCorner.cornerIndex ? at : p)) };
                  setSegments(prev => prev.map(s => (s.id === seg.id ? { ...s, polygon: next.polygon } : s)));
                  if (liveFill.current && !badArea(next.polygon)) setLivePanels({ id: seg.id, panels: fill(next, segments, keepClear, generate) });
                  return;
                }
                setSegments(prev => prev.map(s => {
                  if (s.id !== draggingCorner.segId) return s;
                  const newPoly = [...s.polygon];
                  newPoly[draggingCorner.cornerIndex] = {
                    x: Math.round(dragCornerStartRef.current.initialPt.x + dx),
                    y: Math.round(dragCornerStartRef.current.initialPt.y + dy),
                  };
                  return { ...s, polygon: newPoly };
                }));
              }
            }}
            onPointerCancel={endDrag}
            onPointerUp={e => {
              const picking = pickFrom.current;
              pickFrom.current = null;
              if (moving && picking?.grab !== undefined) {
                const at = toSite(canvasRef, e.clientX, e.clientY, originX, originY, scale), d = at ? { x: at.x - picking.x, y: at.y - picking.y } : moving;
                setMoving(null);
                justMoved.current = true; window.setTimeout(() => { justMoved.current = false; }, 0);
                applyEdit(moveModules(segments, selectedIds, d, keepClear, e.ctrlKey || e.metaKey ? undefined : { lead: picking.grab, tol: Math.min(400, 12 * mmPerPx()) }));
                try { (e.currentTarget as HTMLDivElement).releasePointerCapture(e.pointerId); } catch { /* ignore */ }
                return;
              }
              // A click on a module selects it right after this.
              if (picking && !drawingRect && !e.shiftKey && selectedIds.size) setSelectedIds(new Set());
              if (drawingRect) {
                const x1 = Math.min(drawingRect.startX, drawingRect.currentX);
                const y1 = Math.min(drawingRect.startY, drawingRect.currentY);
                const w = Math.abs(drawingRect.currentX - drawingRect.startX);
                const h = Math.abs(drawingRect.currentY - drawingRect.startY);
                const kind = drawingKind;
                setDrawingRect(null);
                setDrawingKind(null);
                if (kind === "pick") {
                  const whole = v2 && drawingRect.currentX >= drawingRect.startX, hit = modulesIn(segments, { x: x1, y: y1, w, h }, whole);
                  if (v2) draw.box({ x: drawingRect.startX, y: drawingRect.startY }, { x: drawingRect.currentX, y: drawingRect.currentY }, e.shiftKey);
                  setSelectedIds((prev) => new Set(e.shiftKey ? [...prev, ...hit] : hit));
                } else if (kind === "keepout" || kind === "walkway") {
                  if (isValidRect({ x: x1, y: y1, w, h }) && w > 200 && h > 200) {
                    createKeepoutFromRect(kind, x1, y1, w, h);
                  }
                } else if (w > 2000 && h > 2000) {
                  const letter = String.fromCharCode(65 + segments.length);
                  const color = SEGMENT_PALETTE[segments.length % SEGMENT_PALETTE.length];
                  const newId = `seg-${Date.now()}`;
                  const newSeg: FieldSegment = {
                    id: newId,
                    name: `${isId ? "Segmen" : "Segment"} ${letter}`,
                    color,
                    polygon: [
                      { x: x1, y: y1 },
                      { x: x1 + w, y: y1 },
                      { x: x1 + w, y: y1 + h },
                      { x: x1, y: y1 + h },
                    ],
                    orientation: "landscape",
                    tilt: 10,
                    azimuth: 0,
                    gap: 20,
                    setback: 300,
                    moduleWatts: 580,
                    moduleWidth: 2278,
                    moduleHeight: 1134,
                    panels: [],
                    visible: true,
                  };
                  const next = [...segments, newSeg];
                  setSegments(next);
                  setActiveSegmentId(newId);
                  pushHistory(next, obstacles, walkways);
                  saveDraft(next);
                  setNotice(isId ? `Segmen baru (${newSeg.name}) berhasil digambar.` : `New segment (${newSeg.name}) created.`);
                  setToolMode("select");
                }
              }
              if (draggingElecPin) {
                setDraggingElecPin(null);
                elecPinDragStartRef.current = null;
                saveDraft();
              }
              if (draggingKeepout) {
                const start = keepoutDragStartRef.current;
                if (start?.moved) {
                  // Recompute the final rectangle from the pointer-up coordinates and commit against
                  // the live refs, so the last pointer-move render cannot leave stale geometry saved.
                  const dx = (e.clientX - start.mouseX) * mmPerPx();
                  const dy = (e.clientY - start.mouseY) * mmPerPx();
                  const finalRect = {
                    x: Math.round(start.initial.x + dx),
                    y: Math.round(start.initial.y + dy),
                  };
                  const liveWalkways = start.ref.kind === "walkway"
                    ? updateWalkwayRect(walkwaysRef.current, String(start.ref.id), finalRect)
                    : walkwaysRef.current;
                  const liveObstacles = start.ref.kind === "obstacle"
                    ? updateObstacleRect(obstaclesRef.current, Number(start.ref.id), finalRect)
                    : obstaclesRef.current;
                  if (start.ref.kind === "walkway") setWalkways(liveWalkways);
                  else setObstacles(liveObstacles);
                  settleKeepouts(liveObstacles, liveWalkways);
                }
                setDraggingKeepout(null);
                keepoutDragStartRef.current = null;
              }
              if (draggingSegmentId || draggingCorner) {
                setDraggingSegmentId(null);
                setDraggingCorner(null);
                settleDrag();
              }
              isPanningRef.current = false;
              try { (e.currentTarget as HTMLDivElement).releasePointerCapture(e.pointerId); } catch { /* ignore */ }
            }}
            onWheel={e => {
              if (readUi() === "v2") {
                const m = svgRef.current?.getScreenCTM();
                if (!m) return;
                const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
                const next = Math.min(MAX_ZOOM, Math.max(0.4, zoom * Math.exp(-e.deltaY * 0.0015)));
                const about = (at: number, mid: number, off: number) => at - mid - (next / zoom) * (at - mid - off);
                setZoom(next);
                setPan({ x: about(p.x, viewBoxW / 2, pan.x), y: about(p.y, viewBoxH / 2, pan.y) });
              } else if (e.shiftKey) {
                e.preventDefault();
                const delta = e.deltaY < 0 ? 0.1 : -0.1;
                setZoom(prev => Math.min(3.5, Math.max(0.4, Number((prev + delta).toFixed(2)))));
              }
            }}
          >
            {underCanvas && <>
              <svg className="s2-under-below" viewBox={`0 0 ${viewBoxW} ${viewBoxH}`} aria-hidden="true">
                <defs><clipPath id="site-under-clip"><rect x={originX} y={originY} width={siteW * scale} height={siteH * scale} rx="4" /></clipPath></defs>
                <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`} transform-origin="center">{satellite("site-under-clip")}</g>
              </svg>
              <UnderlayCanvas items={underItems} originX={originX} originY={originY} scale={scale} view={`${zoom} ${pan.x} ${pan.y} ${fit}`} group={canvasRef} />
            </>}
            <svg
              ref={svgRef}
              viewBox={`0 0 ${viewBoxW} ${viewBoxH}`}
              style={{ width: "100%", height: "100%", display: "block" }}
            >
              <defs>
                <clipPath id="site-boundary-clip">
                  <rect
                    x={originX}
                    y={originY}
                    width={siteW * scale}
                    height={siteH * scale}
                    rx="4"
                  />
                </clipPath>
              </defs>
              <g ref={canvasRef} className="pv-lines" transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`} transform-origin="center">
                {!underCanvas && satellite()}

                {/* 1b. Image overlays (manual placement, additive to the satellite background) */}
                {!underCanvas && overlays.filter(o => o.visible).map(o => (
                  <image
                    key={o.id}
                    href={o.dataUrl}
                    x={originX + o.x * scale}
                    y={originY + o.y * scale}
                    transform={o.rot ? `rotate(${o.rot} ${originX + (o.x + o.w / 2) * scale} ${originY + (o.y + o.h / 2) * scale})` : undefined}
                    width={Math.max(1, o.w * scale)}
                    height={Math.max(1, o.h * scale)}
                    opacity={o.opacity}
                    preserveAspectRatio="none"
                    pointerEvents="none"
                  />
                ))}

                {/* 2. Site Boundary Polygon */}
                {layers.siteBoundary && (
                  <rect
                    x={originX}
                    y={originY}
                    width={siteW * scale}
                    height={siteH * scale}
                    fill={backgroundImage ? "#0f171220" : overlays.some(o => o.visible) ? "none" : "#101713"}
                    stroke="#4b5d52"
                    strokeWidth="1"
                  />
                )}

                {/* 3. Walkways (Orange Corridors) */}
                {layers.walkway && walkways.filter(w => w.visible !== false).map(w => {
                  const isSel = sameKeepout(selectedKeepout, { kind: "walkway", id: w.id });
                  return (
                  <g key={w.id}>
                    <rect
                      x={originX + w.x * scale}
                      y={originY + w.y * scale}
                      width={w.w * scale}
                      height={w.h * scale}
                      fill="#ea580c"
                      fillOpacity="0.14"
                      stroke={isSel ? "#b8f36b" : "#c2703d"}
                      strokeWidth={isSel ? 1.5 : 1}
                    />
                    <text
                      x={originX + (w.x + w.w / 2) * scale}
                      y={originY + (w.y + w.h / 2) * scale}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      fill="#fed7aa"
                      fontSize={12 * px}
                      fontWeight="500"
                      visibility={w.w * scale / px > 56 ? undefined : "hidden"}
                    >
                      {isId ? localName(w.label || "Walkway") : w.label || "Walkway"}
                    </text>
                  </g>
                  );
                })}

                {/* 4. Keepouts / Obstacles */}
                {layers.keepouts && obstacles.filter(obs => obs.visible !== false).map(obs => {
                  const isSel = sameKeepout(selectedKeepout, { kind: "obstacle", id: obs.id });
                  return (
                  <g key={obs.id}>
                    <polygon
                      points={edgeOf(obs).map((q) => `${originX + q.x * scale},${originY + q.y * scale}`).join(" ")}
                      fill={obs.type === "skylight" ? "#9fd8e8" : "#ef4444"}
                      fillOpacity="0.14"
                      stroke={isSel ? "#b8f36b" : obs.type === "skylight" ? "#8fc7d8" : "#c96060"}
                      strokeWidth={isSel ? 1.5 : 1}
                    />
                    {obs.clearMm! > 0 && <rect x={originX + (obs.x - obs.clearMm!) * scale} y={originY + (obs.y - obs.clearMm!) * scale} width={(obs.w + 2 * obs.clearMm!) * scale} height={(obs.h + 2 * obs.clearMm!) * scale} rx={obs.clearMm! * scale} fill="none" stroke="#c96060" strokeWidth={px} strokeDasharray={`${4 * px} ${3 * px}`} />}
                    <text
                      x={originX + (obs.x + obs.w / 2) * scale}
                      y={originY + (obs.y + obs.h / 2) * scale}
                      textAnchor="middle"
                      dominantBaseline="middle"
                      fill="#f3c0c0"
                      fontSize={12 * px}
                      fontWeight="500"
                      visibility={obs.w * scale / px > 56 ? undefined : "hidden"}
                    >
                      {isId ? localName(obs.label) : obs.label}
                    </text>
                  </g>
                  );
                })}

                {/* 5. Field Segments Outlines & Tags */}
                {layers.fieldSegments && segments.map(seg => {
                  if (!seg.visible || !seg.polygon || seg.polygon.length < 3 || starter) return null;
                  const ptsStr = seg.polygon.map(p => `${originX + p.x * scale},${originY + p.y * scale}`).join(" ");
                  const isActive = seg.id === activeSegment?.id || group.has(seg.id);

                  return (
                    <g key={seg.id}>
                      <polygon
                        points={ptsStr}
                        fill={isActive ? "#b8f36b" : "#8fa79a"}
                        fillOpacity={isActive ? "0.08" : "0.05"}
                        stroke={isActive ? "#b8f36b" : "#64786c"}
                        strokeWidth={isActive ? 1.5 : 0.75}
                        style={{ cursor: toolMode === "select" && !seg.panels.length ? "move" : undefined }}
                        onClick={(e) => { if (toolMode === "select") pickSegment(seg.id, e.shiftKey); }}
                        onPointerDown={e => {
                          // Inside a filled segment a drag selects modules, and a drawing tool draws; its outline still moves it.
                          if (toolMode !== "select" || seg.panels.length || e.button !== 0) return;
                          beginSegmentDrag(e, seg);
                        }}
                      />
                      <polygon
                        points={ptsStr}
                        fill="none"
                        stroke="transparent"
                        strokeWidth={(coarse ? 20 : 10) * px}
                        pointerEvents={toolMode === "select" ? "stroke" : "none"}
                        style={{ cursor: "move" }}
                        onPointerDown={e => { if (e.button === 0) beginSegmentDrag(e, seg); }}
                      />
                    </g>
                  );
                })}

                {/* 5b. Interactive Drawing Box Preview */}
                {drawingRect && (() => {
                  const isWalkway = drawingKind === "walkway";
                  const isKeepout = drawingKind === "keepout";
                  const isPick = drawingKind === "pick";
                  return (
                    <rect
                      x={originX + Math.min(drawingRect.startX, drawingRect.currentX) * scale}
                      y={originY + Math.min(drawingRect.startY, drawingRect.currentY) * scale}
                      width={Math.abs(drawingRect.currentX - drawingRect.startX) * scale}
                      height={Math.abs(drawingRect.currentY - drawingRect.startY) * scale}
                      fill={isPick ? "#9cc3f526" : isWalkway ? "#ea580c30" : isKeepout ? "#ef444430" : "#b8f36b25"}
                      stroke={isPick ? "#9cc3f5" : isWalkway ? "#f97316" : isKeepout ? "#ef4444" : "#b8f36b"}
                      strokeWidth="1"
                      strokeDasharray={isPick && drawingRect.currentX >= drawingRect.startX ? undefined : "4 3"}
                      pointerEvents="none"
                    />
                  );
                })()}

                {/* 6. PV Modules: Authentic Crystalline Solar Cells */}
                {layers.pvModules && segments.map(seg => seg.visible && (
                  <g key={seg.id} opacity={v2 && seeThrough && isTracing(activeStep, toolMode) && overlays.some((o) => o.visible) ? 0.3 : undefined} transform={v2 && draggingSegmentId === seg.id && dragSegmentStartRef.current.initialPoly[0] ? `translate(${(seg.polygon[0].x - dragSegmentStartRef.current.initialPoly[0].x) * scale} ${(seg.polygon[0].y - dragSegmentStartRef.current.initialPoly[0].y) * scale})` : undefined}>
                    <ModuleLayer panels={livePanels?.id === seg.id ? livePanels.panels : seg.panels} selected={selectedIds} scale={scale} originX={originX} originY={originY} onPick={pickModule} locate={locateRef.current.fn} />
                  </g>
                ))}

                {sunlit && !sunlit.missing.length && <ShadeMapLayer data={sunlit} px={px} scale={scale} originX={originX} originY={originY} />}
                {shown && <StrengthLayer data={shown} px={px} scale={scale} originX={originX} originY={originY} />}
                {fire && <FireLayer findings={fire.findings} clear={fire.clear} px={px} scale={scale} originX={originX} originY={originY} />}
                {layers.pvModules && <RoofMarks off={offModules(segments)} flagged={activeStep === 6 ? roof.flagged : undefined} bases={roof.bases} ladders={laddersOf(sharedDoc as any)} shaded={shade && activeSegment && !sunMap ? activeSegment.panels.filter((_, i) => shade.lost[i] * 100 > shadeLimit) : undefined} scale={scale} originX={originX} originY={originY} />}

                {moving && <path pointerEvents="none" transform={`translate(${originX + moving.x * scale} ${originY + moving.y * scale}) scale(${scale})`} d={segments.flatMap((s) => s.panels).filter((p) => selectedIds.has(p.id)).map(outline).join("")} fill="#b8f36b33" stroke="#b8f36b" strokeWidth={1.25} vectorEffect="non-scaling-stroke" />}

                {/* 6b. Segment names and corner handles, above the modules so they stay readable */}
                {layers.fieldSegments && segments.map(seg => {
                  if (!seg.visible || !seg.polygon || seg.polygon.length < 3 || starter) return null;
                  const isActive = seg.id === activeSegment?.id;
                  const xs = seg.polygon.map(p => p.x), ys = seg.polygon.map(p => p.y);
                  const x = originX + Math.min(...xs) * scale, y = originY + Math.min(...ys) * scale;
                  const w = (Math.max(...xs) - Math.min(...xs)) * scale / px, h = (Math.max(...ys) - Math.min(...ys)) * scale / px;
                  const name = shortName(seg.name), tag = isActive ? name : /^Segmen (.{1,3})$/.exec(name)?.[1] ?? name.match(/\d+/)?.[0] ?? name.slice(0, 3);
                  const wide = tag.length * 7 + 10;
                  return (
                    <g key={`tag-${seg.id}`}>
                      {layers.segmentLabels !== false && (isActive || (w > wide + 12 && h > 30)) && (
                        <g transform={`translate(${x} ${isActive && v2 && w < 250 ? y - 18 * px : y}) scale(${px})`} pointerEvents="none">
                          <rect x={isActive ? 0 : 3} y={isActive ? -24 : 3} width={wide} height={17} rx={2} fill="#0c100f" fillOpacity={0.85} />
                          <text x={(isActive ? 0 : 3) + wide / 2} y={isActive ? -11.5 : 15.5} textAnchor="middle" fill={isActive ? "#b8f36b" : "#cfdad3"} fontSize={12} fontWeight={500}>{tag}</text>
                        </g>
                      )}
                      {isActive && seg.polygon.map((pt, idx) => (
                        <g
                          key={idx}
                          transform={`translate(${originX + pt.x * scale} ${originY + pt.y * scale}) scale(${px})`}
                          style={{ cursor: "crosshair" }}
                          onPointerDown={e => {
                            if (e.button !== 0) return;
                            e.stopPropagation();
                            beginCornerDrag(seg);
                            setDraggingCorner({ segId: seg.id, cornerIndex: idx });
                            dragCornerStartRef.current = { mouseX: e.clientX, mouseY: e.clientY, initialPt: { ...pt } };
                            (e.currentTarget as any).setPointerCapture(e.pointerId);
                          }}
                        >
                          {/* Small to look at, large enough to grab. */}
                          <circle r={coarse ? 20 : 12} fill="transparent" />
                          <rect x={coarse ? -5.5 : -3.5} y={coarse ? -5.5 : -3.5} width={coarse ? 11 : 7} height={coarse ? 11 : 7} fill="#0c100f" stroke="#b8f36b" strokeWidth={1.25} />
                        </g>
                      ))}
                    </g>
                  );
                })}

                {layers.equipment !== false && shownLines.map((l) => (
                  <g key={l.id} pointerEvents="none" className="roof-line">
                    <polyline points={l.points.map((p) => `${originX + p.x * scale},${originY + p.y * scale}`).join(" ")} fill="none" stroke={LINE_KINDS[l.kind].color} strokeWidth={2 * px} strokeDasharray={l.proposed ? `${6 * px} ${4 * px}` : undefined} />
                    {l.kind !== "tray" && l.points.map((p, i) => <circle key={i} cx={originX + p.x * scale} cy={originY + p.y * scale} r={2.5 * px} fill="#0c100f" stroke={LINE_KINDS[l.kind].color} strokeWidth={1.25 * px} />)}
                  </g>
                ))}

                {/* What the second panel points at. Not the selection: Delete must never reach it. */}
                {pickedPath && <path d={pickedPath} transform={`translate(${originX} ${originY}) scale(${scale})`} fill="#b8f36b" fillOpacity={0.35} stroke="#b8f36b" strokeWidth={2} vectorEffect="non-scaling-stroke" pointerEvents="none" className="layout-picked" />}

                {/* 7. Keepout hit layer — above modules so small walkways/obstacles stay selectable */}
                {toolMode === "select" && keepoutViews
                  .filter(v => v.visible && ((v.kind === "walkway" && layers.walkway) || (v.kind === "obstacle" && layers.keepouts)))
                  .map(v => (
                    <rect
                      key={`keepout-hit-${v.key}`}
                      x={originX + v.x * scale}
                      y={originY + v.y * scale}
                      width={Math.max(2, v.w * scale)}
                      height={Math.max(2, v.h * scale)}
                      fill="transparent"
                      pointerEvents="all"
                      style={{ cursor: "move" }}
                      onPointerDown={e => {
                        e.stopPropagation();
                        beginKeepoutDrag(e, v);
                      }}
                    />
                  ))}
                {/* 8. Electrical Wiring Overlay: DC/AC Routing + Draggable Inverter (AC/DC) & MDP Pins */}
                {(activeStep === 4 || (v2 && layers.equipment !== false && allPanels.length > 0)) && (
                  <g className="electrical-wiring-layer" pointerEvents={toolMode === "select" ? undefined : "none"}>
                    {/* DC String Routing Lines (panel cluster -> inverter) */}
                    {activeStep === 4 && allPanels.map((p) => {
                      const cIdx = electricalSolution.panelClusterMap.get(p.id) ?? 0;
                      const invPin = electricalSolution.inverterPins[cIdx];
                      if (!invPin) return null;
                      const px = originX + (p.x + p.w / 2) * scale;
                      const py = originY + (p.y + p.h / 2) * scale;
                      const ix = originX + invPin.x * scale;
                      const iy = originY + invPin.y * scale;
                      return (
                        <polyline
                          key={`dc-wire-${p.id}`}
                          points={`${px},${py} ${px},${iy} ${ix},${iy}`}
                          fill="none"
                          stroke="#22c55e"
                          strokeOpacity="0.4"
                          strokeWidth="0.75"
                          pointerEvents="none"
                        />
                      );
                    })}

                    {/* AC Feeder Lines (each inverter -> MDP / PLN) */}
                    {electricalSolution.acPanels.flatMap((q) => q.units.map((u) => ({ q, invPin: electricalSolution.inverterPins[u] }))).map(({ q, invPin }) => {
                      const ix = originX + invPin.x * scale;
                      const iy = originY + invPin.y * scale;
                      const mx = originX + q.x * scale;
                      const my = originY + q.y * scale;
                      return (
                        <polyline
                          key={`ac-wire-${invPin.id}`}
                          points={`${ix},${iy} ${mx},${iy} ${mx},${my}`}
                          fill="none"
                          stroke="#38bdf8"
                          strokeWidth="1.25"
                          pointerEvents="none"
                        />
                      );
                    })}

                    {electricalSolution.acPanels.length > 1 && electricalSolution.acPanels.map((q, k) => (
                      <g key={`acdb-${k}`} pointerEvents="none" transform={`translate(${originX + q.x * scale}, ${originY + q.y * scale}) scale(${pin})`}>
                        <rect x={-24} y={-9} width={48} height={18} rx={3} fill="#0284c7" stroke="#ffffff" />
                        <text y={3.5} textAnchor="middle" fontSize="9" fontWeight="700" fill="#ffffff">ACDB-{k + 1}</text>
                      </g>
                    ))}

                    {/* Combiner Boxes (if needed) */}
                    {activeStep === 4 && electricalSolution.stringGroups
                      .filter((g) => g.useCombiner && g.combinerPos)
                      .map((g) => {
                        const cx = originX + g.combinerPos!.x * scale;
                        const cy = originY + g.combinerPos!.y * scale;
                        return (
                          <g key={`cb-${g.inverterIndex}`} pointerEvents="none">
                            <rect
                              x={cx - 6}
                              y={cy - 6}
                              width="12"
                              height="12"
                              rx="2"
                              fill="#f8fafc"
                              stroke="#0f172a"
                              strokeWidth="1.5"
                            />
                            <text x={cx} y={cy + 3} textAnchor="middle" fontSize="6.5" fontWeight="900" fill="#0f172a">
                              CB
                            </text>
                          </g>
                        );
                      })}

                    {/* Draggable Inverter (AC/DC) Pins */}
                    {electricalSolution.inverterPins.map((unit, idx) => {
                      const cx = originX + unit.x * scale;
                      const cy = originY + unit.y * scale;
                      return (
                        <g
                          key={unit.id}
                          style={{ cursor: "grab" }}
                          transform={`translate(${cx}, ${cy}) scale(${pin})`}
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            setPick({ kind: "inverter", index: idx, ids: allPanels.filter((p) => (electricalSolution.panelClusterMap.get(p.id) ?? 0) === idx).map((p) => p.id) });
                            setDraggingElecPin({ kind: "inverter", index: idx });
                            elecPinDragStartRef.current = {
                              mouseX: e.clientX,
                              mouseY: e.clientY,
                              initialX: unit.x,
                              initialY: unit.y,
                            };
                          }}
                        >
                          <title>{unit.userDragged ? unit.label : `${unit.label}, ditempatkan otomatis. Geser untuk mengubah.`}</title>
                          <rect x={-20} y={-9} width={40} height={18} rx={3} fill="#0d9488" stroke="#ffffff" />
                          <text y={3.5} textAnchor="middle" fontSize="9" fontWeight="700" fill="#ffffff">{unit.label}</text>
                        </g>
                      );
                    })}

                    {/* Draggable MDP / PLN Interconnect Pin */}
                    {(() => {
                      const mx = originX + electricalSolution.mdpPin.x * scale;
                      const my = originY + electricalSolution.mdpPin.y * scale;
                      return (
                        <g
                          style={{ cursor: "grab" }}
                          transform={`translate(${mx}, ${my}) scale(${pin})`}
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            setDraggingElecPin({ kind: "mdp" });
                            elecPinDragStartRef.current = {
                              mouseX: e.clientX,
                              mouseY: e.clientY,
                              initialX: electricalSolution.mdpPin.x,
                              initialY: electricalSolution.mdpPin.y,
                            };
                          }}
                        >
                          <rect
                            x={-24}
                            y={-11}
                            width="48"
                            height="22"
                            rx="4"
                            fill="#0284c7"
                            stroke="#ffffff"
                            strokeWidth="1"
                          />
                          <text y={3.5} textAnchor="middle" fontSize="9" fontWeight="700" fill="#ffffff">
                            {electricalSolution.acPanels.length > 1 ? "PLN" : "ACDB"}
                          </text>
                        </g>
                      );
                    })()}
                    {v2 && <PlanEquipmentLayer doc={sharedDoc} solution={electricalSolution} session={session} X={(mm) => originX + mm * scale} Y={(mm) => originY + mm * scale} size={pin} mmPerPx={mmPerPx} />}
                  </g>
                )}
                {v2 && !starter && toolMode === "select" && activeSegment?.visible && activeStep !== 4 && layers.fieldSegments && !draggingSegmentId && (
                  <AreaHandles key={activeSegment.id} polygon={activeSegment.polygon} px={px} X={(mm) => originX + mm * scale} Y={(mm) => originY + mm * scale} host={wrapRef.current} dragging={!!draggingCorner}
                    onLength={(i, mm) => reshape(activeSegment, setEdge(activeSegment.polygon, i, mm))}
                    onSplit={(e, i, at) => {
                      beginCornerDrag(activeSegment);
                      const polygon = [...activeSegment.polygon.slice(0, i + 1), at, ...activeSegment.polygon.slice(i + 1)];
                      setSegments(prev => prev.map(s => (s.id === activeSegment.id ? { ...s, polygon } : s)));
                      setDraggingCorner({ segId: activeSegment.id, cornerIndex: i + 1 });
                      dragCornerStartRef.current = { mouseX: e.clientX, mouseY: e.clientY, initialPt: at };
                      wrapRef.current?.setPointerCapture(e.pointerId);
                    }} />
                )}
                {v2 && isDraftTool(toolMode) && (
                  <DraftLayer key={toolMode} tool={toolMode} px={px} X={(mm) => originX + mm * scale} Y={(mm) => originY + mm * scale} locate={locateRef.current.fn} mmPerPx={mmPerPx}
                    host={wrapRef.current} targets={cornersOf(null)} mids={midsOf()} draftTargets={draftCorners(draft)} under={draw.snapOn ? under : undefined} scaleUnder={draw.snapOn ? draftUnder : undefined} kinds={draw.snaps} panHeld={() => isSpacePressedRef.current} ghost={toolMode === "place" ? clipOutline() : null} scaleName={draft?.name} canTurn={!backgroundImage}
                    onArea={addArea} onRect={(kind, p) => createKeepoutFromRect(kind, p[0].x, p[0].y, p[2].x - p[0].x, p[2].y - p[0].y)} onLine={addLine} onScale={scaleDraft} onPlace={placeCopy} onLeave={() => setToolMode("select")} />
                )}
                {v2 && <DrawLayer draw={draw} scale={scale} originX={originX} originY={originY} px={px} locate={locateRef.current.fn} host={wrapRef.current} panHeld={() => isSpacePressedRef.current}
                  idle={!underMode && toolMode === "select"} panning={toolMode === "pan"} keepout={selectedKeepout ? { k: selectedKeepout.kind === "obstacle" ? "b" : "w", id: String(selectedKeepout.id) } : null} />}
                {v2 && dxfReview && <DxfBackMarks review={dxfReview} X={(mm) => originX + mm * scale} Y={(mm) => originY + mm * scale} px={px} />}
                {v2 && underMode && draft && <UnderlayTool key={`${underMode}:${draft.id}`} mode={underMode} target={{ o: draft, g: geoms.get(draft.id) }} others={placedUnder.filter((u) => u.o.id !== draft.id && u.o.visible)} targets={cornersOf(null).filter((p) => !draftCorners(draft).some((q) => q.x === p.x && q.y === p.y))}
                  X={(mm) => originX + mm * scale} Y={(mm) => originY + mm * scale} px={px} locate={locateRef.current.fn} mmPerPx={mmPerPx} host={wrapRef.current} panHeld={() => isSpacePressedRef.current}
                  onMove={(dx, dy) => { applyOverlays(overlays.map((o) => (o.id === draft.id ? { ...o, x: Math.round(o.x + dx), y: Math.round(o.y + dy) } : o))); setUnderMode(null); }} onTake={takeUnder} onLeave={() => setUnderMode(null)}
                  onAlign={(p, q, fit) => {
                    const next = alignOverlay(draft, p, q, fit);
                    if ("why" in next) { setNotice(next.why); return; }
                    applyOverlays(overlays.map((o) => (o.id === draft.id ? next : o))); setUnderMode(null); setNotice("Gambar acuan diluruskan. Ctrl+Z mengembalikannya.");
                  }} />}
                {alikeShown.map((h) => <rect key={`${h.x}:${h.y}`} x={originX + h.x * scale} y={originY + h.y * scale} width={h.w * scale} height={h.h * scale} fill="#f2b544" fillOpacity={0.2} stroke="#f2b544" strokeWidth={1.5 * px} strokeDasharray={`${4 * px} ${3 * px}`} style={{ cursor: "pointer" }}
                  onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); setAlike((a) => a && { ...a, hits: a.hits.filter((x) => x !== h) }); }} />)}
                <CanvasPeers session={session} toX={(mm) => originX + mm * scale} toY={(mm) => originY + mm * scale} outline={outlineOf} />
              </g>

              {/* ── Overlays: Scale Bar & North Compass ── */}
              {/* Compass Rose */}
              <g transform={`translate(${viewBoxW - 55 / fit}, ${viewBoxH - 85 / fit}) scale(${1 / fit})`}>
                <circle cx="20" cy="20" r="18" fill="#101713" fillOpacity="0.9" stroke="#4b5d52" strokeWidth="1" />
                <g transform={`rotate(${northDeg} 20 20)`}>
                  <path d="M 20 9 L 23 20 L 20 18 L 17 20 Z" fill="#e8eee9" />
                  <path d="M 20 31 L 23 20 L 20 18 L 17 20 Z" fill="#5f7167" />
                  <text x="20" y="-1" textAnchor="middle" fill="#e8eee9" fontSize="12" fontWeight="700">U</text>
                </g>
              </g>

              {/* Metric Scale Bar */}
              <g transform={`translate(${viewBoxW - 140 / fit}, ${viewBoxH - 36 / fit}) scale(${1 / fit})`}>
                <rect width="125" height="28" rx="2" fill="#101713" fillOpacity="0.9" />
                <path d={`M${112 - barUnits * fit} 18 V22 H112 V18`} fill="none" stroke="#cfdad3" strokeWidth="1" />
                <text x="112" y="14" textAnchor="end" fill="#cbd5e1" fontSize="12" fontWeight="500">{barM.toLocaleString("id-ID")} m</text>
              </g>
            </svg>
          </div>
  );
  const keepoutItem = keepoutViews.find((v) => sameKeepout(v, selectedKeepout)) ?? null;
  const keepoutPane = readUi() === "v2" ? (
            <>
            <KeepoutInspector key={keepoutItem?.key} item={keepoutItem} onRemove={() => keepoutItem && deleteKeepout(keepoutItem)}
              onChange={(patch) => { if (keepoutItem) { patchKeepout(keepoutItem, patch); commitKeepoutEdit(); } }} />
            {keepoutItem && keepoutItem.type !== "skylight" && <ObstacleShape key={`shape-${keepoutItem.key}`} item={keepoutItem} onChange={(patch) => { patchKeepout(keepoutItem, patch); commitKeepoutEdit(); }} />}
            <WalkwayHelp segments={segments} walkways={walkways} onAdd={(list) => { const next = [...walkways, ...list]; setWalkways(next); settleKeepouts(obstacles, next); setNotice(`${list.length} jalur jalan dipasang.`); }} />
            {keepoutItem?.kind === "obstacle" && <Section title="Penghalang serupa">
              {!draft ? <p className="s2-note">Buka foto drone, PDF, atau DXF sebagai gambar acuan untuk mencari penghalang yang mirip.</p>
              : !alike ? <button type="button" className="s2-btn is-wide" onClick={() => void findAlike()}>Cari yang serupa di gambar acuan</button>
              : <>
                <label className="s2-field">Kemiripan minimal {Math.round(alike.least * 100)}%
                  <input type="range" min="0.5" max="0.95" step="0.05" value={alike.least} onChange={(e) => setAlike({ ...alike, least: Number(e.target.value) })} />
                </label>
                <button type="button" className="s2-btn is-wide" disabled={!alikeShown.length} onClick={addAlike}>Tambah {alikeShown.length.toLocaleString("id-ID")} penghalang</button>
                <p className="s2-note">Klik kotak putus-putus di gambar untuk melewatinya. Ukuran dan tingginya disalin dari penghalang ini, jadi periksa lagi.</p>
                <button type="button" className="s2-link" onClick={() => setAlike(null)}>Batal</button>
              </>}
            </Section>}
            </>
  ) : (
            <KeepoutsPanel
              walkways={walkways}
              obstacles={obstacles}
              selected={selectedKeepout}
              toolMode={toolMode}
              onTool={(tool: KeepoutTool) => setToolMode(tool)}
              onFocus={focusKeepout}
              onToggleVisibility={toggleKeepoutVisibility}
              onDelete={deleteKeepout}
              onUpdate={patchKeepout}
              onCommit={commitKeepoutEdit}
            />
  );
  const wiringPane = (
            <ElectricalWiringPanel
              config={electricalConfig}
              solution={electricalSolution}
              onChange={changeElectrical}
              onAutoRecommend={handleAutoRecommendInverter}
              onResetPins={() => {
                setElectricalConfig(prev => ({ ...prev, inverterPins: [], mdpPin: null, heldPins: null }));
                setNotice(isId ? "Posisi inverter dan panel AC kembali otomatis." : "Inverter & MDP pins reset to auto K-Means centroids.");
              }}
            />
  );
  const enginePane = (
            <EngineRunPanel
              projectId={projectId}
              projectName={projectName ?? ""}
              layout={{ settings, segments, walkways, obstacles, site, backgroundImage, overlays }}
              inputs={engineInputs}
              onInputs={setEngineInputs}
              section="electrical"
            />
  );
  const advancedPane = (
            <AdvancedPanel
              projectId={projectId}
              layout={{ settings, segments, walkways, obstacles, site, backgroundImage, overlays }}
              inputs={engineInputs}
              onInputs={setEngineInputs}
              overlays={overlays}
              onOverlays={applyOverlays}
            />
  );
  const mapModal = (
      <GoogleMapsModal
        isOpen={isMapsModalOpen}
        onClose={() => setIsMapsModalOpen(false)}
        onApply={handleGoogleMapsApply}
        autoApply={starter && !obstacles.length && !walkways.length}
        initialWidthMm={site?.boxes?.[0]?.widthM ? site.boxes[0].widthM * 1000 : starter ? defaults.areaWidth : settings.areaWidth}
        initialHeightMm={site?.boxes?.[0]?.heightM ? site.boxes[0].heightM * 1000 : starter ? defaults.areaHeight : settings.areaHeight}
        initialPolygonPoints={site?.polygonPoints}
        initialRotationDeg={site?.rotationDeg}
        initialCenter={site?.coordinates}
        initialBoxes={site?.boxes}
        initialCropPaddingM={site?.cropPaddingM}
      />
  );

  if (v2) {
    const pane: Pane = activeStep === 1 ? "image" : activeStep === 3 ? "keepout" : activeStep === 4 ? "wiring" : activeStep === 6 ? "kit" : activeStep === 7 ? "draw" : "segment";
    const setSiteAndSave = (next: Site) => { setSite(next); saveDraft(segments, obstacles, walkways, next); };
    const patchSegment = (patch: Partial<FieldSegment>) => {
      if (!activeSegment) return;
      const next = refit(segments.map((s) => (s.id === activeSegment.id || (group.has(s.id) && !("polygon" in patch || "name" in patch || "panels" in patch)) ? { ...s, ...patch } : s)));
      store(next);
    };
    const imagePane = (
      <>
        <Section title="Gambar acuan">
          <UnderlayPanel list={overlays} geoms={geoms} loading={geomsLoading} failed={geomsFailed} active={draft?.id ?? null} busy={underBusy} pages={(draft && draftFile.current.get(draft.id)) || null} seeThrough={seeThrough} onSeeThrough={setSeeThrough}
            onPick={(id) => { if (toolMode === "scale" && id !== draft?.id) pickTool("select"); setActiveUnder(id); setUnderMode(null); }} onFile={(f) => void addDraft(f)} onReload={reloadUnder} onRefs={(id, files) => void addRefs(id, files)} onAlign={(id) => startUnder(id, "align")}
            onChange={applyOverlays} onDraftChange={setOverlays} onSettle={() => applyOverlays(overlays)} onRemove={removeUnder}
            onMove={(id) => startUnder(id, "move")} onTake={(id) => startUnder(id, "take")} onScale={(id) => { setActiveUnder(id); pickTool("scale"); }}
            onPage={(n) => { const f = draft && draftFile.current.get(draft.id); if (f) void addDraft(f.file, n, draft.id); }} />
        </Section>
        <Section title="Ubahan dari CAD">
          <DxfBackPanel review={dxfReview} onPick={() => dxfInput.current?.click()} onChange={setDxfReview} onApply={applyBack} />
        </Section>
        <Section title="Citra peta">
          <button type="button" className="s2-btn is-wide" onClick={() => setIsMapsModalOpen(true)}><MapPin size={14} aria-hidden="true" />{backgroundImage ? "Ubah area peta" : "Ambil dari peta"}</button>
          {backgroundImage && <>
            <label className="s2-field">Opasitas {Math.round(backgroundOpacity * 100)}%
              <input type="range" min="0.1" max="1" step="0.05" value={backgroundOpacity} onChange={(e) => setBackgroundOpacity(Number(e.target.value))} onPointerUp={() => saveDraft()} onKeyUp={() => saveDraft()} />
            </label>
            {site && <NumberField label="Putar" unit="°" digits={1} min={0} max={360} value={site.rotationDeg || 0} onCommit={(v) => setSiteAndSave({ ...site, rotationDeg: v % 360 })} />}
            <button type="button" className="s2-link" onClick={() => { setBackgroundImage(""); saveDraft(segments, obstacles, walkways, site, ""); }}>Hapus citra</button>
          </>}
        </Section>
      </>
    );
    return (
      <>
        <LayoutFrame
          session={session}
          segments={starter ? [] : segments}
          keepouts={keepoutViews}
          activeSegment={activeSegment?.id ?? null}
          activeKeepout={selectedKeepout}
          areaM2={totalRoofArea}
          coords={site?.coordinates ? `${site.coordinates.lat.toFixed(4)}, ${site.coordinates.lng.toFixed(4)}` : null}
          tool={toolMode}
          pane={pane}
          layers={layers as unknown as Record<string, boolean>}
          zoom={zoom}
          canUndo={historyIndex > 0}
          canRedo={historyIndex < history.length - 1}
          hasImage={!!backgroundImage}
          notice={notice}
          canvas={canvas}
          picked={selectedIds.size}
          onDeletePicked={deleteSelected}
          onOmitPicked={() => omitPicked()}
          onUnpick={() => setSelectedIds(new Set())}
          side={pane === "draw" ? <DrawPanel draw={draw} /> : pane === "image" ? imagePane : pane === "keepout" ? keepoutPane : pane === "wiring" ? <><WiringPane solution={electricalSolution} config={electricalConfig} moved={!!electricalConfig.inverterPins?.length || !!electricalConfig.mdpPin} onChange={changeElectrical} onTray={() => pickTool("tray")} go={go ?? (() => {})}
            onReset={() => { setElectricalConfig((prev) => ({ ...prev, inverterPins: [], mdpPin: null, heldPins: null })); setNotice("Posisi inverter dan panel AC kembali otomatis."); }} /><PlanEquipmentPanel doc={sharedDoc} solution={electricalSolution} session={session} /></> : pane === "kit" ? (
            <>
            <RoofKitPanel layout={{ ...sharedDoc, segments, obstacles }} ground={settings.system === "Ground-mounted"} canPropose={allPanels.length > 0}
              onDraw={(kind) => pickTool(kind)} onSkylight={() => pickTool("skylight")} onPropose={proposeKit}
              onAccept={() => changeLines(Object.fromEntries(Object.entries(linesRef.current).map(([id, { proposed: _p, ...l }]) => [id, l])))}
              onRemove={(id) => { const { [id]: _gone, ...left } = linesRef.current; changeLines(left); }} onKit={saveKit} /><RoofExtras session={session} layout={{ ...sharedDoc, segments, obstacles, walkways, roofLines, settings }} ground={settings.system === "Ground-mounted"} supports={roof.supports} /></>
          ) : activeSegment && (
            <><WalkwayHelp segments={segments} walkways={walkways} onAdd={(list) => { const next = [...walkways, ...list]; setWalkways(next); settleKeepouts(obstacles, next); setNotice(`${list.length} jalur jalan dipasang.`); }} />
            <SegmentInspector
              key={activeSegment.id}
              seg={activeSegment}
              bounds={segBounds}
              starter={starter}
              boxy={activeSegment.polygon.length === 4 && activeSegment.polygon.every((p, i, all) => { const q = all[(i + 1) % 4]; return p.x === q.x || p.y === q.y; })}
              onChange={(key, value) => patchSegment({ [key]: value })}
              onPatch={patchSegment}
              others={segments.length - 1}
              lat={site?.coordinates?.lat ?? null}
              ground={settings.system === "Ground-mounted"}
              north={north}
              shade={shade}
              onShadeTrim={trimShade}
              limit={shadeLimit}
              onLimit={setShadeLimit}
              omitted={offOf(activeSegment).length}
              extra={!starter && settings.system !== "Ground-mounted" && <Heights seg={activeSegment} session={session} doc={sharedDoc} onParapets={(parapets) => patchSegment({ parapets })} />}
              onRestore={() => store(restoreModules(segments, new Set(offOf(activeSegment).map((o) => o.id))))}
              onFillAll={() => fillSegments(segments)}
              onCopy={copyToAll}
              onFitMap={site ? fitSegmentToMap : undefined}
              onModule={handleSelectModulePreset}
              onSize={handleUpdateSegmentGeometry}
              onMove={(x, y) => reshape(activeSegment, moveBy(activeSegment.polygon, x * 1000 - segBounds.x, y * 1000 - segBounds.y))}
              onFill={() => handleGenerateSegmentPanels(activeSegment.id)}
              onClear={() => handleClearSegmentPanels(activeSegment.id)}
              onRemove={() => handleDeleteSegment(activeSegment.id)}
              onToggle={() => handleToggleSegmentVisibility(activeSegment.id)}
            /></>
          )}
          onTool={pickTool}
          onPane={(next) => setActiveStep({ image: 1, segment: 2, keepout: 3, wiring: 4, advanced: 5, kit: 6, draw: 7 }[next])}
          group={group} onUngroup={() => setPickedSegments(new Set())} onRemoveGroup={() => removeSegments([...group])} onCommand={() => setTyping(true)}
          onSegment={(id, add) => { setMapFields(true); pickSegment(id, add); setSelectedKeepout(null); setActiveStep(2); }}
          onKeepout={(k) => { setMapFields(true); focusKeepout({ kind: k.kind, id: k.id }); setActiveStep(3); }}
          onAdd={() => pickTool("polygon")}
          onZoom={(next) => setZoom(Math.min(MAX_ZOOM, Math.max(0.4, next)))}
          onFit={() => { setZoom(1); setPan({ x: 0, y: 0 }); }}
          onUndo={() => { draw.cancel(); handleUndo(); }}
          onRedo={() => { draw.cancel(); handleRedo(); }}
          map={map}
          onPickMap={(k) => { setMap(k); setMapFields(false); setMapCheck(null); setTrySpeed(null); }}
          showFields={mapFields}
          onShowFields={setMapFields}
          mapLine={sunMap ? <MapLine title="Bayangan" keys={sunlit && !sunlit.missing.length ? SHADE_CLASSES.map((c, i) => ({ color: c.color, label: c.label, count: shadeSummary(sunlit.lost)?.counts[i] ?? 0 })) : undefined} note={sunlit?.missing.length ? "tinggi belum diisi" : undefined} onOpen={() => setMapFields(false)} />
            : shown ? <MapLine title={`${mapCheck ? CHECK_LABEL[mapCheck] : "Kekuatan atap"}${shown.rail.length ? ", susunan rel gagal" : ""}`} keys={STRENGTH_CLASSES.map((c, i) => ({ color: c.color, label: c.short, hatch: c.hatch, count: shown.modules.filter((m) => strengthClass(m) === i).length }))} onOpen={() => setMapFields(false)} />
              : fire ? <MapLine title="Risiko kebakaran" note={`${fire.findings.filter((f) => f.level === "fail").length} dilanggar, ${fire.findings.filter((f) => f.level === "missing").length} belum ada data`} onOpen={() => setMapFields(false)} /> : null}
          mapPanel={sunMap ? <ShadeLegend data={sunlit} onHeights={() => setActiveStep(3)} onClose={() => setMap(null)} />
            : held && mapDoc ? <StrengthPanel data={held} view={shown!} check={mapCheck} onCheck={setMapCheck} design={mapDesign!} layout={mapDoc} project={mapProject} picked={selectedIds.size === 1 ? [...selectedIds][0] : null} speed={trySpeed} onSpeed={setTrySpeed} onApply={(fix) => { variantStep(fix.forth, fix.back); setNotice(`${fix.label}. Ctrl+Z untuk membatalkan.`); }} onGo={jump} onClose={() => setMap(null)} />
              : fire && mapDoc ? <FirePanel findings={fire.findings} layout={mapDoc} session={session} onShow={(boxes) => { const xs = boxes.flatMap((b) => [b.x, b.x + b.w]), ys = boxes.flatMap((b) => [b.y, b.y + b.h]); zoomTo.current({ x: Math.min(...xs) - 3000, y: Math.min(...ys) - 3000 }, { x: Math.max(...xs) + 3000, y: Math.max(...ys) + 3000 }); }} onGo={jump} onClose={() => setMap(null)} /> : null}
          onLayer={(key) => setLayers((prev) => ({ ...prev, [key]: !prev[key as keyof LayerState] }))}
          onMap={() => setIsMapsModalOpen(true)}
          starter={starter}
          onDraft={(file) => void addDraft(file)}
          onCopy={copyPicked}
          canCopy={!!selectedKeepout || !starter}
          overlay={<>{!sunMap && roof.broken.length > 0 && activeStep !== 6 && toolMode === "select" && selectedIds.size === 0 && <button type="button" className="s2-rule-chip" title={roof.broken.join(" ")} onClick={() => { setActiveStep(6); void reveal({ at: "Periksa jalur dan tepi" }); }}><TriangleAlert size={14} aria-hidden="true" />{roof.broken.length > 1 ? `${roof.broken.length} aturan atap dilanggar` : roof.broken[0]}<b>Lihat</b></button>}{v2 && <VariantTabs onStep={variantStep} onUndo={handleUndo} session={session} doc={sharedDoc} project={projectId ? ({ id: projectId, name: projectName ?? "Proyek", type: settings.system, ...place } as any) : null} />}<input ref={dxfInput} type="file" accept=".dxf,.dwg" hidden aria-label="DXF yang sudah diedit" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void readBack(f); }} />
            <input ref={reloadInput} type="file" accept="image/*,application/pdf,.pdf,.dxf,.dwg" hidden aria-label="Muat ulang gambar acuan" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void addDraft(f, draftFile.current.get(reloading.current)?.page, reloading.current); }} />{menu && <CanvasMenu at={menu} onClose={() => setMenu(null)} items={menuItems(menu)} />}{typing && <CommandBox initial={typeof typing === "string" ? typing : ""} commands={draw.commands(commands())} onClose={() => setTyping(false)} />}</>}
          onDxf={handleExportDxf}
          onDwg={() => void handleExportDwg()}
          onDxfBack={() => { setActiveStep(1); setTimeout(() => dxfInput.current?.click()); }}
          onCsv={handleExportCsv}
        />
        {mapModal}
      </>
    );
  }

  return (
    <section className="pv-studio-wrap">
      {/* ─── TOP APP BAR / HEADER & STATS ─── */}
      <div className="pv-studio-topbar">
        <div className="pv-studio-title-area">
          <div className="pv-studio-tag">
            <span className="dot" />
            <span>PV LAYOUT 2D STUDIO</span>
          </div>
          <h1 className="pv-studio-project-name">
            {projectName ? `Project: ${projectName}` : "Project: Proyek PLTS"}
          </h1>
        </div>

        {/* 4 Key Stat Badges */}
        <div className="pv-studio-kpis">
          <div className="pv-kpi-badge">
            <div className="icon-wrap"><Grid2X2 size={16} /></div>
            <div className="kpi-info">
              <span className="kpi-label">Total Modul</span>
              <strong className="kpi-val">{totalModul} modul</strong>
            </div>
          </div>

          <div className="pv-kpi-badge">
            <div className="icon-wrap"><Zap size={16} /></div>
            <div className="kpi-info">
              <span className="kpi-label">Kapasitas DC</span>
              <strong className="kpi-val" style={{ color: "var(--green, #b8f36b)" }}>
                {totalCapacityKwp.toFixed(2)} kWp
              </strong>
            </div>
          </div>

          <div className="pv-kpi-badge">
            <div className="icon-wrap"><Maximize2 size={16} /></div>
            <div className="kpi-info">
              <span className="kpi-label">Luas Modul</span>
              <strong className="kpi-val" style={{ color: "#38bdf8" }}>
                {totalModuleArea.toFixed(2)} m²
              </strong>
            </div>
          </div>

          <div className="pv-kpi-badge">
            <div className="icon-wrap"><Activity size={16} /></div>
            <div className="kpi-info">
              <span className="kpi-label">Utilisasi Area</span>
              <strong className="kpi-val" style={{ color: areaUtilizationPct > 70 ? "#10b981" : "#f59e0b" }}>
                {areaUtilizationPct.toFixed(1)} %
              </strong>
            </div>
          </div>
        </div>
      </div>

      {/* ─── 5-STEP WORKFLOW RIBBON ─── */}
      <nav className="pv-step-ribbon">
        <button
          type="button"
          className={`pv-step-btn ${activeStep === 1 ? "is-active" : ""}`}
          onClick={() => {
            setActiveStep(1);
            setIsMapsModalOpen(true);
          }}
        >
          <span className="pv-step-num">1</span>
          <MapPin size={14} />
          <span>Site (GIS)</span>
        </button>

        <button
          type="button"
          className={`pv-step-btn ${activeStep === 2 ? "is-active" : ""}`}
          onClick={() => setActiveStep(2)}
        >
          <span className="pv-step-num">2</span>
          <Grid2X2 size={14} />
          <span>Mechanical</span>
        </button>

        <button
          type="button"
          className={`pv-step-btn ${activeStep === 3 ? "is-active" : ""}`}
          onClick={() => {
            setActiveStep(3);
            setToolMode("keepout");
            setNotice(isId ? "Mode Rintangan / Keepout aktif. Klik kanvas untuk menandai rintangan." : "Keepout mode active.");
          }}
        >
          <span className="pv-step-num">3</span>
          <Ban size={14} />
          <span>Keepouts</span>
        </button>

        <button
          type="button"
          className={`pv-step-btn ${activeStep === 4 ? "is-active" : ""}`}
          onClick={() => {
            setActiveStep(4);
            setNotice(isId ? "Electrical Stringing: 16-18 modul/string terkonfigurasi otomatis." : "Electrical stringing view.");
          }}
        >
          <span className="pv-step-num">4</span>
          <Share2 size={14} />
          <span>Electrical</span>
        </button>

        <button
          type="button"
          className={`pv-step-btn ${activeStep === 5 ? "is-active" : ""}`}
          onClick={() => {
            setActiveStep(5);
            setNotice(isId ? "Pengaturan Lanjutan: Koefisien Shading, Derating, & LCOE." : "Advanced settings.");
          }}
        >
          <span className="pv-step-num">5</span>
          <Sliders size={14} />
          <span>Advanced</span>
        </button>

        <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 10 }}>
          {readUi() === "v1" && <PeerAvatars session={session} where={() => "proyek ini"} />}
          {isSyncing ? (
            <span style={{ fontSize: 11, color: "#94a3b8", display: "flex", alignItems: "center", gap: 5 }}>
              <RotateCw size={12} className="animate-spin" />
              Sinkronisasi Cloud...
            </span>
          ) : cloudSynced ? (
            <span
              style={{
                fontSize: 10,
                color: "#6ee7b7",
                background: "#064e3b44",
                border: "1px solid #05966955",
                padding: "3px 8px",
                borderRadius: 4,
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
                fontWeight: 700,
              }}
              title="Tersinkronisasi dengan Cloud Server Sonus (Semua anggota tim dapat melihat hasil ini)"
            >
              <Globe size={11} />
              Cloud Synced
            </span>
          ) : null}
          {lastSavedTime && (
            <span style={{ fontSize: 11, color: "var(--green, #b8f36b)", display: "flex", alignItems: "center", gap: 4, fontWeight: 700 }}>
              <Check size={13} />
              Tersimpan {lastSavedTime}
            </span>
          )}
          <button
            type="button"
            className="primary-button"
            onClick={handleManualSave}
            disabled={isSaving}
            style={{
              padding: "5px 14px",
              fontSize: 11,
              fontWeight: 800,
              background: "var(--green, #b8f36b)",
              color: "#09140c",
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              borderRadius: 6,
              cursor: "pointer",
              boxShadow: "0 2px 8px rgba(184, 243, 107, 0.25)",
            }}
            title="Simpan desain ke Cloud Server Sonus & Komputer (Ctrl+S)"
          >
            <Save size={13} />
            {isSaving ? "Menyimpan..." : "Simpan Desain"}
          </button>
        </div>
      </nav>

      {/* ─── 3-COLUMN STUDIO WORKSPACE (COLLAPSIBLE SIDEBARS) ─── */}
      <div
        className="pv-studio-grid"
        style={{
          gridTemplateColumns:
            leftPanelOpen && rightPanelOpen
              ? "300px minmax(0, 1fr) 268px"
              : leftPanelOpen && !rightPanelOpen
                ? "300px minmax(0, 1fr)"
                : !leftPanelOpen && rightPanelOpen
                  ? "minmax(0, 1fr) 268px"
                  : "minmax(0, 1fr)",
        }}
      >
        {/* ════ LEFT COLUMN: CONTEXTUAL INSPECTOR ════ */}
        {leftPanelOpen && (
        <aside className="panel" style={{ padding: "14px 16px", display: "flex", flexDirection: "column", gap: 14 }}>
          {activeStep === 3 ? (
            keepoutPane
          ) : activeStep === 4 ? (
            wiringPane
          ) : (
          <>
          {/* Top Tab Bar: [ Field Segment ] [ PV Module ] */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 4, background: "#0b120d", padding: 3, borderRadius: 8, border: "1px solid #1a2a1f" }}>
            <button
              type="button"
              style={{
                background: activeLeftTab === "segment" ? "var(--green, #b8f36b)" : "transparent",
                color: activeLeftTab === "segment" ? "#0a130c" : "#8da092",
                fontWeight: activeLeftTab === "segment" ? 800 : 600,
                border: "none",
                borderRadius: 6,
                padding: "7px 10px",
                fontSize: 11.5,
                cursor: "pointer",
                transition: "all 0.15s ease",
              }}
              onClick={() => setActiveLeftTab("segment")}
            >
              Field Segment
            </button>
            <button
              type="button"
              style={{
                background: activeLeftTab === "module" ? "var(--green, #b8f36b)" : "transparent",
                color: activeLeftTab === "module" ? "#0a130c" : "#8da092",
                fontWeight: activeLeftTab === "module" ? 800 : 600,
                border: "none",
                borderRadius: 6,
                padding: "7px 10px",
                fontSize: 11.5,
                cursor: "pointer",
                transition: "all 0.15s ease",
              }}
              onClick={() => setActiveLeftTab("module")}
            >
              PV Module
            </button>
          </div>

          {activeLeftTab === "segment" ? (
            <>
              {/* Field Segments List Header & Add Button */}
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: 13, fontWeight: 800, color: "#edf5ef" }}>
                  Field Segments ({segments.length})
                </span>
                <button
                  type="button"
                  style={{
                    background: "rgba(184, 243, 107, 0.15)",
                    border: "1px solid var(--green, #b8f36b)",
                    color: "var(--green, #b8f36b)",
                    borderRadius: 6,
                    padding: "4px 10px",
                    fontSize: 11,
                    fontWeight: 800,
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 5,
                  }}
                  onClick={handleAddSegment}
                >
                  <Plus size={13} /> Add Segment
                </button>
              </div>

              {/* Segment Cards */}
              <div style={{ display: "flex", flexDirection: "column", gap: 8, maxHeight: 240, overflowY: "auto" }}>
                {segments.map(seg => {
                  const isActive = seg.id === activeSegment?.id;
                  const kwp = ((seg.panels.length * (seg.moduleWatts || 580)) / 1000).toFixed(2);
                  const segXs = (seg.polygon || []).map(pt => pt.x);
                  const segYs = (seg.polygon || []).map(pt => pt.y);
                  const segWm = segXs.length >= 2 ? ((Math.max(...segXs) - Math.min(...segXs)) / 1000).toFixed(1) : "0.0";
                  const segHm = segYs.length >= 2 ? ((Math.max(...segYs) - Math.min(...segYs)) / 1000).toFixed(1) : "0.0";
                  return (
                    <div
                      key={seg.id}
                      className={`pv-segment-card ${isActive ? "is-active" : ""}`}
                      onClick={() => setActiveSegmentId(seg.id)}
                    >
                      <div className="pv-segment-info">
                        <div className="pv-segment-color-tag" style={{ background: seg.color }} />
                        <div>
                          <div style={{ fontSize: 12.5, fontWeight: 800, color: "#edf5ef" }}>{seg.name}</div>
                          <div style={{ fontSize: 10, color: "#8ca293", marginTop: 2 }}>
                            {segWm}×{segHm} m · {seg.panels.length} modul · {kwp} kWp
                          </div>
                        </div>
                      </div>

                      <div className="pv-segment-actions" onClick={e => e.stopPropagation()}>
                        <button
                          type="button"
                          className="pv-icon-btn"
                          title={seg.visible ? "Sembunyikan Segmen" : "Tampilkan Segmen"}
                          onClick={() => handleToggleSegmentVisibility(seg.id)}
                        >
                          {seg.visible ? <Eye size={13} /> : <EyeOff size={13} style={{ color: "#ef4444" }} />}
                        </button>
                        <button
                          type="button"
                          className="pv-icon-btn"
                          title="Hapus Segmen"
                          onClick={() => handleDeleteSegment(seg.id)}
                        >
                          <Trash2 size={13} style={{ color: "#f87171" }} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Selected Segment Parameters */}
              {activeSegment && (
                <div style={{ background: "#0e1611", border: "1.5px solid #233728", borderRadius: 8, padding: "12px 14px", display: "flex", flexDirection: "column", gap: 10, marginTop: 4 }}>
                  <div style={{ fontSize: 12, fontWeight: 800, color: "var(--green, #b8f36b)", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                    <span>Pengaturan Segment ({activeSegment.name})</span>
                    <span style={{ width: 8, height: 8, borderRadius: "50%", background: activeSegment.color }} />
                  </div>

                  <div>
                    <label style={{ fontSize: 10, color: "#8aa092", display: "block", marginBottom: 4 }}>Nama Segment</label>
                    <input
                      type="text"
                      value={activeSegment.name}
                      onChange={e => handleUpdateActiveSegment("name", e.target.value)}
                      style={{ width: "100%", background: "#080d09", border: "1px solid #1f3325", borderRadius: 6, padding: "6px 9px", color: "#edf5ef", fontSize: 11 }}
                    />
                  </div>

                  {/* Orientation Toggle: Portrait vs Landscape */}
                  <div>
                    <label style={{ fontSize: 10, color: "#8aa092", display: "block", marginBottom: 4 }}>Orientasi Modul</label>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                      <button
                        type="button"
                        style={{
                          background: activeSegment.orientation === "portrait" ? "var(--green, #b8f36b)" : "#131f16",
                          color: activeSegment.orientation === "portrait" ? "#071109" : "#8ea394",
                          fontWeight: 700,
                          border: "1px solid #2a4531",
                          borderRadius: 6,
                          padding: "6px",
                          fontSize: 11,
                          cursor: "pointer",
                        }}
                        onClick={() => handleUpdateActiveSegment("orientation", "portrait")}
                      >
                        Portrait
                      </button>
                      <button
                        type="button"
                        style={{
                          background: activeSegment.orientation === "landscape" ? "var(--green, #b8f36b)" : "#131f16",
                          color: activeSegment.orientation === "landscape" ? "#071109" : "#8ea394",
                          fontWeight: 700,
                          border: "1px solid #2a4531",
                          borderRadius: 6,
                          padding: "6px",
                          fontSize: 11,
                          cursor: "pointer",
                        }}
                        onClick={() => handleUpdateActiveSegment("orientation", "landscape")}
                      >
                        Landscape
                      </button>
                    </div>
                  </div>

                  {/* Tilt & Azimuth */}
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                    <div>
                      <label style={{ fontSize: 10, color: "#8aa092", display: "block", marginBottom: 3 }}>Tilt (°)</label>
                      <input
                        type="number"
                        value={activeSegment.tilt}
                        onChange={e => handleUpdateActiveSegment("tilt", Number(e.target.value))}
                        style={{ width: "100%", background: "#080d09", border: "1px solid #1f3325", borderRadius: 6, padding: "5px 8px", color: "#edf5ef", fontSize: 11 }}
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: 10, color: "#8aa092", display: "block", marginBottom: 3 }}>Azimuth (°)</label>
                      <input
                        type="number"
                        value={activeSegment.azimuth}
                        onChange={e => handleUpdateActiveSegment("azimuth", Number(e.target.value))}
                        style={{ width: "100%", background: "#080d09", border: "1px solid #1f3325", borderRadius: 6, padding: "5px 8px", color: "#edf5ef", fontSize: 11 }}
                      />
                    </div>
                  </div>

                  {/* Spacing & Setback */}
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                    <div>
                      <label style={{ fontSize: 10, color: "#8aa092", display: "block", marginBottom: 3 }}>Jarak antar modul (m)</label>
                      <input
                        type="number"
                        step="0.01"
                        value={(activeSegment.gap / 1000).toFixed(2)}
                        onChange={e => handleUpdateActiveSegment("gap", Math.round(Number(e.target.value) * 1000))}
                        style={{ width: "100%", background: "#080d09", border: "1px solid #1f3325", borderRadius: 6, padding: "5px 8px", color: "#edf5ef", fontSize: 11 }}
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: 10, color: "#8aa092", display: "block", marginBottom: 3 }}>Setback tepi (m)</label>
                      <input
                        type="number"
                        step="0.05"
                        value={(activeSegment.setback / 1000).toFixed(2)}
                        onChange={e => handleUpdateActiveSegment("setback", Math.round(Number(e.target.value) * 1000))}
                        style={{ width: "100%", background: "#080d09", border: "1px solid #1f3325", borderRadius: 6, padding: "5px 8px", color: "#edf5ef", fontSize: 11 }}
                      />
                    </div>
                  </div>

                  {/* Dimensi & Posisi Box Area Segmen (m) */}
                  <div style={{ borderTop: "1px solid #1f3325", paddingTop: 8, marginTop: 2 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, marginBottom: 6 }}>
                      <span style={{ fontSize: 10.5, fontWeight: 700, color: "var(--green, #b8f36b)" }}>
                        Dimensi &amp; Posisi Box Area (m)
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const padM = Number(site?.cropPaddingM ?? 5);
                          const gisW = Number(site?.boxes?.[0]?.widthM) || Math.max(5, settings.areaWidth / 1000 - padM * 2);
                          const gisH = Number(site?.boxes?.[0]?.heightM) || Math.max(5, settings.areaHeight / 1000 - padM * 2);
                          const ox = Math.max(0, (settings.areaWidth / 1000 - gisW) / 2);
                          const oy = Math.max(0, (settings.areaHeight / 1000 - gisH) / 2);
                          handleUpdateSegmentGeometry(ox, oy, gisW, gisH);
                          setNotice(isId ? `✅ Ukuran segmen di-fit ke area crop GIS (${gisW.toFixed(1)}m × ${gisH.toFixed(1)}m).` : `✅ Segment fitted to GIS crop (${gisW.toFixed(1)}m × ${gisH.toFixed(1)}m).`);
                        }}
                        style={{
                          background: "#132619",
                          border: "1px solid #2b5438",
                          color: "#b8f36b",
                          borderRadius: 4,
                          padding: "2px 6px",
                          fontSize: 9.5,
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                        title="Samakan P × L segmen dengan ukuran area crop dari Site (GIS)"
                      >
                        Fit Crop GIS
                      </button>
                    </div>
                    <div style={{ fontSize: 9.5, color: "#8aa092", background: "#0b130e", border: "1px solid #1b2e21", borderRadius: 5, padding: "4px 7px", marginBottom: 6, display: "flex", justifyContent: "space-between" }}>
                      <span>Crop GIS:</span>
                      <strong style={{ color: "#d4e6da" }}>
                        {(() => {
                          const padM = Number(site?.cropPaddingM ?? 5);
                          const gisW = Number(site?.boxes?.[0]?.widthM) || Math.max(0, settings.areaWidth / 1000 - padM * 2);
                          const gisH = Number(site?.boxes?.[0]?.heightM) || Math.max(0, settings.areaHeight / 1000 - padM * 2);
                          return `${gisW.toFixed(1)} × ${gisH.toFixed(1)} m (Kanvas ${(settings.areaWidth / 1000).toFixed(0)}×${(settings.areaHeight / 1000).toFixed(0)}m)`;
                        })()}
                      </strong>
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 6 }}>
                      <div>
                        <label style={{ fontSize: 9.5, color: "#8aa092", display: "block", marginBottom: 2 }}>Panjang / X (m)</label>
                        <input
                          type="number"
                          step="0.5"
                          min="0"
                          value={(segBounds.w / 1000).toFixed(1)}
                          onChange={e => handleUpdateSegmentGeometry(segBounds.x / 1000, segBounds.y / 1000, Number(e.target.value), segBounds.h / 1000)}
                          style={{ width: "100%", background: "#080d09", border: "1px solid #1f3325", borderRadius: 6, padding: "4px 7px", color: "#edf5ef", fontSize: 11 }}
                        />
                      </div>
                      <div>
                        <label style={{ fontSize: 9.5, color: "#8aa092", display: "block", marginBottom: 2 }}>Lebar / Y (m)</label>
                        <input
                          type="number"
                          step="0.5"
                          min="0"
                          value={(segBounds.h / 1000).toFixed(1)}
                          onChange={e => handleUpdateSegmentGeometry(segBounds.x / 1000, segBounds.y / 1000, segBounds.w / 1000, Number(e.target.value))}
                          style={{ width: "100%", background: "#080d09", border: "1px solid #1f3325", borderRadius: 6, padding: "4px 7px", color: "#edf5ef", fontSize: 11 }}
                        />
                      </div>
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                      <div>
                        <label style={{ fontSize: 9.5, color: "#8aa092", display: "block", marginBottom: 2 }}>Posisi X (m)</label>
                        <input
                          type="number"
                          step="0.5"
                          value={(segBounds.x / 1000).toFixed(1)}
                          onChange={e => handleUpdateSegmentGeometry(Number(e.target.value), segBounds.y / 1000, segBounds.w / 1000, segBounds.h / 1000)}
                          style={{ width: "100%", background: "#080d09", border: "1px solid #1f3325", borderRadius: 6, padding: "4px 7px", color: "#edf5ef", fontSize: 11 }}
                        />
                      </div>
                      <div>
                        <label style={{ fontSize: 9.5, color: "#8aa092", display: "block", marginBottom: 2 }}>Posisi Y (m)</label>
                        <input
                          type="number"
                          step="0.5"
                          value={(segBounds.y / 1000).toFixed(1)}
                          onChange={e => handleUpdateSegmentGeometry(segBounds.x / 1000, Number(e.target.value), segBounds.w / 1000, segBounds.h / 1000)}
                          style={{ width: "100%", background: "#080d09", border: "1px solid #1f3325", borderRadius: 6, padding: "4px 7px", color: "#edf5ef", fontSize: 11 }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 4 }}>
                    <button
                      type="button"
                      style={{
                        background: "var(--green, #b8f36b)",
                        color: "#0a150d",
                        border: "none",
                        borderRadius: 7,
                        padding: "9px 12px",
                        fontSize: 12,
                        fontWeight: 800,
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 6,
                        boxShadow: "0 2px 10px rgba(184, 243, 107, 0.3)",
                      }}
                      onClick={() => handleGenerateSegmentPanels(activeSegment.id)}
                    >
                      <Zap size={14} /> Generate Panel ({activeSegment.name})
                    </button>

                    <button
                      type="button"
                      style={{
                        background: "transparent",
                        color: "#f87171",
                        border: "1px solid #4a2222",
                        borderRadius: 6,
                        padding: "6px 10px",
                        fontSize: 11,
                        fontWeight: 700,
                        cursor: "pointer",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: 5,
                      }}
                      onClick={() => handleClearSegmentPanels(activeSegment.id)}
                    >
                      <Trash2 size={13} /> Hapus Panel Segment
                    </button>
                  </div>
                </div>
              )}
            </>
          ) : (
            /* Tab 2: PV Module Specifications */
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontSize: 13, fontWeight: 800, color: "#edf5ef" }}>Katalog Modul Surya</span>
              </div>
              <div>
                <label style={{ fontSize: 10, color: "#8aa092", display: "block", marginBottom: 4 }}>Pilih Model Presets</label>
                <select
                  value={activeSegment?.moduleId || settings.moduleId || ""}
                  style={{ width: "100%", background: "#080d09", border: "1px solid #1f3325", borderRadius: 6, padding: "7px 9px", color: "#edf5ef", fontSize: 11 }}
                  onChange={e => handleSelectModulePreset(e.target.value)}
                >
                  <option value="" disabled>— Pilih Modul PV —</option>
                  {AUTHENTIC_PV_MODULES.filter(m => m.widthMm !== undefined && m.heightMm !== undefined).map(m => (
                    <option key={m.id} value={m.id}>
                      {`${m.manufacturer} ${m.model} (${m.powerWp}W · ${m.heightMm}×${m.widthMm} mm)`}
                    </option>
                  ))}
                </select>
                {AUTHENTIC_PV_MODULES.some(m => m.widthMm === undefined || m.heightMm === undefined) && (
                  <div style={{ fontSize: 10, color: "#f59e0b", marginTop: 4 }}>
                    {AUTHENTIC_PV_MODULES.filter(m => m.widthMm === undefined || m.heightMm === undefined).length} modul katalog tidak ditampilkan: dimensi tidak ada di datasheet — lengkapi di Katalog Komponen.
                  </div>
                )}
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                <div>
                  <label style={{ fontSize: 10, color: "#8aa092", display: "block", marginBottom: 3 }}>Panjang (mm)</label>
                  <input
                    type="number"
                    value={activeSegment?.moduleWidth || 2382}
                    onChange={e => handleUpdateActiveSegment("moduleWidth", Number(e.target.value))}
                    style={{ width: "100%", background: "#080d09", border: "1px solid #1f3325", borderRadius: 6, padding: "5px 8px", color: "#edf5ef", fontSize: 11 }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: 10, color: "#8aa092", display: "block", marginBottom: 3 }}>Lebar (mm)</label>
                  <input
                    type="number"
                    value={activeSegment?.moduleHeight || 1134}
                    onChange={e => handleUpdateActiveSegment("moduleHeight", Number(e.target.value))}
                    style={{ width: "100%", background: "#080d09", border: "1px solid #1f3325", borderRadius: 6, padding: "5px 8px", color: "#edf5ef", fontSize: 11 }}
                  />
                </div>
              </div>

              <div>
                <label style={{ fontSize: 10, color: "#8aa092", display: "block", marginBottom: 3 }}>Daya Nominal (Wp)</label>
                <input
                  type="number"
                  value={activeSegment?.moduleWatts || 620}
                  onChange={e => handleUpdateActiveSegment("moduleWatts", Number(e.target.value))}
                  style={{ width: "100%", background: "#080d09", border: "1px solid #1f3325", borderRadius: 6, padding: "5px 8px", color: "#edf5ef", fontSize: 11 }}
                />
              </div>

              {/* Apply to All Segments Button */}
              <button
                type="button"
                className="secondary-button"
                style={{ width: "100%", fontSize: 11, padding: "8px 10px", background: "#132719", border: "1px solid #23472d", color: "#b8f36b", fontWeight: 700, borderRadius: 6 }}
                onClick={() => {
                  const targetW = activeSegment?.moduleWidth || 2382;
                  const targetH = activeSegment?.moduleHeight || 1134;
                  const targetWatts = activeSegment?.moduleWatts || 620;
                  setSegments(prev => prev.map(s => ({
                    ...s,
                    moduleWidth: targetW,
                    moduleHeight: targetH,
                    moduleWatts: targetWatts,
                  })));
                  setNotice(isId ? `✅ Modul ${targetWatts} Wp diterapkan ke semua ${segments.length} segmen!` : `✅ Module ${targetWatts} Wp applied to all ${segments.length} segments!`);
                  setTimeout(() => setNotice(""), 4000);
                }}
              >
                🚀 Terapkan Spesifikasi ke Semua Segmen ({segments.length})
              </button>

              <div style={{ background: "#111a14", border: "1px solid #1f3024", borderRadius: 6, padding: "10px", fontSize: 11, color: "#8ca093", lineHeight: 1.4 }}>
                💡 Spesifikasi aktif: <strong>{activeSegment?.moduleWatts || 580} Wp</strong> ({activeSegment?.moduleWidth || 2278} × {activeSegment?.moduleHeight || 1134} mm). Klik <strong>Terapkan Spesifikasi</strong> lalu <strong>Generate Panel</strong> untuk memperbarui susunan modul.
              </div>
            </div>
          )}
          </>
          )}
        </aside>
        )}

        {/* ════ CENTER COLUMN: CANVAS & TOOLBAR ════ */}
        <div className="panel pv-canvas-panel" style={{ display: "flex", flexDirection: "column" }}>
          {/* Top Canvas Toolbar (Unified Figma/CAD style) */}
          <div className="pv-canvas-toolbar" style={{ flexWrap: "wrap", padding: "7px 10px", background: "#0a110c", borderBottom: "1.5px solid #1d2e22", gap: 8 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
              {/* Toggle Left Inspector */}
              <button
                type="button"
                onClick={() => setLeftPanelOpen(prev => !prev)}
                title={leftPanelOpen ? "Sembunyikan Panel Kiri" : "Tampilkan Panel Kiri"}
                style={{
                  background: "#111a14",
                  border: "1px solid #233527",
                  color: leftPanelOpen ? "#b8f36b" : "#8da294",
                  borderRadius: 6,
                  padding: "4px 7px",
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                }}
              >
                {leftPanelOpen ? <PanelLeftClose size={14} /> : <PanelLeftOpen size={14} />}
              </button>

              {/* Core Navigation Tools: Select (V) & Hand/Pan (H) */}
              <div style={{ display: "flex", background: "#111a14", padding: 2, borderRadius: 6, border: "1px solid #233527", gap: 2 }}>
                <button
                  type="button"
                  title="Select Tool (V) — Klik & geser objek"
                  onClick={() => setToolMode("select")}
                  style={{
                    background: toolMode === "select" ? "var(--green, #b8f36b)" : "transparent",
                    color: toolMode === "select" ? "#0b140e" : "#8da294",
                    border: "none",
                    borderRadius: 4,
                    padding: "4px 8px",
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                    fontSize: 10,
                    fontWeight: 700,
                  }}
                >
                  <MousePointer2 size={13} />
                </button>

                <button
                  type="button"
                  title="Hand / Pan Tool (H atau tahan Space) — Geser kanvas"
                  onClick={() => setToolMode("pan")}
                  style={{
                    background: toolMode === "pan" ? "var(--green, #b8f36b)" : "transparent",
                    color: toolMode === "pan" ? "#0b140e" : "#8da294",
                    border: "none",
                    borderRadius: 4,
                    padding: "4px 8px",
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                    fontSize: 10,
                    fontWeight: 700,
                  }}
                >
                  <Hand size={13} />
                </button>

                {/* Contextual Mechanical Drawing Tools (Step 2) */}
                {activeStep === 2 && (
                  <>
                    <span style={{ width: 1, background: "#233527", margin: "2px 2px" }} />
                    <button
                      type="button"
                      title="Gambar Kotak Segmen (Rectangle Atap)"
                      onClick={() => setToolMode("rectangle")}
                      style={{
                        background: toolMode === "rectangle" ? "var(--green, #b8f36b)" : "transparent",
                        color: toolMode === "rectangle" ? "#0b140e" : "#8da294",
                        border: "none",
                        borderRadius: 4,
                        padding: "4px 8px",
                        cursor: "pointer",
                        display: "inline-flex",
                        alignItems: "center",
                      }}
                    >
                      <Square size={13} />
                    </button>
                    <button
                      type="button"
                      title="Gambar Poligon Segmen (Bentuk Bebas)"
                      onClick={() => setToolMode("polygon")}
                      style={{
                        background: toolMode === "polygon" ? "var(--green, #b8f36b)" : "transparent",
                        color: toolMode === "polygon" ? "#0b140e" : "#8da294",
                        border: "none",
                        borderRadius: 4,
                        padding: "4px 8px",
                        cursor: "pointer",
                        display: "inline-flex",
                        alignItems: "center",
                      }}
                    >
                      <Square size={13} style={{ transform: "rotate(45deg)" }} />
                    </button>
                    <button
                      type="button"
                      title="Auto-Generate Semua Segmen"
                      onClick={() => {
                        const next = segments.map(seg => ({
                          ...seg,
                          panels: generate(seg, obstacles, walkways),
                        }));
                        setSegments(next);
                        pushHistory(next, obstacles, walkways);
                        saveDraft(next);
                        setNotice("⚡ Seluruh segmen berhasil di-generate secara otomatis!");
                      }}
                      style={{
                        background: "transparent",
                        color: "var(--green, #b8f36b)",
                        border: "none",
                        borderRadius: 4,
                        padding: "4px 8px",
                        cursor: "pointer",
                        display: "inline-flex",
                        alignItems: "center",
                      }}
                    >
                      <WandSparkles size={13} />
                    </button>
                  </>
                )}

                {/* Contextual Keepout / Walkway Tools (Step 3) */}
                {activeStep === 3 && (
                  <>
                    <span style={{ width: 1, background: "#233527", margin: "2px 2px" }} />
                    <button
                      type="button"
                      title="Gambar Keepout / Obstacle (Skylight, Chiller, Pohon)"
                      onClick={() => setToolMode("keepout")}
                      style={{
                        background: toolMode === "keepout" ? "#ef4444" : "transparent",
                        color: toolMode === "keepout" ? "#ffffff" : "#8da294",
                        border: "none",
                        borderRadius: 4,
                        padding: "4px 8px",
                        cursor: "pointer",
                        display: "inline-flex",
                        alignItems: "center",
                      }}
                    >
                      <Ban size={13} />
                    </button>
                    <button
                      type="button"
                      title="Gambar Walkway (Jalur Inspeksi / Maintenance)"
                      onClick={() => setToolMode("walkway")}
                      style={{
                        background: toolMode === "walkway" ? "#ea580c" : "transparent",
                        color: toolMode === "walkway" ? "#ffffff" : "#8da294",
                        border: "none",
                        borderRadius: 4,
                        padding: "4px 8px",
                        cursor: "pointer",
                        display: "inline-flex",
                        alignItems: "center",
                      }}
                    >
                      <Table size={13} />
                    </button>
                  </>
                )}
              </div>

              {/* Zoom Controls */}
              <div style={{ display: "flex", alignItems: "center", gap: 3, background: "#111a14", padding: "2px 4px", borderRadius: 6, border: "1px solid #233527" }}>
                <button
                  type="button"
                  onClick={() => setZoom(prev => Math.max(0.4, Number((prev - 0.15).toFixed(2))))}
                  style={{ background: "transparent", border: "none", color: "#a5b8ad", padding: 3, cursor: "pointer" }}
                  title="Zoom Out"
                >
                  <ZoomOut size={13} />
                </button>
                <span style={{ fontSize: 10, fontFamily: "monospace", color: "#edf5ef", minWidth: 38, textAlign: "center" }}>
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setZoom(prev => Math.min(3.5, Number((prev + 0.15).toFixed(2))))}
                  style={{ background: "transparent", border: "none", color: "#a5b8ad", padding: 3, cursor: "pointer" }}
                  title="Zoom In"
                >
                  <ZoomIn size={13} />
                </button>
                <button
                  type="button"
                  onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }}
                  style={{ background: "transparent", border: "none", color: "#8da294", padding: 3, cursor: "pointer", borderLeft: "1px solid #233527", marginLeft: 2 }}
                  title="Fit to Screen"
                >
                  <Maximize2 size={12} />
                </button>
              </div>

              {/* Undo / Redo */}
              <div style={{ display: "flex", alignItems: "center", gap: 3, borderLeft: "1px solid #233527", paddingLeft: 6 }}>
                <button
                  type="button"
                  onClick={handleUndo}
                  disabled={historyIndex <= 0}
                  style={{ background: "transparent", border: "none", color: historyIndex > 0 ? "#edf5ef" : "#445548", cursor: historyIndex > 0 ? "pointer" : "default", padding: 3 }}
                  title="Undo (Ctrl+Z)"
                >
                  <Undo2 size={13} />
                </button>
                <button
                  type="button"
                  onClick={handleRedo}
                  disabled={historyIndex >= history.length - 1}
                  style={{ background: "transparent", border: "none", color: historyIndex < history.length - 1 ? "#edf5ef" : "#445548", cursor: historyIndex < history.length - 1 ? "pointer" : "default", padding: 3 }}
                  title="Redo (Ctrl+Y)"
                >
                  <Redo2 size={13} />
                </button>
              </div>
            </div>

            {/* GPS Coordinates Pill (+ Map / SLD Switcher on Electrical step) */}
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              {activeStep === 4 && (
                <div style={{ display: "inline-flex", alignItems: "center", gap: 2, background: "#0e1711", border: "1px solid #243b2c", borderRadius: 6, padding: 2 }}>
                  <button
                    type="button"
                    onClick={() => setElectricalViewMode("map")}
                    style={{
                      background: electricalViewMode === "map" ? "var(--green, #b8f36b)" : "transparent",
                      color: electricalViewMode === "map" ? "#09120c" : "#9db3a5",
                      border: "none",
                      borderRadius: 4,
                      padding: "3px 8px",
                      fontSize: 10,
                      fontWeight: 800,
                      cursor: "pointer",
                    }}
                  >
                    Map
                  </button>
                  <button
                    type="button"
                    onClick={() => setElectricalViewMode("sld")}
                    style={{
                      background: electricalViewMode === "sld" ? "var(--green, #b8f36b)" : "transparent",
                      color: electricalViewMode === "sld" ? "#09120c" : "#9db3a5",
                      border: "none",
                      borderRadius: 4,
                      padding: "3px 8px",
                      fontSize: 10,
                      fontWeight: 800,
                      cursor: "pointer",
                    }}
                  >
                    SLD
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadPreliminarySldDxf(electricalSolution, projectName || "Proyek PLTS")}
                    style={{
                      background: "transparent",
                      color: "#b8f36b",
                      border: "none",
                      borderLeft: "1px solid #243b2c",
                      padding: "3px 8px",
                      fontSize: 10,
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    Export DXF
                  </button>
                </div>
              )}
              <div style={{
                display: "inline-flex",
                alignItems: "center",
                gap: 5,
                background: "#142419",
                border: "1px solid #2b4733",
                padding: "3px 9px",
                borderRadius: 20,
                fontSize: 10,
                color: "var(--green, #b8f36b)",
                fontFamily: "monospace",
                fontWeight: 700,
              }}>
                <MapPin size={11} />
                <span>
                  Koordinat (
                  {site?.coordinates ? site.coordinates.lat.toFixed(4) : "—"},{" "}
                  {site?.coordinates ? site.coordinates.lng.toFixed(4) : "—"}
                  )
                </span>
              </div>
              <button
                type="button"
                onClick={() => setRightPanelOpen(prev => !prev)}
                title={rightPanelOpen ? "Sembunyikan Panel Layers" : "Tampilkan Panel Layers"}
                style={{
                  background: "#111a14",
                  border: "1px solid #233527",
                  color: rightPanelOpen ? "#b8f36b" : "#8da294",
                  borderRadius: 6,
                  padding: "4px 7px",
                  cursor: "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                }}
              >
                {rightPanelOpen ? <PanelRightClose size={14} /> : <PanelRightOpen size={14} />}
              </button>
            </div>
          </div>

          {/* SVG Canvas Viewport (or Preliminary SLD Viewer when in Electrical SLD mode) */}
          {activeStep === 4 && electricalViewMode === "sld" ? (
            <div style={{ flex: 1, minHeight: 480, overflow: "auto", background: "#f8fafc" }}>
              <PreliminarySLD
                solution={electricalSolution}
                projectName={projectName || "Proyek PLTS"}
              />
            </div>
          ) : (
          canvas
          )}

          {/* Canvas Footer Bar */}
          <div className="pv-canvas-footer" style={{ background: "#0a110c", borderTop: "1.5px solid #1c2b20" }}>
            <span>
              <i className="pv-legend-dot" /> {totalModul} modules ({totalCapacityKwp.toFixed(2)} kWp) across {segments.length} segments
            </span>
            <span>
              {isId ? "Klik segmen untuk edit · Seret untuk geser kanvas · Shift + Scroll untuk zoom kanvas" : "Click segment to edit · Drag to pan · Scroll to zoom"}
            </span>
          </div>
          {notice && <div className="pv-notice">{notice}</div>}
          {activeStep === 4 && (
            enginePane
          )}
          {activeStep === 5 && (
            advancedPane
          )}
        </div>

        {/* ════ RIGHT COLUMN: LAYERS & DESIGN SUMMARY (COLLAPSIBLE) ════ */}
        {rightPanelOpen && (
        <aside style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {/* Card 1: Layers Controller */}
          <div className="panel" style={{ padding: "14px 16px" }}>
            <div style={{ fontSize: 13, fontWeight: 800, color: "#edf5ef", display: "flex", alignItems: "center", gap: 7, marginBottom: 12 }}>
              <Layers size={16} style={{ color: "var(--green, #b8f36b)" }} />
              <span>Layers</span>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <div className="pv-layer-row" onClick={() => setLayers(prev => ({ ...prev, siteBoundary: !prev.siteBoundary }))}>
                <label>
                  <input type="checkbox" checked={layers.siteBoundary} onChange={() => {}} />
                  <span className="pv-layer-dot" style={{ background: "#22c55e" }} />
                  <span>Boundary Site</span>
                </label>
              </div>

              <div className="pv-layer-row" onClick={() => setLayers(prev => ({ ...prev, fieldSegments: !prev.fieldSegments }))}>
                <label>
                  <input type="checkbox" checked={layers.fieldSegments} onChange={() => {}} />
                  <span className="pv-layer-dot" style={{ background: "#8b5cf6" }} />
                  <span>Field Segments</span>
                </label>
              </div>

              <div className="pv-layer-row" onClick={() => setLayers(prev => ({ ...prev, pvModules: !prev.pvModules }))}>
                <label>
                  <input type="checkbox" checked={layers.pvModules} onChange={() => {}} />
                  <span className="pv-layer-dot" style={{ background: "#3b82f6" }} />
                  <span>PV Modules</span>
                </label>
              </div>

              <div className="pv-layer-row" onClick={() => setLayers(prev => ({ ...prev, keepouts: !prev.keepouts }))}>
                <label>
                  <input type="checkbox" checked={layers.keepouts} onChange={() => {}} />
                  <span className="pv-layer-dot" style={{ background: "#ef4444" }} />
                  <span>Keepouts / Obstacle</span>
                </label>
              </div>

              <div className="pv-layer-row" onClick={() => setLayers(prev => ({ ...prev, walkway: !prev.walkway }))}>
                <label>
                  <input type="checkbox" checked={layers.walkway} onChange={() => {}} />
                  <span className="pv-layer-dot" style={{ background: "#f97316" }} />
                  <span>Walkway</span>
                </label>
              </div>

              <div className="pv-layer-row" onClick={() => setLayers(prev => ({ ...prev, roofBuilding: !prev.roofBuilding }))}>
                <label>
                  <input type="checkbox" checked={layers.roofBuilding} onChange={() => {}} />
                  <span className="pv-layer-dot" style={{ background: "#64748b" }} />
                  <span>Roof / Building</span>
                </label>
              </div>

              <div className="pv-layer-row" onClick={() => setLayers(prev => ({ ...prev, satellite: !prev.satellite }))}>
                <label>
                  <input type="checkbox" checked={layers.satellite} onChange={() => {}} />
                  <span className="pv-layer-dot" style={{ background: "#06b6d4" }} />
                  <span>Citra Satelit</span>
                </label>
              </div>
            </div>

            {/* Satellite Background Upload / Remove */}
            <div style={{ marginTop: 12, paddingTop: 10, borderTop: "1px solid #1a2a1f", display: "flex", flexDirection: "column", gap: 8 }}>
              <input ref={imageInputRef} type="file" accept="image/*" style={{ display: "none" }} onChange={e => { handleBackgroundUpload(e.target.files?.[0]); e.currentTarget.value = ""; }} />
              <button
                type="button"
                className="secondary-button"
                style={{ width: "100%", fontSize: 11, padding: "7px 10px", display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}
                onClick={() => imageInputRef.current?.click()}
              >
                <ImagePlus size={14} /> {isId ? "Unggah Screenshot Atap" : "Upload Satellite Image"}
              </button>

              {backgroundImage && (
                <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 4 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <label style={{ fontSize: 10, color: "#8da294", flex: 1 }}>
                      Opacity: {Math.round(backgroundOpacity * 100)}%
                      <input
                        type="range"
                        min="0.1"
                        max="1"
                        step="0.05"
                        value={backgroundOpacity}
                        onChange={e => {
                          const val = Number(e.target.value);
                          setBackgroundOpacity(val);
                          saveDraft(segments, obstacles, walkways, site, backgroundImage, val);
                        }}
                        style={{ width: "100%", marginTop: 2, accentColor: "var(--green, #b8f36b)" }}
                      />
                    </label>
                    <button
                      type="button"
                      className="pv-icon-btn"
                      title="Hapus Citra"
                      onClick={() => {
                        setBackgroundImage("");
                        saveDraft(segments, obstacles, walkways, site, "");
                      }}
                    >
                      <X size={14} style={{ color: "#ef4444" }} />
                    </button>
                  </div>

                  {/* Fine-tune Satellite Map Rotation Live */}
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", background: "#0c140f", padding: "4px 8px", borderRadius: 5, border: "1px solid #1f3022" }}>
                    <span style={{ fontSize: 10, color: "#8da294" }}>Rotasi Satelit:</span>
                    <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                      <button
                        type="button"
                        aria-label="Putar satelit -1 derajat"
                        onClick={() => {
                          const cur = site?.rotationDeg || 0;
                          const nextSite = site ? { ...site, rotationDeg: (cur - 1 + 360) % 360 } : null;
                          setSite(nextSite);
                          saveDraft(segments, obstacles, walkways, nextSite);
                        }}
                        style={{ background: "#162319", border: "1px solid #233527", color: "#edf5ef", fontSize: 10.5, padding: "2px 6px", borderRadius: 4, cursor: "pointer" }}
                        title="Putar -1°"
                      >
                        -1°
                      </button>
                      <input
                        type="number"
                        className="no-spinner"
                        aria-label="Rotasi satelit dalam derajat"
                        min="0"
                        max="360"
                        value={site?.rotationDeg || 0}
                        onChange={e => {
                          const deg = Number(e.target.value);
                          const nextSite = site ? { ...site, rotationDeg: deg } : null;
                          setSite(nextSite);
                          saveDraft(segments, obstacles, walkways, nextSite);
                        }}
                        style={{ width: 52, background: "#162319", border: "1px solid #2b4432", color: "var(--green, #b8f36b)", fontSize: 11.5, fontWeight: 700, textAlign: "center", padding: "2px 4px", borderRadius: 4 }}
                      />
                      <span style={{ fontSize: 10.5, color: "var(--green, #b8f36b)", fontWeight: 700 }}>°</span>
                      <button
                        type="button"
                        aria-label="Putar satelit +1 derajat"
                        onClick={() => {
                          const cur = site?.rotationDeg || 0;
                          const nextSite = site ? { ...site, rotationDeg: (cur + 1) % 360 } : null;
                          setSite(nextSite);
                          saveDraft(segments, obstacles, walkways, nextSite);
                        }}
                        style={{ background: "#162319", border: "1px solid #233527", color: "#edf5ef", fontSize: 10.5, padding: "2px 6px", borderRadius: 4, cursor: "pointer" }}
                        title="Putar +1°"
                      >
                        +1°
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Card 2: Ringkasan Desain (Design Summary Table) */}
          <div className="panel" style={{ padding: "14px 16px" }}>
            <div style={{ fontSize: 13, fontWeight: 800, color: "#edf5ef", display: "flex", alignItems: "center", gap: 7, marginBottom: 12 }}>
              <Table size={16} style={{ color: "var(--green, #b8f36b)" }} />
              <span>Ringkasan Desain</span>
            </div>

            <div style={{ maxHeight: "280px", overflowY: "auto", overflowX: "hidden", borderBottom: "1px solid #1f3024" }}>
              <table className="pv-summary-table" style={{ tableLayout: "fixed", width: "100%" }}>
                <thead>
                  <tr>
                    <th style={{ width: "44%", textAlign: "left" }}>Segment</th>
                    <th style={{ width: "16%", textAlign: "right" }} title="Jumlah Modul">Modul</th>
                    <th style={{ width: "22%", textAlign: "right" }} title="Kapasitas (kWp)">kWp</th>
                    <th style={{ width: "18%", textAlign: "right" }} title="Luas Modul (m²)">m²</th>
                  </tr>
                </thead>
                <tbody>
                  {segments.map(seg => {
                    const kwp = ((seg.panels.length * (seg.moduleWatts || 580)) / 1000).toFixed(2);
                    const areaM2 = (seg.panels.length * ((seg.moduleWidth || 2278) * (seg.moduleHeight || 1134)) / 1e6).toFixed(1);
                    const cleanName = seg.name.replace(/Segment\s+/i, "Seg ").split("·")[0].trim();
                    return (
                      <tr key={seg.id}>
                        <td
                          style={{
                            maxWidth: 0,
                            overflow: "hidden",
                            whiteSpace: "normal",
                            wordBreak: "break-word",
                            lineHeight: 1.25,
                            textAlign: "left",
                            paddingTop: 6,
                            paddingBottom: 6,
                          }}
                          title={seg.name}
                        >
                          <span style={{ display: "inline-block", width: 7, height: 7, borderRadius: "50%", background: seg.color, marginRight: 5, verticalAlign: "middle", flexShrink: 0 }} />
                          <span style={{ fontWeight: 700, verticalAlign: "middle" }}>{cleanName}</span>
                        </td>
                        <td style={{ textAlign: "right" }}>{seg.panels.length}</td>
                        <td style={{ textAlign: "right", color: "var(--green, #b8f36b)", fontWeight: 700 }}>{kwp}</td>
                        <td style={{ textAlign: "right", color: "#94a3b8" }}>{areaM2}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <table className="pv-summary-table" style={{ tableLayout: "fixed", width: "100%", marginTop: 4 }}>
              <tfoot>
                <tr>
                  <td style={{ width: "44%", textAlign: "left" }}>Total</td>
                  <td style={{ width: "16%", textAlign: "right" }}>{totalModul}</td>
                  <td style={{ width: "22%", textAlign: "right" }}>{totalCapacityKwp.toFixed(2)}</td>
                  <td style={{ width: "18%", textAlign: "right" }}>{totalModuleArea.toFixed(1)}</td>
                </tr>
              </tfoot>
            </table>

            {/* Ekspor Buttons (Save is centralized in top-right header) */}
            <div style={{ marginTop: 12 }}>
              <button
                type="button"
                style={{
                  width: "100%",
                  background: "var(--green, #b8f36b)",
                  color: "#08120a",
                  border: "none",
                  borderRadius: 7,
                  padding: "9px 12px",
                  fontSize: 12,
                  fontWeight: 800,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 7,
                  boxShadow: "0 2px 10px rgba(184, 243, 107, 0.3)",
                }}
                onClick={handleExportDxf}
              >
                <Download size={15} /> Ekspor CAD (DXF)
              </button>

              <button
                type="button"
                style={{
                  width: "100%",
                  marginTop: 6,
                  background: "#121d15",
                  color: "#edf5ef",
                  border: "1px solid #233527",
                  borderRadius: 6,
                  padding: "7px 10px",
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                }}
                onClick={handleExportCsv}
              >
                <Download size={13} /> Ekspor CSV (BoQ)
              </button>
            </div>
          </div>
        </aside>
        )}
      </div>

      {/* Google Maps Scanner Modal */}
      {mapModal}
    </section>
  );
}
