// One shared layout per project. Edits go out over HTTP as small changes and come back from others the
// same way; the socket only carries cursors and a "something changed" hint. If the socket drops, polling
// takes over and nothing drawn is lost.
import { useEffect, useState, useSyncExternalStore } from "react";
import { LAYOUT_SAVED_EVENT, fetchProjectLayout, postWholeLayout } from "../api";
import { bare, overwritten, settle, withWas, type Clash, type Written } from "./clash";
import { dropCopy, keepCopy, readCopy } from "./copies";
import { applyOps, diff, read, same, type Doc, type Op } from "./ops";
import { Track } from "./motion";
import { adopt, hold, keep, keyOf } from "./unsent";

/** Browsers refuse a larger body on a request that has to outlive the page. */
const LAST_CALL_BYTES = 60_000;
const POLL_MS = 1500, POLL_LIVE_MS = 15000, RETRY_MS = 3000, BATCH = 4000, SEND_MS = 33, KEEPALIVE_MS = 20000, COPY_MS = 2000;
/** A signal too weak to answer by then counts as none, if there is a copy to open. */
const PATIENCE_MS = 6000;

export interface Peer { cid: string; uid: string; name: string; color: number; at: string | null; sel: string | null; onCanvas: boolean }
export type SaveState = "saved" | "saving" | "offline" | "denied" | "signedout";
type RemoteFn = (ops: Op[]) => void;

/**
 * An edit leaves the queue only when the server says it was stored, or that it never will be.
 * An expired sign-in is answered with a redirect to the login page (a 200), and a stale CSRF token with a 403
 * that also hands out a fresh one, so neither the status alone nor every 403 can be trusted.
 */
export async function readAnswer(r: Response): Promise<"ok" | "refused" | "signedout" | "retry"> {
  if (r.redirected) return "signedout";
  const body = await r.json().catch(() => null);
  if (r.ok) return body?.ok === true ? "ok" : "retry";
  if (r.status === 400 || r.status === 413 || (r.status === 403 && body?.code === "forbidden")) return "refused";
  return "retry";
}

export class LayoutSession {
  /** The document as this browser knows it: the server copy plus edits still on their way. */
  doc: Doc | null = null;
  peers: Peer[] = [];
  state: SaveState = "saved";
  readonly tracks = new Map<string, Track>();
  private readonly cid = crypto.randomUUID?.() ?? `c${Date.now()}${Math.random()}`;
  private epoch = "";
  private seq = 0;
  private pending: Op[] = [];
  /** Our unsent edits were held up, so others may have changed the same things without us seeing it. */
  private late = false;
  /** Objects somebody else changed while our edits waited. Theirs is shown until the person decides. */
  clash: Clash | null = null;
  /** What we typed lately, by path, to notice when somebody else's value lands on it. */
  private written = new Map<string, Written>();
  private queue: Promise<unknown> = Promise.resolve();
  private syncQueued = false;
  private opened: Promise<Doc | null> | null = null;
  private legacy = false;
  private closed = false;
  private ws: WebSocket | null = null;
  private wsFails = 0;
  private timers = new Map<string, number>();
  private listeners = new Set<RemoteFn>();
  private watchers = new Set<() => void>();
  private me = { x: null as number | null, y: null as number | null, at: null as string | null, sel: null as string | null };
  private lastSent = 0;

  private readonly unsentKey: string;
  private release = () => {};
  constructor(private readonly id: string) { this.unsentKey = keyOf(id, this.cid); }
  /** Every change to the queue goes through here, so the copy in the browser is never behind. */
  private setPending(ops: Op[]) { this.pending = ops; keep(this.unsentKey, ops); }
  private get url() { return `/api/design/projects/${encodeURIComponent(this.id)}`; }

