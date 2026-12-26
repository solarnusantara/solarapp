// The String screen's say over how the cable runs through a string and how strings are numbered, with the result drawn on the plan.
import { useMemo, useState } from "react";
import { num } from "./format";
import { stringRuns } from "./stringRuns";
import { DEFAULT_FORMAT, DEFAULT_ROUTE, FORMATS, ORDERS, STARTS, formatProblem, nameSize, stringName, type Numbering, type NumberOrder, type Start, type StringRoute } from "./stringOpts";
import { inverterRows } from "./electrical";
import { Row, Section } from "./ui";
import type { StudioData } from "./useStudioData";

/** Above this many strings their numbers would cover each other. */
const NAMED = 120;

/** The path of every string over the plan: plus end a square, minus end a ring, as on the drawings. */
export function StringPaths({ data, at, unit }: { data: StudioData; at: number; unit: number }) {
  const d = data.design, runs = stringRuns(d);
  const paths = useMemo(() => {
    const mid = (i: number) => { const p = d.panels[i]; return { x: p.x + p.w / 2, y: p.y + p.h / 2 }; };
    const out = { own: "", other: "", plus: "", minus: "", names: [] as Array<{ x: number; y: number; t: string }> };
    for (const s of runs) {
      const pts = s.at.map(mid), line = `M${pts.map((q) => `${q.x},${q.y}`).join("L")}`, a = pts[0], z = pts[pts.length - 1];
      if (s.inverter === at) out.own += line; else out.other += line;
      out.plus += `M${a.x - unit},${a.y - unit}h${2 * unit}v${2 * unit}h${-2 * unit}z`;
      out.minus += `M${z.x - unit},${z.y}a${unit},${unit} 0 1,0 ${2 * unit},0a${unit},${unit} 0 1,0 ${-2 * unit},0`;
      if (s.inverter === at) out.names.push({ x: a.x, y: a.y - unit * 1.6, t: s.name });
    }
    if (out.names.length > NAMED) out.names = [];
    // Big enough to read on screen, smaller only as far as they would otherwise cover each other.
    const ys = d.panels.flatMap((p) => [p.y, p.y + p.h]), xs = d.panels.flatMap((p) => [p.x, p.x + p.w]);
    const span = xs.length ? Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) : 0;
    return { ...out, size: nameSize(out.names, Math.max(unit * 3, span / 55), unit * 3) };
  }, [runs, at, unit, d.panels]);
  const per = d.solution?.optimiser?.per;
  const marks = useMemo(() => (per ? runs.flatMap((s) => s.at.filter((_, k) => k % per === 0).map((i) => `M${d.panels[i].x + d.panels[i].w / 2},${d.panels[i].y + d.panels[i].h / 2 - unit * 2}v${unit * 4}`)).join("") : ""), [runs, per, unit, d.panels]);
  return (
    <g aria-hidden="true">
      <path className="s2-route" d={paths.other} strokeWidth={unit / 4} opacity={0.35} />
      <path className="s2-route" d={paths.own} strokeWidth={unit / 2.5} />
      <path className="s2-route-plus" d={paths.plus} strokeWidth={unit / 4} />
      <path className="s2-route-minus" d={paths.minus} strokeWidth={unit / 2.5} />
      <path className="s2-route" d={marks} strokeWidth={unit / 2} />
      {paths.names.map((n, i) => <text key={i} className="s2-route-name" x={n.x} y={n.y} textAnchor="middle" fontSize={paths.size} strokeWidth={paths.size / 4}>{n.t}</text>)}
    </g>
  );
}

