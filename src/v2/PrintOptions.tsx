// How the set goes out: paper, colour, and which sheets.
import { PAPERS, PAPER_NOTE, paperOf, type PaperName } from "./cad/paper";
import { GROUPS } from "./cad/manage";
import type { DrawingSet } from "./cad/set";
import type { SetEdits } from "./setEdits";
import type { StudioData } from "./useStudioData";
import { DwgVersion } from "./DwgVersion";
import { Fold } from "./ui";

export function PrintOptions({ data, set, edits, colour, setColour, chosen, setChosen }: { data: StudioData; set: DrawingSet; edits: SetEdits; colour: boolean; setColour: (on: boolean) => void; /** Sheet ids; null means all of them. */ chosen: ReadonlySet<string> | null; setChosen: (v: Set<string> | null) => void }) {
  const paper = paperOf((data.layout as any)?.paper), ids = set.sheets.map((s) => s.id), on = (id: string) => !chosen || chosen.has(id), n = ids.filter(on).length;
  const pick = (list: string[], include: boolean) => {
    const next = new Set(ids.filter(on));
    for (const id of list) if (include) next.add(id); else next.delete(id);
    setChosen(next.size === ids.length ? null : next);
  };
  const rows = set.index.filter((r) => !r.off);
  return (
    <Fold title="Pilihan cetak" warn={!!chosen} state={`${paper}, ${colour ? "berwarna" : "hitam"}, ${chosen ? `${n} dari ${ids.length} lembar` : "semua lembar"}`}>
      <div className="gb-pick">
      <label className="s2-field">Ukuran kertas<select className="s2-select" value={paper} disabled={!edits.canWrite} onChange={(e) => edits.change([["paper", "", e.target.value as PaperName]])}>
        {(Object.keys(PAPERS) as PaperName[]).reverse().map((k) => <option key={k} value={k}>{`${PAPER_NOTE[k]}, ${PAPERS[k].w} × ${PAPERS[k].h} mm`}</option>)}</select></label>
      <label className="s2-check"><input type="checkbox" checked={colour} onChange={(e) => setColour(e.target.checked)} />Garis berwarna, bukan hitam</label>
      <div>
        <p className="s2-note">{chosen ? `Lembar yang diunduh: ${n} dari ${ids.length}` : `Lembar yang diunduh: semua, ${ids.length}`}</p>
        <div className="rl-acts"><button type="button" className="s2-link" onClick={() => setChosen(null)}>Semua</button><button type="button" className="s2-link" onClick={() => setChosen(new Set())}>Kosongkan</button></div>
        <div className="gb-pick-list">
          {GROUPS.map(([g, label]) => {
            const mine = rows.filter((r) => r.group === g);
            return mine.length > 0 && <fieldset key={g}>
              <label className="s2-check"><input type="checkbox" checked={mine.every((r) => on(r.id))} onChange={(e) => pick(mine.map((r) => r.id), e.target.checked)} /><b>{label}</b></label>
              {mine.map((r) => <label key={r.id} className="s2-check"><input type="checkbox" checked={on(r.id)} onChange={(e) => pick([r.id], e.target.checked)} />{r.no} {r.title}</label>)}
            </fieldset>;
          })}
        </div>
      </div>
      <DwgVersion />
      </div>
    </Fold>
  );
}
