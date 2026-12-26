import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Check, ChevronDown, Clock, TriangleAlert } from "lucide-react";
import { capacityClass } from "./cad/documents";
import { useDrawings } from "./DrawingsScreen";
import { inverterRows, protection, serviceCable, serviceText } from "./electrical";
import { num } from "./format";
import { NumberField } from "./LayoutFrame";
import { dutyOf } from "./grid/fault";
import { PlnAsk } from "./SiteFields";
import { DOC, type DocKey } from "./grid/require";
import { studyOf } from "./grid/study";
import { setPitch } from "./roof/facts";
import { filled, groupsFor, lapse, migrateSite, siteOf, type Field, type Gap, type SiteData, type SiteKey } from "./siteData";
import type { ModuleId } from "./steps";
import { surveyOf } from "./survey";
import { TextField } from "./SurveyScreen";
import { Row, Screen, Section, Status, Title } from "./ui";
import type { StudioData } from "./useStudioData";

/** The field somebody clicked through to; the page reads it once when it opens. */
let wanted: SiteKey | null = null;

/** The groups under four headings, so the closed list reads as a table of contents. Whatever is not named here belongs to the mounting. */
const PARTS: Array<{ title: string; ids?: string[] }> = [
  { title: "Listrik", ids: ["grid", "panel", "inverter", "net", "beban", "inv-grid", "mlpe", "opt", "micro", "route", "earth", "lps", "acdb"] },
  { title: "Struktur dan izin", ids: ["roof", "approval", "study"] },
  { title: "Mounting dan jalur" },
  { title: "Pemasangan alat", ids: ["invwall", "pad", "small"] },
];
const partOf = (id: string) => PARTS.find((p) => p.ids?.includes(id)) ?? PARTS[2];

/** What a sheet still lacks. Each line opens the place where it is settled. */
export function GapList({ gaps, go, onHere, title = "Data yang belum ada" }: { gaps: Gap[]; go: (m: ModuleId) => void; /** Where a gap that is filled on this very screen leads. */ onHere?: (g: Gap) => void; title?: string }) {
  if (!gaps.length) return null;
  return (
    <Section title={title}>
      {gaps.map((g) => g.to === "cad" && !onHere ? <p key={g.text} className="s2-note">{g.text}.</p> : (
        <button key={g.text} type="button" className="s2-gap" onClick={() => { if (g.key) wanted = g.key; if (g.to === "cad") onHere!(g); else go(g.key ? "site" : g.to!); }}>
          {g.key ? <Clock size={14} className="s2-dim" aria-hidden="true" /> : <TriangleAlert size={14} className="is-warn" aria-hidden="true" />}<span>{g.text}</span><ArrowRight size={14} aria-hidden="true" />
        </button>
      ))}
    </Section>
  );
}

/** Fields a project can do without, so they do not count as waiting. */
const OPTIONAL: SiteKey[] = ["iscMaxKa", "iscMinKa", "iscOne", "iscKaAt", "skMaxMva", "skMinMva", "skOne"];

