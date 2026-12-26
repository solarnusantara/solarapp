// What stands between the drawings and "for construction": open comments, data nobody has given, failed checks.
import type { DrawingSet } from "../cad/set";
import type { Gap } from "../siteData";
import { isOpen, type Numbered } from "../redline";
import type { IssueStatus } from "./model";

export const GATED: ReadonlySet<IssueStatus> = new Set(["construction", "asbuilt"]);
export interface Blockers { comments: Numbered[]; gaps: Array<Gap & { sheets: string[] }>; failed: string[]; blocked: string[] }
export function blockersOf(set: DrawingSet, comments: Numbered[], checks: Array<{ label: string; status: string; detail: string }>): Blockers {
  const gaps = new Map<string, Gap & { sheets: string[] }>();
  for (const s of set.sheets) for (const g of s.missing) { const at = gaps.get(g.text) ?? gaps.set(g.text, { ...g, sheets: [] }).get(g.text)!; at.sheets.push(s.no); }
  return { comments: comments.filter(isOpen), gaps: [...gaps.values()], failed: checks.filter((c) => c.status === "fail").map((c) => `${c.label}: ${c.detail}`), blocked: set.blocked.map((b) => `${b.no} ${b.title}: ${b.why}`) };
}
export const blockerLines = (b: Blockers): string[] => [
  ...b.comments.map((c) => `Komentar ${c.n} masih terbuka: ${c.text}`), ...b.failed, ...b.blocked, ...b.gaps.map((g) => `Belum ada: ${g.text} (${g.sheets.join(", ")})`)];
/** Who may issue anyway, with a reason that stays on record: the owner and administrators. */
export const mayOverride = (role: string) => role === "owner" || role === "admin";
