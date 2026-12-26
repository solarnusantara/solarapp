// Which label or warning sign goes where, and the order for switching off.
import type { SavedLayout } from "../../engine/layoutStore";
import type { StudioDesign } from "../design";
import { signTextOf } from "../docsData";
import type { Plan } from "../drawings";
import type { InverterRow } from "../electrical";
import type { NamedPin } from "../pins";
import { toCsv, type CableList, type TrayLeg } from "./cables";

type Pt = { x: number; y: number };
export interface SignInput { design: StudioDesign; layout: SavedLayout | null; plan: Plan; rows: InverterRow[]; list: CableList; legs: TrayLeg[] }
/** `text` is empty where nothing has been written and there is no proposal to make. */
export interface Sign { id: string; text: string; where: string; at: Array<Pt | null>; count: number }
/** Typed instead of a wording when a system has no such function, which takes the label off the list. */
const NONE = /^tidak ada\.?$/i;
/** Proposed wording; only a label that names its source takes it from a standard. Whoever signs the drawing confirms it. */
export const SIGN_NOTE = "Susunan kata adalah usulan yang boleh diubah; hanya yang menyebut sumber diambil dari standar. Pastikan dengan PUIL, pemilik jaringan dan pemilik gedung sebelum dicetak.";
export function signList({ design: d, layout, plan, rows, list, legs }: SignInput): Sign[] {
  const s = d.solution, micro = d.micro;
  if (!s && !micro) return [];
  const pin = (k: NamedPin["kind"]) => plan.pins.filter((q) => q.kind === k), inverters = plan.inverters.map((i) => ({ x: i.x, y: i.y })), panels = plan.panels.map((q) => ({ x: q.x, y: q.y }));
  const at = (l: Array<Pt>, n: number): Array<Pt | null> => (l.length ? l : Array(n).fill(null));
  const sign = (id: string, text: string, where: string, places: Array<Pt | null>, count = places.length): Sign => ({ id, text: signTextOf(layout, id) ?? text, where, at: places, count });
  const ends = [sign("main", "PERHATIAN: ADA SUMBER PLTS. Matikan pemutus PLTS sebelum bekerja di panel ini.", "Di LVMDP", at(pin("lvmdp"), 1)),
    sign("meter", "INSTALASI INI DILENGKAPI PLTS.", "Di meter PLN", at(pin("meter"), 1)),
    sign("access", "ADA PLTS DI ATAP. Lihat denah dan urutan pemutusan.", "Di akses naik ke atap", at(pin("access"), 1)),
    sign("cable", "Nomor kabel sesuai jadwal", "Di kedua ujung tiap kabel", [], 2 * list.cables.length)];
  // The switch label as the US code words it; Indonesian rules give none that we could name.
  const rsd = sign("rsd", "RAPID SHUTDOWN SWITCH FOR SOLAR PV SYSTEM", "Di saklar rapid shutdown, bila ada. Sumber: NEC (NFPA 70) 690.56(C), aturan AS", [], 1);
  if (NONE.test(rsd.text.trim())) rsd.count = 0;
  if (micro) return [
    rsd,
    sign("micro", "MIKROINVERTER DI BAWAH MODUL. Kabel AC di atap bertegangan sampai pemutus di ACDB dibuka.", "Di ujung tiap cabang AC di atap", micro.branches.map((b) => b.units[0].at)),
    sign("acdb", "PANEL AC PLTS. Bertegangan dari dua sumber.", "Di pintu ACDB", at(micro.panel ? [micro.panel] : [], 1)),
    ...ends].filter((x) => x.count > 0);
  return [
    sign("dc", "BAHAYA TEGANGAN DC. Tetap bertegangan walaupun inverter dimatikan.", "Di tiap inverter, sisi masukan DC", at(inverters, rows.length), rows.length),
    sign("dctray", "KABEL DC SURYA. Jangan diputus saat berbeban.", "Di tiap ruas tray yang berisi kabel DC", legs.filter((t) => t.dc > 0).map((t) => ({ x: (t.a.x + t.b.x) / 2, y: (t.a.y + t.b.y) / 2 }))),
    sign("isolator", "PEMISAH DC PV. Posisi ON dan OFF.", "Di tiap pemisah DC", [...at(inverters, rows.length), ...pin("isolator")], rows.length + pin("isolator").length),
    sign("acdb", "PANEL AC PLTS. Bertegangan dari dua sumber.", "Di pintu ACDB", at(panels, s!.acPanels.length)),
    ...(s!.optimiser ? [sign("optimiser", "OPTIMISER DI BAWAH MODUL. Tegangan string diatur optimiser. Modul tetap bertegangan selama terkena cahaya.", "Optimiser: di tiap inverter", at(inverters, rows.length), rows.length), rsd] : []),
    ...ends,
    sign("strings", "Nomor string", "Di kedua konektor ujung tiap string", [], 2 * list.strings.length),
  ].filter((x) => x.count > 0);
}
export const signWording = (x: Sign) => x.text || "Belum diisi";
export const signCsv = (signs: Sign[]): string => toCsv([["No", "Tulisan", "Letak", "Jumlah"], ...signs.map((x, i) => [String(i + 1), signWording(x), x.where, String(x.count)])]);
/** Order for making the installation safe, in the tags of the single line diagram. */
export const shutdownSteps = (rows: InverterRow[], panels: number): string[] => [
  `Buka incomer ${panels > 1 ? "tiap ACDB" : "QA0 di ACDB"}.`, `Buka MCCB ${rows.length > 1 ? `QA1 sampai QA${rows.length}` : "QA1"}.`, `Putar pemisah DC ${rows.length > 1 ? `QD1 sampai QD${rows.length}` : "QD1"} ke OFF.`,
  "Tunggu kapasitor inverter kosong sesuai manual pabrik, lalu uji bebas tegangan.", "Kabel dan modul di atap masih bertegangan selama terkena cahaya.",
];
/** The same, where there is no DC string: the branches are switched off at the AC panel. */
export const microShutdown = (branches: number): string[] => [
  "Buka incomer QA0 di ACDB.", `Buka MCB ${branches > 1 ? `QB1 sampai QB${branches}` : "QB1"}.`, "Mikroinverter berhenti sendiri saat jaringan hilang. Tunggu sesuai manual pabrik, lalu uji bebas tegangan.",
  "Kabel modul ke mikroinverter di bawah modul tetap bertegangan selama terkena cahaya.",
];
