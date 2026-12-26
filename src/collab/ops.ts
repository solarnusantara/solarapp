// Changes to a shared layout, addressed by object id instead of array position, so two people
// editing different things never write over each other. The server applies the same rules in
// erpsonus `src/epc/design_live.rs`; keep both in step.

export type Doc = Record<string, any>;
/** `p` is the path, e.g. ["segments", "seg-a", "tilt"]. `d` deletes. */
export interface Op { p: string[]; v?: unknown; d?: true; /** The value before this edit, [] when there was none. Stays in this browser. */ was?: unknown[] }

const LISTS = new Set(["segments", "obstacles", "walkways", "overlays"]);
/** Written as one value: their parts only make sense together. */
const WHOLE = new Set(["site"]);
/** Settings that are forms of many fields: two people filling different fields must both be kept. */
export const FORMS = new Set(["survey", "siteData"]);
/** `panels` is derived from the segments by the server; the others describe the save, not the design. */
const SKIP = new Set(["panels", "projectId", "savedAt"]);
/** Regenerating an array changes every module; one value is then cheaper than a list of changes. */
const MAX_PANEL_OPS = 200;

const isObj = (v: unknown): v is Doc => !!v && typeof v === "object" && !Array.isArray(v);
const idOf = (v: any): string | null => (isObj(v) && (typeof v.id === "string" || typeof v.id === "number") && v.id !== "" ? String(v.id) : null);

/** Equality as JSON sees it: an undefined field is the same as a missing one. */
export function same(a: any, b: any): boolean {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => same(x, b[i]));
  if (!isObj(a) || !isObj(b)) return false;
  for (const k of Object.keys(a)) if (!same(a[k], b[k])) return false;
  for (const k of Object.keys(b)) if (b[k] !== undefined && a[k] === undefined) return false;
  return true;
}

export function byId(list: unknown): Map<string, any> | null {
  if (!Array.isArray(list)) return null;
  const m = new Map<string, any>();
  for (const x of list) {
    const id = idOf(x);
    if (id === null || m.has(id)) return null;
    m.set(id, x);
  }
  return m;
}

function diffFields(path: string[], a: Doc, b: Doc, out: Op[]) {
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (same(a[k], b[k])) continue;
    const p = [...path, k];
    if (b[k] === undefined) out.push({ p, d: true });
    else if (path[0] === "segments" && k === "panels") diffPanels(p, a[k], b[k], out);
    else if (path[0] === "settings" && FORMS.has(k) && isObj(a[k]) && isObj(b[k])) diffFields(p, a[k], b[k], out);
    else out.push({ p, v: b[k] });
  }
}

function diffPanels(p: string[], a: unknown, b: unknown, out: Op[]) {
  const from = byId(a), to = byId(b);
  const ops: Op[] = [];
  if (from && to) diffItems(p, from, to, ops, (path, _x, y) => ops.push({ p: path, v: y }));
  if (!from || !to || ops.length > MAX_PANEL_OPS) out.push({ p, v: b });
  else out.push(...ops);
}

function diffItems(p: string[], from: Map<string, any>, to: Map<string, any>, out: Op[], changed: (path: string[], a: any, b: any) => void) {
  for (const id of from.keys()) if (!to.has(id)) out.push({ p: [...p, id], d: true });
  for (const [id, x] of to) {
    const old = from.get(id);
    if (old === undefined) out.push({ p: [...p, id], v: x });
    else if (!same(old, x)) changed([...p, id], old, x);
  }
}

/** What to send so that a document equal to `base` becomes `next`. Fields `next` does not mention stay. */
export function diff(base: Doc | null, next: Doc): Op[] {
  const a = base ?? {};
  const out: Op[] = [];
  for (const [k, v] of Object.entries(next)) {
    if (SKIP.has(k) || v === undefined || same(a[k], v)) continue;
    if (LISTS.has(k)) {
      const from = byId(a[k] ?? []), to = byId(v);
      if (from && to) diffItems([k], from, to, out, (path, x, y) => diffFields(path, x, y, out));
      else out.push({ p: [k], v });
    } else if (isObj(v) && !WHOLE.has(k) && (a[k] === undefined || isObj(a[k]))) diffFields([k], a[k] ?? {}, v, out);
    else out.push({ p: [k], v });
  }
  return out;
}

const child = (node: any, key: string): any => (Array.isArray(node) ? node.find((x) => idOf(x) === key) : isObj(node) ? node[key] : undefined);
export const read = (doc: any, path: string[]): any => path.reduce(child, doc);

function put(node: any, path: string[], op: Op): any {
  const [key, ...rest] = path;
  if (Array.isArray(node)) {
    const i = node.findIndex((x) => idOf(x) === key);
    if (rest.length) {
      if (i < 0) return node;
      const item = put(node[i], rest, op);
      return item === node[i] ? node : node.map((x, j) => (j === i ? item : x));
    }
    if (op.d) return i < 0 ? node : node.filter((_, j) => j !== i);
    if (idOf(op.v) !== key) return node;
    return i < 0 ? [...node, op.v] : node.map((x, j) => (j === i ? op.v : x));
  }
  if (!isObj(node)) return node;
  if (rest.length) {
    const next = put(node[key], rest, op);
    return next === node[key] ? node : { ...node, [key]: next };
  }
  if (!op.d) return { ...node, [key]: op.v };
  if (!(key in node)) return node;
  const { [key]: _gone, ...left } = node;
  return left;
}

/** Applies changes without mutating; untouched parts keep their identity. Edits to a deleted object are dropped. */
export function applyOps<T extends Doc>(doc: T | null, ops: Op[]): T {
  return ops.reduce<any>((d, op) => {
    if (!op.p.length) return d;
    const [top] = op.p;
    if (op.p.length > 1 && !op.d) {
      if (LISTS.has(top) ? !Array.isArray(d[top]) : !isObj(d[top]) && !Array.isArray(d[top])) d = { ...d, [top]: LISTS.has(top) ? [] : {} };
    }
    return put(d, op.p, op);
  }, doc ?? {});
}
