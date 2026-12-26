import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown, Info, OctagonAlert, PencilLine } from "lucide-react";
import { reveal } from "./reveal";
import { LEVELS, ofLevel, type Level, type Warning } from "./warnings";
import type { ModuleId } from "./steps";
import RoofTypeAsk from "./RoofTypeAsk";

/** Two columns of content plus an optional right sidebar; the frame every v2 screen sits in. */
export function Screen({ children, side, label }: { children: ReactNode; side?: ReactNode; label: string }) {
  return (
    <div className="s2-screen">
      <section className="s2-main" aria-label={label}>{children}</section>
      {side && <aside className="s2-side" aria-label="Ringkasan">{side}</aside>}
    </div>
  );
}

export const Title = ({ children, sub, end }: { children: ReactNode; sub?: ReactNode; end?: ReactNode }) => (
  <div className="s2-title"><div><h1>{children}</h1>{sub && <p>{sub}</p>}</div>{end}</div>
);

export const Metric = ({ label, value, unit }: { label: string; value: ReactNode; unit?: string }) => (
  <div className="s2-metric"><span>{label}</span><b>{value}</b>{unit && <i>{unit}</i>}</div>
);

export const Card = ({ label, value, unit, note }: { label: string; value: ReactNode; unit?: string; note?: ReactNode }) => (
  <div className="s2-card"><span>{label}</span><div><b>{value}</b>{unit && <i>{unit}</i>}</div>{note && <small>{note}</small>}</div>
);

export const Section = ({ title, end, className, children }: { title: string; end?: ReactNode; className?: string; children: ReactNode }) => (
  <section className={className ? `s2-section ${className}` : "s2-section"}><header><h2>{title}</h2>{end}</header>{children}</section>
);

/** A section for things not every project needs: closed it still says what is set in it, and it opens by itself when something is wrong. */
const leftOpen = new Set<string>();
export const Fold = ({ title, state, alert, warn = alert, keep, children }: { title: string; /** Remembers under this name that it was opened, for a panel that is drawn anew per object. */ keep?: string; state?: string; alert?: boolean; /** Coloured, but left closed. */ warn?: boolean; children: ReactNode }) => (
  <details className="s2-section s2-fold" open={alert || (keep && leftOpen.has(keep)) || undefined} onToggle={keep ? (e) => { if (e.currentTarget.open) leftOpen.add(keep); else leftOpen.delete(keep); } : undefined}><summary><h2>{title}</h2>{state && <span className={warn ? "is-warn" : undefined}>{state}</span>}<ChevronDown size={14} aria-hidden="true" /></summary>{children}</details>
);

export const Row = ({ label, value, tone }: { label: ReactNode; value: ReactNode; tone?: Tone }) => (
  <div className="s2-row"><span>{label}</span><b className={tone ? `is-${tone}` : undefined}>{value}</b></div>
);

export type Tone = "ok" | "warn" | "error" | "muted";
export const Status = ({ tone, children }: { tone: Tone; children: ReactNode }) => <span className={`s2-status is-${tone}`}>{children}</span>;

/** Beside the title of a screen whose result still needs an expert: seen without scrolling, never inside a fold. */
export const NotSigned = ({ children }: { children: ReactNode }) => <span className="s2-status is-warn s2-not-signed" role="note">{children}</span>;

export interface Col<T> { head: string; cell: (r: T, i: number) => ReactNode; right?: boolean; width?: string }
export function Table<T>({ cols, rows, empty, label, foot, rowKey }: {
  cols: Col<T>[]; rows: T[]; empty: string; label: string; foot?: ReactNode[]; rowKey: (r: T, i: number) => string;
}) {
  return (
    <div className="s2-table-wrap">
      <table className="s2-table" aria-label={label}>
        <colgroup>{cols.map((c) => <col key={c.head} style={{ width: c.width }} />)}</colgroup>
        <thead><tr>{cols.map((c) => <th key={c.head} scope="col" className={c.right ? "r" : undefined}>{c.head}</th>)}</tr></thead>
        <tbody>
          {rows.map((r, i) => <tr key={rowKey(r, i)}>{cols.map((c) => <td key={c.head} className={c.right ? "r" : undefined}>{c.cell(r, i)}</td>)}</tr>)}
          {!rows.length && <tr><td colSpan={cols.length} className="s2-empty-cell">{empty}</td></tr>}
        </tbody>
        {foot && rows.length > 0 && <tfoot><tr>{foot.map((f, i) => <td key={i} className={cols[i]?.right ? "r" : undefined}>{f}</td>)}</tr></tfoot>}
      </table>
    </div>
  );
}