  /** Resolves with the server document ({} when the project has no layout yet) once it can be reached. */
  open(): Promise<Doc | null> {
    const opened = (this.opened ??= new Promise((resolve) => {
      const attempt = async () => {
        if (this.closed) return resolve(null);
        const asked = this.sync();
        await Promise.race([asked, new Promise((r) => window.setTimeout(r, PATIENCE_MS))]);
        const copy = this.doc ? null : await readCopy(this.id);
        if (!this.doc && !copy) await asked;
        if (this.closed) return resolve(null);
        if (!this.doc && !copy) return this.after("open", RETRY_MS, attempt);
        this.release = hold(this.unsentKey);
        const left = await adopt(this.id, this.unsentKey);
        if (!this.doc) {
          // Not compared with the edits here: the copy already holds them, so they would look stored. The server decides later.
          this.doc = applyOps(copy!, left);
          this.setPending([...left, ...this.pending]);
          this.late = true;
          this.setState("offline");
          this.publish();
          if (left.length) void this.flush();
        } else if (left.length) {
          const r = settle(applyOps(this.doc, left), this.doc, left);
          this.doc = r.doc;
          this.setPending([...r.left, ...this.pending]);
          this.addClash(r.clash);
          this.publish();
          void this.flush();
        }
        window.addEventListener("beforeunload", this.warn);
        window.addEventListener("pagehide", this.lastCall);
        resolve(this.doc);
        this.connect();
        this.poll();
      };
      void attempt();
    }));
    // A later screen gets the document as it is now, not as it was when the first one asked.
    return opened.then((first) => first && this.doc);
  }

  close() {
    this.closed = true;
    this.timers.forEach((t) => window.clearTimeout(t));
    this.release();
    window.removeEventListener("beforeunload", this.warn);
    window.removeEventListener("pagehide", this.lastCall);
    this.ws?.close();
  }

  private warn = (e: BeforeUnloadEvent) => { if (this.pending.length) e.preventDefault(); };
  /** The page is going away: send what is left once more. The kept copy stays until the server has confirmed it to a tab. */
  private lastCall = () => {
    if (!this.pending.length || this.legacy) return;
    const body = JSON.stringify({ cid: this.cid, ops: bare(this.pending.slice(0, BATCH)) });
    if (body.length < LAST_CALL_BYTES) void fetch(`${this.url}/layout/ops`, { method: "POST", credentials: "same-origin", keepalive: true, headers: { "Content-Type": "application/json" }, body }).catch(() => undefined);
  };

  /** Changes made by others (or by another screen), already merged with our own unsent edits. */
  onRemote(fn: RemoteFn) { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; }
  watch = (fn: () => void) => { this.watchers.add(fn); return () => { this.watchers.delete(fn); }; };
  private tell() { this.watchers.forEach((f) => f()); }
  private setState(s: SaveState) { if (s !== this.state) { this.state = s; this.tell(); } }
  private after(name: string, ms: number, fn: () => void) {
    window.clearTimeout(this.timers.get(name));
    if (!this.closed) this.timers.set(name, window.setTimeout(fn, ms));
  }
  private publish() {
    this.after("copy", COPY_MS, () => { if (this.doc) void keepCopy(this.id, this.doc); });
    window.dispatchEvent(new CustomEvent(LAYOUT_SAVED_EVENT, { detail: { projectId: this.id, layout: this.doc } }));
  }

  /**
   * Sends what changed between `base` and `next`. `base` must be the document the caller was looking at
   * when it made `next`; comparing with a newer one would undo what others did in between.
   * The caller adds the returned `ops` to its base.
   */
  save(next: Doc, base: Doc): { ops: Op[]; done: Promise<boolean> } {
    const ops = diff(base, next);
    if (!ops.length) return { ops, done: this.pending.length ? this.flush() : Promise.resolve(true) };
    if (next.savedAt) ops.push({ p: ["savedAt"], v: next.savedAt });
    const kept = withWas(this.doc, ops);
    this.doc = applyOps(this.doc, ops);
    for (const { p } of ops) if (p[0] !== "savedAt") this.written.set(p.join("/"), { p, v: read(this.doc, p), at: Date.now() });
    this.setPending([...this.pending, ...kept]);
    this.publish();
    return { ops, done: this.flush() };
  }

  /** Edits the current document from a screen that keeps no copy of its own. */
  async patch(fn: (doc: Doc) => Doc): Promise<boolean> {
    const doc = this.doc;
    if (!doc) return false;
    const { ops, done } = this.save(fn(doc), doc);
    if (ops.length) this.listeners.forEach((f) => f(ops));
    return done;
  }

  private addClash(c: Clash | null) {
    if (!c) return;
    const names = new Set([...(this.clash?.names ?? []), ...c.names]);
    // One question may hold both kinds; the wording for the gap in the connection then covers it.
    const live = c.live && (this.clash ? this.clash.live : true);
    this.clash = { names: [...names], mine: [...(this.clash?.mine ?? []), ...c.mine], ...(live && { live }) };
    this.tell();
  }
  /** Ends the question about edits that waited too long: put ours back, or leave what the other person made. */
  resolveClash(useMine: boolean) {
    const c = this.clash;
    this.clash = null;
    this.tell();
    if (c && useMine) void this.patch((doc) => applyOps(doc, c.mine));
  }

