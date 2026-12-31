// Fills the maker's numbers from a document that was read, and shows which one; the numbers stay editable below.
import { ownSheet } from "../materials";
import { useMaterials } from "../useMaterials";
import { applySheet, mismatch, sheetOf, sheetsOf, sheetText, type Sheet, type SheetKind } from "./mountingCatalog";
import { GENERIC } from "./basis";
import type { StudioData } from "./useStudioData";

/** Kind of the company's own material behind each datasheet; the clamp zone comes from the module's manual instead. */
const OWN: Partial<Record<SheetKind, string>> = { rail: "mounting", tray: "cable_tray" };
const LABEL: Record<SheetKind, string> = { rail: "Datasheet rel", clamp: "Datasheet zona clamp", tray: "Datasheet tray" };

export default function SheetPicker({ data, kind }: { data: StudioData; kind: SheetKind }) {
  const { layout, design, session } = data, now = sheetOf(kind, layout), wrong = now && mismatch(now, design);
  const materials = useMaterials(OWN[kind] ?? "clamp");
  const own = OWN[kind] ? materials.map(ownSheet).filter((s): s is Sheet => s?.kind === kind) : [];
  const list = [...sheetsOf(layout?.settings as any).filter((s) => !own.some((o) => o.id === s.id)), ...own].filter((s) => s.kind === kind && (!s.on || (s.on === "ground") === design.ground));
  return (
    <>
      <label className="s2-field">{kind === "rail" && design.ground ? "Datasheet gording" : LABEL[kind]}
        <select className="s2-select" value={now?.id ?? ""} onChange={(e) => { const id = e.target.value; void session?.patch((doc) => ({ ...doc, settings: applySheet(doc.settings, kind, id, own) as any })); }}>
          <option value="">Isi sendiri</option>
          {list.map((s) => { const no = mismatch(s, design); return <option key={s.id} value={s.id} disabled={!!no && s.id !== now?.id}>{s.label}{no ? ` (${no})` : ""}</option>; })}
        </select>
      </label>
      {wrong && <p className="s2-note is-warn" role="alert">{GENERIC}: datasheet ini {wrong}.</p>}
      {now && <details className="s2-note"><summary>Isi datasheet</summary><p>{sheetText(now)}. {now.url && <a href={now.url} target="_blank" rel="noreferrer">Buka sumber</a>}</p><ul>{now.notes.map((n) => <li key={n}>{n}</li>)}</ul></details>}
    </>
  );
}
