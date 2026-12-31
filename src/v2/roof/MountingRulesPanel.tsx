// The maker's rules and the purlins, next to the rails they change. The same fields as in Data lapangan, not a second copy.
import { NumberField } from "../LayoutFrame";
import { MOUNT_GROUPS, roofKind } from "../mountingSite";
import { GROUPS, PURLIN } from "../siteData";
import SheetPicker from "../SheetPicker";
import SiteFields from "../SiteFields";
import type { SheetKind } from "../mountingCatalog";
import { surveyOf } from "../survey";
import { Fold } from "../ui";
import type { StudioData } from "../useStudioData";
import { letter } from "../drawings";

const group = (id: string) => MOUNT_GROUPS.find((g) => g.id === id)!;
const PURLIN_FIELDS = GROUPS.flatMap((g) => g.fields).filter((f) => ["purlinDir", "purlinPitchMm", "purlinFirstMm"].includes(f.key));

export default function MountingRulesPanel({ data }: { data: StudioData }) {
  const { layout, design, session } = data, ground = design.ground;
  const ctx = { ground, roofType: surveyOf(layout).roofType, site: design.site, kind: roofKind(surveyOf(layout).roofType) } as any;
  const shown = (id: string) => group(id).fields.filter((f) => !f.when || f.when(ctx));
  const site = design.site as unknown as Record<string, unknown>, filled = (keys: string[]) => keys.filter((k) => site[k] !== undefined).length;
  const roofs = ground ? [] : (layout?.segments ?? []).filter((s) => s.visible !== false && s.panels?.length);
  const own = ((layout?.settings as any)?.purlins ?? {}) as Record<string, { dir?: string; pitchMm?: number; firstMm?: number }>;
  const put = (id: string, patch: object) => void session?.patch((doc) => ({ ...doc, settings: { ...doc.settings, purlins: { ...doc.settings?.purlins, [id]: { ...doc.settings?.purlins?.[id], ...patch } } } }));
  const fold = (title: string, id: string, sheet?: SheetKind) => {
    const fields = shown(id), keys = fields.map((f) => f.key as string);
    return fields.length ? <Fold title={title} state={`${filled(keys)} dari ${keys.length} diisi`}>{sheet && <SheetPicker data={data} kind={sheet} />}<SiteFields data={data} fields={fields} /></Fold> : null;
  };
  return (
    <>
      {fold("Rel: ujung, kantilever, sambungan muai", "rail", "rail")}
      {fold("Clamp: zona dan torsi", "clamp", "clamp")}
      {fold("Tray: batang dan penyangga", "traysupport", "tray")}
      {fold("Dudukan atap dan kedap air", "attach")}
      {!ground && <Fold title="Gording per atap" state={site.purlinPitchMm || Object.values(own).some((o) => o.pitchMm) ? "diisi" : "belum ada"}>
        <SiteFields data={data} fields={PURLIN_FIELDS} />
        {roofs.length > 1 && roofs.map((s, k) => { const o = own[s.id] ?? {}; return (
          <fieldset key={s.id} className="rv-roof"><legend>Atap {letter(k)}, {s.name}</legend>
            <label className="s2-field">Arah gording<select className="s2-select" value={o.dir ?? ""} onChange={(e) => put(s.id, { dir: e.target.value || undefined })}><option value="">Sama dengan di atas</option>{Object.values(PURLIN).map((v) => <option key={v}>{v}</option>)}</select></label>
            <div className="s2-form-2">
              <NumberField label="Jarak antar gording" unit="mm" min={200} max={12000} value={o.pitchMm ?? NaN} onCommit={(v) => put(s.id, { pitchMm: v })} onClear={() => put(s.id, { pitchMm: undefined })} />
              <NumberField label="Gording pertama dari tepi" unit="mm" min={0} max={12000} value={o.firstMm ?? NaN} onCommit={(v) => put(s.id, { firstMm: v })} onClear={() => put(s.id, { firstMm: undefined })} />
            </div>
          </fieldset>); })}
        <p className="s2-note">Dari survey. {roofs.length > 1 ? "Isian per atap yang kosong mengikuti isian di atas." : ""}</p>
      </Fold>}
    </>
  );
}