export default function SiteDataScreen({ data, go }: { data: StudioData; go: (m: ModuleId) => void }) {
  const { design: d, layout, session } = data, site = siteOf(layout), set = useDrawings(data), page = useRef<HTMLDivElement>(null);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const rows = useMemo(() => inverterRows(d), [d]), p = useMemo(() => protection(d, rows, 0), [d, rows]), many = (d.solution?.acPanels.length ?? 1) > 1;
  const groups = groupsFor({ ground: d.ground, many, cls: capacityClass(d.dcKwp ?? 0), roofType: surveyOf(layout).roofType, mlpe: site.mlpe }), fields = groups.flatMap((g) => g.fields).filter((f) => !OPTIONAL.includes(f.key)), done = fields.filter((f) => filled(site, f.key)).length;
  useEffect(() => {
    if (!wanted) return;
    const at = page.current?.querySelector<HTMLElement>(`[data-key="${wanted}"]`); wanted = null;
    const fold = at?.closest("details"); if (fold) fold.open = true;
    at?.scrollIntoView({ block: "center" }); at?.querySelector<HTMLElement>("input,select")?.focus();
  }, []);
  const save = async (key: SiteKey, v: string | number | undefined) => {
    if (!session?.doc) return setNote({ text: "Proyek belum terbaca dari server. Coba lagi sebentar.", bad: true });
    const ok = await session.patch((doc: any) => { const next: Record<string, any> = { ...migrateSite(doc.settings?.siteData ?? {}), [key]: v }; if (v === undefined || v === "") delete next[key];
      // An attached study is recorded for the design it was attached to.
      else if (Object.values(DOC).includes(key as DocKey)) next.docFor = { ...next.docFor, [key]: studyOf(d, layout)?.key }; if (key === "purlinPitchMm" && doc.settings?.system !== "Ground-mounted") return setPitch(doc, v); return { ...doc, settings: { ...doc.settings, siteData: lapse(doc.settings?.siteData, next) } }; });
    setNote(ok ? { text: "Tersimpan" } : { text: session.state === "denied" ? "Tidak punya izin menyimpan." : "Belum tersimpan. Mencoba lagi otomatis.", bad: true });
  };
  const input = (f: Field) => {
    const v = site[f.key as keyof SiteData];
    if (f.kind === "number") return <NumberField label={f.label} unit={f.unit} digits={f.digits ?? 0} min={f.min} max={f.max} value={(v as number) ?? NaN} onCommit={(x) => void save(f.key, x)} onClear={() => void save(f.key, undefined)} />;
    if (f.kind === "choice") return <label className="s2-field"><span>{f.label}</span><select value={(v as string) ?? ""} onChange={(e) => void save(f.key, e.target.value)}><option value="">Belum diisi</option>{f.options!.map((o) => <option key={o}>{o}</option>)}</select></label>;
    return <TextField label={f.label} type={f.kind} value={(v as string) ?? ""} onCommit={(x) => void save(f.key, x)} />;
  };
  /** Sheets that still wait for a field of this group. */
  const waiting = (keys: SiteKey[]) => [...new Set((set?.sheets ?? []).filter((s) => s.missing.some((m) => m.key && keys.includes(m.key))).map((s) => s.no))];
  const listed = groups.map((g) => { const f = g.fields.filter((x) => !OPTIONAL.includes(x.key)); return { g, wait: waiting(g.fields.map((x) => x.key)), need: f.length, have: f.filter((x) => filled(site, x.key)).length }; });
  // Opens where the work is, once: filling the last field must not close the group under somebody's hands.
  const [only, setOnly] = useState(false), [first] = useState(() => listed.find((x) => x.have < x.need)?.g.id);
  const isc = rows[0] ? dutyOf(d) : null, service = many ? null : serviceCable(d, rows, p?.incomerA ?? null), bus = p?.ac.find((r) => r.item === "Busbar LVMDP"), open = set?.sheets.filter((s) => s.missing.length).length ?? 0;
  const side = (
    <>
      <Section title="Hasil dari isian ini">
        <Row label="Arus hubung singkat" value={isc ? `${num(isc.ka, 1)} kA` : "Menunggu data"} tone={isc ? undefined : "muted"} />
        {!many && <Row label="Kabel ACDB ke LVMDP" value={service ? serviceText(service) : site.lvmdpM && p?.incomerA ? "Di luar daftar kabel" : "Menunggu data"} tone={service ? undefined : site.lvmdpM && p?.incomerA ? "error" : "muted"} />}
        {bus && <Row label="Busbar LVMDP" value={{ ok: "Cukup", warn: "Bisa kelebihan beban", need: "Menunggu data", error: "Tidak cukup" }[bus.check]} tone={bus.check === "need" ? "muted" : bus.check} />}
        {isc && <p className="s2-note">{isc.from}{isc.firm ? "." : ", masih perkiraan."}</p>}
      </Section>
      {set && <Section title="Gambar"><Row label="Lembar yang masih menunggu" value={`${open} dari ${set.sheets.length}`} tone={open ? "warn" : "ok"} /><button type="button" className="s2-btn is-wide" onClick={() => go("cad")}>Buka Gambar</button></Section>}
      <p className={`s2-note ${note?.bad ? "is-error" : ""}`} role="status">{note?.text ?? "Isian langsung masuk ke gambar dan terlihat oleh semua orang di proyek ini."}</p>
    </>
  );
  return (
    <Screen label="Data lapangan" side={side}>
      <Title sub="Data yang hanya bisa datang dari lokasi, PLN, datasheet atau ahli struktur. Yang kosong tidak ditebak." end={<Status tone={done === fields.length ? "ok" : "warn"}>{done} dari {fields.length} isian</Status>}>Data lapangan</Title>
      <PlnAsk data={data} />
      <div className="gb-tabs s2-site-pick" role="group" aria-label="Isian yang ditampilkan">
        <button type="button" className={only ? undefined : "is-on"} aria-pressed={!only} onClick={() => setOnly(false)}>Semua</button>
        <button type="button" className={only ? "is-on" : undefined} aria-pressed={only} onClick={() => setOnly(true)}>Ditunggu gambar, {listed.filter((x) => x.wait.length).length} kelompok</button>
      </div>
      <div ref={page} className="s2-site">
        {PARTS.map((part) => { const here = listed.filter((x) => partOf(x.g.id) === part && (!only || x.wait.length)); return here.length > 0 && (
          <div key={part.title} className="s2-site-part">
            <h3>{part.title}</h3>
            {here.map(({ g, wait, need, have }) => (
              <details key={g.id} className="s2-section s2-fold s2-site-group" open={g.id === first || undefined}>
                <summary><h2>{g.title}</h2>{wait.length > 0 && <span className="s2-site-wait">Ditunggu {wait.length} lembar</span>}{have === need ? <span className="is-done"><Check size={14} aria-hidden="true" />Lengkap</span> : <span>{have} dari {need}</span>}<ChevronDown size={14} aria-hidden="true" /></summary>
                <p className="s2-note">Dari {g.from}.{wait.length > 0 && ` Ditunggu oleh ${wait.join(", ")}.`}</p>
                <div className="s2-form-3">{g.fields.map((f) => <div key={f.key} data-key={f.key}>{input(f)}{f.hint && <small className="s2-sub">{f.hint}</small>}</div>)}</div>
              </details>
            ))}
          </div>
        ); })}
        {only && !listed.some((x) => x.wait.length) && <p className="s2-note">Tidak ada lembar yang menunggu data lapangan.</p>}
      </div>
    </Screen>
  );
}