  /** Requests run one at a time, so an older answer can never arrive after a newer one. */
  private enqueue<T>(job: () => Promise<T>): Promise<T> {
    const run = this.queue.then(job, job);
    this.queue = run.catch(() => undefined);
    return run;
  }

  private flush(): Promise<boolean> {
    return this.enqueue(async () => {
      // After an interruption, look first at what others did, and only then send.
      if (this.late && !this.legacy && this.pending.length && !(await this.pull())) {
        if (this.state !== "signedout") this.setState("offline");
        this.after("flush", RETRY_MS, () => void this.flush());
        return false;
      }
      while (this.pending.length) {
        this.setState("saving");
        const batch = this.pending.slice(0, BATCH);
        const answer = this.legacy
          ? ((await postWholeLayout(this.id, this.doc)) ? "ok" : "retry")
          : await fetch(`${this.url}/layout/ops`, {
              method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ cid: this.cid, ops: bare(batch) }),
            }).then(readAnswer, () => "retry" as const);
        if (answer === "ok") { this.setPending(this.pending.slice(batch.length)); continue; }
        if (answer === "refused") {
          this.setPending(this.pending.slice(batch.length));
          this.setState("denied");
          return false;
        }
        this.late = true;
        this.setState(answer === "signedout" ? "signedout" : "offline");
        this.after("flush", RETRY_MS, () => void this.flush());
        return false;
      }
      this.late = false;
      if (this.state !== "denied") this.setState("saved");
      return this.state === "saved";
    });
  }

  private sync(): Promise<void> {
    if (this.syncQueued) return this.queue.then(() => undefined);
    this.syncQueued = true;
    return this.enqueue(async () => {
      this.syncQueued = false;
      await this.pull();
    });
  }

  /** Fetches what others did. Only from inside the queue. False when the server could not be asked. */
  private async pull(): Promise<boolean> {
    if (this.legacy) return true;
    // After an interruption, ask for the whole document, to compare it with the one we knew.
    const whole = this.late && this.pending.length > 0;
    const q = new URLSearchParams({ cid: this.cid, since: String(this.seq), ...(this.epoch && !whole ? { epoch: this.epoch } : {}) });
    const res = await fetch(`${this.url}/layout/sync?${q}`, { credentials: "same-origin" }).catch(() => null);
    if (!res) return false;
    if (res.redirected && this.pending.length) this.setState("signedout");
    const body = await res.json().catch(() => null);
    if (res.status === 404 && body?.code !== "not_found") {
      // This server has no shared editing: keep the old behaviour, one document per save.
      this.legacy = true;
      this.doc ??= (await fetchProjectLayout(this.id)) ?? {};
      return true;
    }
    // Deleted, or no longer shared with this person.
    if (body?.code === "not_found" || body?.code === "forbidden") void dropCopy(this.id);
    if (!res.ok || !body?.epoch) return false;
    const first = !this.doc;
    this.receive(body);
    this.epoch = body.epoch;
    this.seq = body.seq;
    if (first) this.publish();
    if (this.state === "offline" && !this.pending.length) this.setState("saved");
    return true;
  }

  private receive(body: { doc?: Doc | null; ops?: Op[] }) {
    const before = this.doc;
    if (!before) { this.doc = applyOps(body.doc ?? {}, this.pending); return; }
    if (this.late && this.pending.length && "doc" in body) {
      const r = settle(before, body.doc ?? {}, this.pending), ops = diff(before, r.doc);
      this.setPending(r.left);
      this.addClash(r.clash);
      if (!ops.length) return;
      this.doc = r.doc;
      this.publish();
      this.listeners.forEach((f) => f(ops));
      return;
    }
    // Our unsent edits go on top: they reach the server last, so they will win there too.
    const after = applyOps(applyOps("doc" in body ? body.doc ?? {} : before, body.ops ?? []), this.pending);
    const ops = "doc" in body
      ? diff(before, after)
      : (body.ops ?? []).map(({ p }): Op => { const v = read(after, p); return v === undefined ? { p, d: true } : { p, v }; })
          .filter((o) => !same(read(before, o.p), o.v));
    if (!ops.length) return;
    this.addClash(overwritten(before, after, ops, this.written, Date.now()));
    this.doc = after;
    this.publish();
    this.listeners.forEach((f) => f(ops));
  }

  private poll = () => {
    const live = this.ws?.readyState === 1;
    this.after("poll", live || document.hidden ? POLL_LIVE_MS : POLL_MS, () => void this.sync().then(this.poll, this.poll));
  };

  private connect = () => {
    if (this.legacy || this.closed || typeof WebSocket === "undefined") return;
    const ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}${this.url}/live`);
    this.ws = ws;
    ws.onopen = () => { this.wsFails = 0; this.sendPresence(); void this.sync(); };
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.t === "changed") { if (!(m.seq <= this.seq)) void this.sync(); }
      else if (m.t === "peers") this.setPeers(m.peers);
    };
    ws.onclose = () => {
      this.setPeers([]);
      this.poll();
      // Random delay, so a restart does not bring everybody back in the same instant.
      const wait = Math.min(30000, 1000 * 2 ** this.wsFails++);
      this.after("ws", wait / 2 + Math.random() * (wait / 2), this.connect);
    };
  };

  private setPeers(list: Array<Peer & { x: number | null; y: number | null; ts: number }>) {
    const now = performance.now();
    for (const cid of this.tracks.keys()) if (!list.some((p) => p.cid === cid && p.x !== null)) this.tracks.delete(cid);
    for (const p of list) {
      if (p.x === null || p.y === null) continue;
      if (!this.tracks.has(p.cid)) this.tracks.set(p.cid, new Track());
      this.tracks.get(p.cid)!.push(p.x, p.y, p.ts, now);
    }
    const peers = list.map(({ cid, uid, name, color, at, sel, x }) => ({ cid, uid, name, color, at, sel, onCanvas: x !== null }))
      .sort((a, b) => (a.cid < b.cid ? -1 : 1));
    // Cursor movement alone must not re-render the page; the overlay reads the tracks itself.
    if (!same(peers, this.peers)) { this.peers = peers; this.tell(); }
  }

  /** Where we are. Positions are millimetres on the site plane, so zoom and window size do not matter. */
  presence(patch: Partial<LayoutSession["me"]>) {
    const next = { ...this.me, ...patch };
    if (same(next, this.me)) return;
    this.me = next;
    const wait = this.lastSent + SEND_MS - performance.now();
    if (wait <= 0) this.sendPresence();
    else this.after("send", wait, this.sendPresence);
  }

  /** `smooth` while moving; `exact` once the mouse rests, because the filter trails a little behind. */
  cursor(smooth: { x: number; y: number }, exact: { x: number; y: number }) {
    this.presence(smooth);
    this.after("settle", 80, () => this.presence(exact));
  }
  leaveCanvas() {
    window.clearTimeout(this.timers.get("settle"));
    this.presence({ x: null, y: null });
  }

  private sendPresence = () => {
    if (this.ws?.readyState === 1) {
      this.lastSent = performance.now();
      this.ws.send(JSON.stringify({ ...this.me, ts: Date.now() }));
    }
    this.after("send", KEEPALIVE_MS, this.sendPresence);
  };
}

const sessions = new Map<string, { s: LayoutSession; users: number }>();

/** Shared by every screen of a project; closed a moment after the last one lets go. */
export function useLayoutSession(projectId: string | null): LayoutSession | null {
  const [session, setSession] = useState<LayoutSession | null>(null);
  useEffect(() => {
    if (!projectId) { setSession(null); return; }
    const e = sessions.get(projectId) ?? { s: new LayoutSession(projectId), users: 0 };
    sessions.set(projectId, e);
    e.users++;
    setSession(e.s);
    void e.s.open();
    return () => {
      e.users--;
      window.setTimeout(() => {
        if (e.users || sessions.get(projectId) !== e) return;
        sessions.delete(projectId);
        e.s.close();
      }, 2000);
    };
  }, [projectId]);
  return session;
}

const none = () => () => undefined;
const NO_PEERS: Peer[] = [];
export const usePeers = (s: LayoutSession | null): Peer[] => useSyncExternalStore(s?.watch ?? none, () => s?.peers ?? NO_PEERS);
export const useClash = (s: LayoutSession | null): Clash | null => useSyncExternalStore(s?.watch ?? none, () => s?.clash ?? null);
export const useSaveState = (s: LayoutSession | null): SaveState => useSyncExternalStore(s?.watch ?? none, () => s?.state ?? "saved");
