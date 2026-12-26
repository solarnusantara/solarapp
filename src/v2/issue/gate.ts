// What stands between the drawings and "for construction": open comments, data nobody has given, failed checks.
import type { DrawingSet } from "../cad/set";
import type { Gap } from "../siteData";
import { isOpen, type Numbered } from "../redline";
import type { IssueStatus } from "./model";

export const GATED: ReadonlySet<IssueStatus> = new Set(["construction", "asbuilt"]);
export type SheetGap = Gap & { sheets: string[] };
export interface Blockers { comments: Numbered[]; gaps: SheetGap[]; failed: string[]; blocked: string[]; /** Lacking only for the application to PLN. */ later: SheetGap[] }
/** The sheet with the list of documents for the application to PLN. */
const APPLICATION = "basis";
export function blockersOf(set: DrawingSet, comments: Numbered[], checks: Array<{ label: string; status: string; detail: string }>,
  /** The project says the grid studies are part of the work to be built. */ study = false): Blockers {
  const gaps = new Map<string, SheetGap>(), printed = new Set<string>();
  for (const s of set.sheets) for (const g of s.missing) {
    const at = gaps.get(g.text) ?? gaps.set(g.text, { ...g, sheets: [] }).get(g.text)!;
    at.sheets.push(s.no);
    if (s.id !== APPLICATION) printed.add(g.text);
  }
  const all = [...gaps.values()], holds = (g: SheetGap) => study || printed.has(g.text);
  return { comments: comments.filter(isOpen), gaps: all.filter(holds), later: all.filter((g) => !holds(g)), failed: checks.filter((c) => c.status === "fail").map((c) => `${c.label}: ${c.detail}`), blocked: set.blocked.map((b) => `${b.no} ${b.title}: ${b.why}`) };
}
export const blockerLines = (b: Blockers): string[] => [
  ...b.comments.map((c) => `Komentar ${c.n} masih terbuka: ${c.text}`), ...b.failed, ...b.blocked, ...b.gaps.map((g) => `Belum ada: ${g.text} (${g.sheets.join(", ")})`)];
/** What the project has said about its grid studies. */
export const studyOf = (layout: unknown): boolean => (layout as any)?.settings?.studyInScope === true;
/** Who may issue anyway, with a reason that stays on record: the owner and administrators. */
export const mayOverride = (role: string) => role === "owner" || role === "admin";