/** Each level has its own icon and word, so colour is never the only sign. */
const LEVEL_ICON = { limit: OctagonAlert, note: Info, missing: PencilLine } as const;
export const LevelIcon = ({ level, size = 14 }: { level: Level; size?: number }) => { const I = LEVEL_ICON[level]; return <I size={size} className={`s2-level-icon is-${level}`} aria-hidden="true" />; };

/** Grouped by level, out of limits first. With a `title` of the screen's own it is one group, each line naming its level. */
export function WarningList({ items, go, title }: { items: Warning[]; go: (m: ModuleId) => void; title?: string }) {
  const groups = LEVELS.map((l) => ({ ...l, list: ofLevel(items, l.id) })).filter((g) => g.list.length);
  if (!groups.length) return null;
  const lines = (list: Warning[]) => (
      <ul className="s2-warnings">
        {list.map((w) => (
          <li key={w.id}>
            <LevelIcon level={w.level} />
            <div><b>{w.title}</b>{title && <small className={`s2-level is-${w.level}`}>{LEVELS.find((l) => l.id === w.level)!.head}</small>}<p>{w.body}</p>{w.roofTypeOf && <RoofTypeAsk projectId={w.roofTypeOf} />}{w.action && <button type="button" className="s2-link" onClick={() => { go(w.action!.to); if (w.action!.at) void reveal(w.action!); }}>{w.action.label}</button>}</div>
          </li>
        ))}
      </ul>
  );
  if (title) return <Section title={title}>{lines(groups.flatMap((g) => g.list))}</Section>;
  return <>{groups.map((g) => <Section key={g.id} className={`s2-warn-group is-${g.id}`} title={g.head}>{lines(g.list)}</Section>)}</>;
}

export const Empty = ({ title, body, action }: { title: string; body: ReactNode; action?: ReactNode }) => (
  <div className="s2-empty"><b>{title}</b><p>{body}</p>{action}</div>
);

/** Bars with only the largest and smallest labelled; the table for screen readers carries every value. */
export function Bars({ values, labels, format, height = 214, label, tickEvery = 1 }: {
  values: Array<number | null>; labels: string[]; format: (v: number) => string; height?: number; label: string; tickEvery?: number;
}) {
  const known = values.filter((v): v is number => v !== null);
  const max = Math.max(...known, 0), min = Math.min(...known);
  // Equal bars carry one label between them, or the numbers run into each other.
  const marks = known.length > 1 ? [values.indexOf(max), values.indexOf(min)] : [];
  const plot = height - 44;
  return (
    <figure className="s2-bars" style={{ height }} aria-label={label}>
      <ol>
        {values.map((v, i) => {
          const marked = v !== null && marks.includes(i);
          return (
            <li key={labels[i]} title={v === null ? `${labels[i]}: tidak ada data` : `${labels[i]}: ${format(v)}`}>
              {marked && <em>{format(v)}</em>}
              <i style={{ height: v === null || max <= 0 ? 0 : Math.max(1, (Math.max(0, v) / max) * plot) }} />
              <span className={i % tickEvery && i !== values.length - 1 ? "is-hidden" : undefined}>{labels[i]}</span>
            </li>
          );
        })}
      </ol>
    </figure>
  );
}

/** A cell that looks like text until it is used; saves on Enter or when leaving it. */
export function Cell({ value, label, onCommit, money }: { value: string; label: string; onCommit: (v: string) => void; money?: boolean }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return <input className={`s2-cell ${money ? "r" : ""}`} aria-label={label} placeholder={money ? "Isi" : ""} inputMode={money ? "numeric" : undefined} value={text}
    onChange={(e) => setText(e.target.value)} onFocus={(e) => e.target.select()}
    onBlur={() => { if (text !== value) onCommit(text); }}
    onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") setText(value); }} />;
}

/** Button that opens a small menu. Closes on Escape, on a click outside and after a choice. */
export function Menu({ button, label, children, align = "left" }: { button: ReactNode; label: string; children: ReactNode; align?: "left" | "right" }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); box.current?.querySelector("button")?.focus(); } };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc); };
  }, [open]);
  return (
    <div className="s2-menu" ref={box}>
      <button type="button" className="s2-menu-btn" aria-label={label} aria-expanded={open} onClick={() => setOpen((v) => !v)}>{button}</button>
      <div className={`s2-menu-list is-${align} ${open ? "is-open" : ""}`} aria-hidden={!open} onClick={(e) => { if ((e.target as HTMLElement).closest("button,a")) setOpen(false); }}>{children}</div>
    </div>
  );
}

/** Profile picture, or the first letter of the name. */
export const Avatar = ({ name, src }: { name: string; src?: string | null }) => (src ? <img className="s2-avatar" src={src} alt="" /> : <span className="s2-avatar">{name.slice(0, 1).toUpperCase()}</span>);