export default function StringRoutePanel({ data }: { data: StudioData }) {
  const d = data.design, route = d.stringOpts?.route ?? null, naming = d.stringOpts?.naming ?? null;
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const [own, setOwn] = useState<string | null>(null);
  const runs = stringRuns(d), rows = useMemo(() => inverterRows(d), [d]);
  const dc = runs.reduce((a, x) => a + x.plus.m + x.minus.m, 0), drop = Math.max(0, ...rows.map((r) => r.dcDropPct));
  const save = async (p: { stringRoute?: StringRoute | null; stringNumbering?: Numbering | null }, done: string) => {
    if (!data.session?.doc) return setNote({ text: "Proyek belum terbaca dari server. Coba lagi sebentar.", bad: true });
    const ok = await data.session.patch((doc) => ({ ...doc, ...p }));
    setNote(ok ? { text: done } : { text: data.session.state === "denied" ? "Tidak punya izin menyimpan." : "Belum tersimpan. Dikirim lagi otomatis.", bad: true });
  };
  const r = route ?? DEFAULT_ROUTE, format = naming?.format ?? DEFAULT_FORMAT, order = naming?.order ?? "susunan";
  const setRoute = (p: Partial<StringRoute>) => void save({ stringRoute: { ...r, ...p } }, "Jalur string digambar ulang. Panjang kabel DC, drop dan gambar ikut.");
  const setNaming = (p: Partial<Numbering>) => void save({ stringNumbering: { format, order, ...p } }, `Nomor ${num(runs.length)} string diganti, di gambar, jadwal kabel, label dan lembar uji.`);
  const custom = own !== null || !FORMATS.includes(format), typed = own ?? format, problem = own !== null ? formatProblem(own) : null;
  const sample = (f: string) => [1, 2].map((s) => stringName(f, { i: 1, m: 1, p: s, s, n: s })).join(", ");
  const commit = () => { if (own === null || problem) return; setOwn(null); if (own !== format) setNaming({ format: own }); };
  return (
    <>
      <Section title="Jalur dalam string" end={route ? <button type="button" className="s2-link" onClick={() => void save({ stringRoute: null }, "Kembali ke urutan otomatis.")}>Kembali ke otomatis</button> : <span className="s2-unit">otomatis</span>}>
        <div className="s2-field">Pola
          <div className="s2-toggle" role="group" aria-label="Pola jalur">{([["snake", "Berkelok"], ["leapfrog", "Lompat satu"]] as const).map(([v, l]) => <button type="button" key={v} aria-pressed={r.pattern === v} title={v === "snake" ? "Snake: modul demi modul, bolak-balik tiap baris" : "Leapfrog: berangkat lewati satu, pulang isi yang dilewati, kedua ujung di sisi yang sama"} onClick={() => setRoute({ pattern: v })}>{l}</button>)}</div>
        </div>
        <label className="s2-field"><span>Ujung plus mulai dari</span><select className="s2-select" value={r.start} onChange={(e) => setRoute({ start: e.target.value as Start })}>{Object.entries(STARTS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        <div className="s2-field">Arah
          <div className="s2-toggle" role="group" aria-label="Arah jalur">{([["row", "Per baris"], ["col", "Per kolom"]] as const).map(([v, l]) => <button type="button" key={v} aria-pressed={r.along === v} onClick={() => setRoute({ along: v })}>{l}</button>)}</div>
        </div>
        <Row label="Kabel DC, plus dan minus" value={`${num(dc)} m`} />
        <Row label="Drop DC terbesar" value={`${num(drop, 2)} %`} tone={drop > 1.5 ? "warn" : undefined} />
        <p className="s2-note">Untuk urutan sendiri: Ubah string, lalu centang &quot;Urutan kabel mengikuti urutan klik&quot;.</p>
      </Section>
      <Section title="Nomor string" end={<span className="s2-unit">contoh {sample(format)}</span>}>
        <label className="s2-field"><span>Format</span><select className="s2-select" value={custom ? "own" : format} onChange={(e) => { if (e.target.value === "own") return setOwn(format); setOwn(null); setNaming({ format: e.target.value }); }}>
          {FORMATS.map((f) => <option key={f} value={f}>{sample(f)}</option>)}<option value="own">Susun sendiri</option></select></label>
        {custom && <label className="s2-field"><span>Pola nomor</span><input className="s2-input" value={typed} maxLength={24} spellCheck={false} onChange={(e) => setOwn(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") setOwn(null); }} /></label>}
        {custom && <p className={`s2-note ${problem ? "is-error" : ""}`}>{problem ?? `{i} inverter, {m} MPPT, {p} urutan di MPPT, {s} string di inverter, {n} urutan seluruh proyek. {ss} berarti dua angka. Contoh: ${sample(typed)}.`}</p>}
        <label className="s2-field"><span>Urutan penomoran</span><select className="s2-select" value={order} onChange={(e) => setNaming({ order: e.target.value as NumberOrder })}>{Object.entries(ORDERS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
      </Section>
      {note && <p className={`s2-panel-note s2-note ${note.bad ? "is-error" : ""}`} role="status">{note.text}</p>}
    </>
  );
}
