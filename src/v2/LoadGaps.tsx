// What Beban struktur still needs, each thing once, and a button that lands on its field.
import { splitGaps } from "./loadVerdict";
import { num } from "./format";
import { reveal } from "./reveal";
import { setPitch, type purlinPitch } from "./roof/facts";
import type { Gap } from "./roof/strength";
import RoofTypeAsk from "./RoofTypeAsk";
import type { ModuleId } from "./steps";
import type { StudioData } from "./useStudioData";

/** Fields that are also on this screen: filled here, without leaving. */
const HERE: Record<string, string> = { rail: "Berat rel", spacing: "Jarak dudukan" };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The field with this label, or else one that starts with it: reveal() alone lands on the first field of its section. */
async function land(label: string) {
  const name = (l: HTMLElement) => l.firstChild?.textContent?.trim() ?? "";
  for (let i = 0; i < 40; i++) {
    const all = [...document.querySelectorAll<HTMLElement>("main label, aside label, .s2-body label")];
    const hit = all.find((l) => name(l) === label) ?? all.find((l) => name(l).startsWith(label));
    if (hit) {
      for (let d = hit.closest("details"); d; d = d.parentElement?.closest("details") ?? null) d.open = true;
      hit.scrollIntoView({ block: "center" });
      hit.classList.add("s2-found"); setTimeout(() => hit.classList.remove("s2-found"), 1800);
      hit.querySelector<HTMLElement>("input, select")?.focus({ preventScroll: true });
      return;
    }
    await wait(50);
  }
}

export default function LoadGaps({ gaps, data, go, openForm, pitch }: { gaps: Gap[]; data: StudioData; go: (m: ModuleId) => void; openForm: () => void; pitch: ReturnType<typeof purlinPitch> }) {
  const fill = (g: Gap) => {
    const here = HERE[g.key] ?? (g.to === "structure" ? g.at : undefined);
    if (here) { if (g.press) openForm(); void land(here); return; }
    go(g.to);
    // The next screen is drawn first, or a label of this one that starts the same would be taken.
    if (g.at) void wait(60).then(() => reveal(g)).then((found) => (found ? land(g.at!) : undefined));
  };
  if (!gaps.length) return null;
  return (
    <div className="ld-gaps">
      {splitGaps(gaps).map((group) => (
        <section className="s2-section" key={group.title}>
          <header><h2>{group.title}</h2><span className="s2-unit">{num(group.items.length)} kurang</span></header>
          <ul>
            {group.items.map((g) => {
              const clash = g.key === "purlinPitch" ? pitch.conflict : null;
              return (
                <li key={g.key}>
                  <span>{g.text}</span>
                  {clash ? clash.map((mm, i) => <button key={mm} type="button" className="s2-link" onClick={() => void data.session?.patch((doc: any) => setPitch(doc, mm))}>Pakai {num(mm / 1000, 2)} m ({i ? "isian lama" : "Data lapangan"})</button>)
                    : <button type="button" className="s2-link" aria-label={`Isi: ${g.text}`} onClick={() => fill(g)}>Isi</button>}
                  {g.key === "slope" && <RoofTypeAsk projectId={data.project?.id ?? null} />}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
