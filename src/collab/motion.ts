// Smooth remote cursors, with the same method as the shared PR form (erpsonus templates/scm/pr_new.html):
// a 1-euro filter removes hand tremor before sending, and the receiver draws slightly in the past so it can
// follow a curve through real samples. Easing each step would pulse, and guessing ahead would overshoot.

export class OneEuro {
  private x: number | null = null;
  private dx = 0;
  private t = 0;
  constructor(private minCutoff = 1, private beta = 0.007) {}
  next(x: number, t: number): number {
    if (this.x === null) { this.x = x; this.t = t; return x; }
    const dt = Math.max(1, t - this.t) / 1000;
    const alpha = (cutoff: number) => 1 / (1 + 1 / (2 * Math.PI * cutoff) / dt);
    this.dx += alpha(1) * ((x - this.x) / dt - this.dx);
    this.x += alpha(this.minCutoff + this.beta * Math.abs(this.dx)) * (x - this.x);
    this.t = t;
    return this.x;
  }
  reset() { this.x = null; this.dx = 0; }
}

export interface Sample { t: number; x: number; y: number }

/** Cubic through p1 and p2 whose slopes follow the real time between samples. */
function curve(t0: number, p0: number, t1: number, p1: number, t2: number, p2: number, t3: number, p3: number, t: number) {
  const dt = t2 - t1;
  if (dt <= 0) return p2;
  const u = (t - t1) / dt, u2 = u * u, u3 = u2 * u;
  const m1 = t2 > t0 ? ((p2 - p0) / (t2 - t0)) * dt : 0;
  const m2 = t3 > t1 ? ((p3 - p1) / (t3 - t1)) * dt : 0;
  return (2 * u3 - 3 * u2 + 1) * p1 + (u3 - 2 * u2 + u) * m1 + (3 * u2 - 2 * u3) * p2 + (u3 - u2) * m2;
}

const STEP_MS = 33, LAG_MIN = 60, LAG_MAX = 300, KEEP = 12;

/** Recent positions of one remote cursor. */
export class Track {
  private buf: Sample[] = [];
  private gaps: number[] = [];
  private offset = Infinity;
  private lag = 120;
  private lastDraw = 0;

  /** `sent` is the sender's clock, `now` ours; the smallest difference seen is taken as the clock offset. */
  push(x: number, y: number, sent: number, now: number) {
    this.offset = Math.min(this.offset, now - sent);
    const t = sent + this.offset;
    const last = this.buf[this.buf.length - 1];
    if (last && t <= last.t) return;
    if (last) {
      const gap = t - last.t;
      // Nothing is sent while the mouse rests, so hold the old position until just before the new one.
      if (gap > STEP_MS * 4) this.buf.push({ ...last, t: t - STEP_MS });
      else this.gaps = [...this.gaps, gap].slice(-30);
    }
    this.buf = [...this.buf, { t, x, y }].slice(-KEEP);
  }

  at(now: number): { x: number; y: number } | null {
    const b = this.buf;
    if (!b.length) return null;
    const sorted = [...this.gaps].sort((p, q) => p - q);
    const want = Math.min(LAG_MAX, Math.max(LAG_MIN, (sorted[Math.ceil(sorted.length * 0.9) - 1] ?? 100) + 20));
    // Grow at once when the network slows, shrink slowly: a stall is visible, a little delay is not.
    const elapsed = this.lastDraw ? now - this.lastDraw : 0;
    this.lag = want > this.lag ? want : Math.max(want, this.lag - elapsed * 0.005);
    this.lastDraw = now;
    const t = now - this.lag;
    const last = b[b.length - 1];
    if (t >= last.t) return { x: last.x, y: last.y };
    if (t <= b[0].t) return { x: b[0].x, y: b[0].y };
    let i = 0;
    while (b[i + 1].t < t) i++;
    const p1 = b[i], p2 = b[i + 1];
    if (p1.x === p2.x && p1.y === p2.y) return { x: p1.x, y: p1.y };
    const p0 = b[i - 1] ?? { ...p1, t: p1.t - (p2.t - p1.t) };
    const p3 = b[i + 2] ?? { ...p2, t: p2.t + (p2.t - p1.t) };
    const on = (k: "x" | "y") => curve(p0.t, p0[k], p1.t, p1[k], p2.t, p2[k], p3.t, p3[k], t);
    return { x: on("x"), y: on("y") };
  }
}
