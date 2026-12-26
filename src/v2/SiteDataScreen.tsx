import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, Clock, TriangleAlert } from "lucide-react";
import { capacityClass } from "./cad/documents";
import { useDrawings } from "./DrawingsScreen";
import { inverterRows, protection, serviceCable, serviceText } from "./electrical";
import { num } from "./format";
import { NumberField } from "./LayoutFrame";
import { filled, groupsFor, shortCircuit, siteOf, type Field, type Gap, type SiteData, type SiteKey } from "./siteData";
import type { ModuleId } from "./steps";
import { surveyOf } from "./survey";
import { TextField } from "./SurveyScreen";
import { Row, Screen, Section, Status, Title } from "./ui";
import type { StudioData } from "./useStudioData";

/** The field somebody clicked through to; the page reads it once when it opens. */
let wanted: SiteKey | null = null;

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

export default function SiteDataScreen({ data, go }: { data: StudioData; go: (m: ModuleId) => void }) {
  const { design: d, layout, session } = data, site = siteOf(layout), set = useDrawings(data), page = useRef<HTMLDivElement>(null);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const rows = useMemo(() => inverterRows(d), [d]), p = useMemo(() => protection(d, rows, 0), [d, rows]), many = (d.solution?.acPanels.length ?? 1) > 1;
  const groups = groupsFor({ ground: d.ground, many, cls: capacityClass(d.dcKwp ?? 0), roofType: surveyOf(layout).roofType, mlpe: site.mlpe }), fields = groups.flatMap((g) => g.fields).filter((f) => f.key !== "iscKa"), done = fields.filter((f) => filled(site, f.key)).length;
  useEffect(() => {
    if (!wanted) return;
    const at = page.current?.querySelector<HTMLElement>(`[data-key="${wanted}"]`); wanted = null;
    at?.scrollIntoView({ block: "center" }); at?.querySelector<HTMLElement>("input,select")?.focus();
  }, []);
  const save = async (key: SiteKey, v: string | number | undefined) => {
    if (!session?.doc) return setNote({ text: "Proyek belum terbaca dari server. Coba lagi sebentar.", bad: true });
    const ok = await session.patch((doc: any) => { const next = { ...doc.settings?.siteData, [key]: v }; if (v === undefined || v === "") delete next[key]; return { ...doc, settings: { ...doc.settings, siteData: next } }; });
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
  const isc = rows[0] ? shortCircuit(site, rows[0].vac) : null, service = many ? null : serviceCable(d, rows, p?.incomerA ?? null), bus = p?.ac.find((r) => r.item === "Busbar LVMDP"), open = set?.sheets.filter((s) => s.missing.length).length ?? 0;
  const side = (
    <>
      <Section title="Hasil dari isian ini">
        <Row label="Arus hubung singkat" value={isc ? `${num(isc.ka, 1)} kA` : "Menunggu data"} tone={isc ? undefined : "muted"} />
        {!many && <Row label="Kabel ACDB ke LVMDP" value={service ? serviceText(service) : site.lvmdpM && p?.incomerA ? "Di luar daftar kabel" : "Menunggu data"} tone={service ? undefined : site.lvmdpM && p?.incomerA ? "error" : "muted"} />}
        {bus && <Row label="Busbar LVMDP" value={{ ok: "Cukup", warn: "Bisa kelebihan beban", need: "Menunggu data", error: "Tidak cukup" }[bus.check]} tone={bus.check === "need" ? "muted" : bus.check} />}
        {isc?.from === "trafo" && <p className="s2-note">Dihitung di terminal trafo menurut IEC 60909. Arus di panel lebih kecil, jadi angka ini aman untuk memilih pemutus.</p>}
      </Section>
      {set && <Section title="Gambar"><Row label="Lembar yang masih menunggu" value={`${open} dari ${set.sheets.length}`} tone={open ? "warn" : "ok"} /><button type="button" className="s2-btn is-wide" onClick={() => go("cad")}>Buka Gambar</button></Section>}
      <p className={`s2-note ${note?.bad ? "is-error" : ""}`} role="status">{note?.text ?? "Isian langsung masuk ke gambar dan terlihat oleh semua orang di proyek ini."}</p>
    </>
  );
  return (
    <Screen label="Data lapangan" side={side}>
      <Title sub="Data yang hanya bisa datang dari lokasi, PLN, datasheet atau ahli struktur. Yang kosong tidak ditebak." end={<Status tone={done === fields.length ? "ok" : "warn"}>{done} dari {fields.length} isian</Status>}>Data lapangan</Title>
      <div ref={page} className="s2-site">
        {groups.map((g) => { const wait = waiting(g.fields.map((f) => f.key)); return (
          <Section key={g.id} title={g.title} end={<span className="s2-note">Dari {g.from}</span>}>
            <div className="s2-form-3">{g.fields.map((f) => <div key={f.key} data-key={f.key}>{input(f)}{f.hint && <small className="s2-sub">{f.hint}</small>}</div>)}</div>
            {wait.length > 0 && <p className="s2-note">Ditunggu oleh {wait.join(", ")}.</p>}
          </Section>
        ); })}
      </div>
    </Screen>
  );
}
