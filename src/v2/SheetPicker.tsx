// Fills the maker's numbers from a document that was read, and shows which one; the numbers stay editable below.
import { applySheet, mismatch, sheetOf, sheetText, SHEETS, type SheetKind } from "./mountingCatalog";
import { GENERIC } from "./basis";
import type { StudioData } from "./useStudioData";

const LABEL: Record<SheetKind, string> = { rail: "Datasheet rel", clamp: "Datasheet zona clamp", tray: "Datasheet tray" };

export default function SheetPicker({ data, kind }: { data: StudioData; kind: SheetKind }) {
  const { layout, design, session } = data, now = sheetOf(kind, layout), wrong = now && mismatch(now, design);
  const list = SHEETS.filter((s) => s.kind === kind && (!s.on || (s.on === "ground") === design.ground));
  return (
    <>
      <label className="s2-field">{kind === "rail" && design.ground ? "Datasheet gording" : LABEL[kind]}
        <select className="s2-select" value={now?.id ?? ""} onChange={(e) => { const id = e.target.value; void session?.patch((doc) => ({ ...doc, settings: applySheet(doc.settings, kind, id) as any })); }}>
          <option value="">Isi sendiri</option>
          {list.map((s) => { const no = mismatch(s, design); return <option key={s.id} value={s.id} disabled={!!no && s.id !== now?.id}>{s.label}{no ? ` (${no})` : ""}</option>; })}
        </select>
      </label>
      {wrong && <p className="s2-note is-warn" role="alert">{GENERIC}: datasheet ini {wrong}.</p>}
      {now && <details className="s2-note"><summary>Isi datasheet</summary><p>{sheetText(now)}. <a href={now.url} target="_blank" rel="noreferrer">Buka sumber</a></p><ul>{now.notes.map((n) => <li key={n}>{n}</li>)}</ul></details>}
    </>
  );
}
