// One rule for every "where does this number come from" field: it needs words. "-", "?", "n/a" or digits alone name
// no document and no person, so they count as not filled.
export const sourceText = (v: unknown): string => (typeof v === "string" && (v.match(/\p{L}/gu)?.length ?? 0) >= 3 ? v.trim() : "");

/** A saved form with every "...Source" field held to that rule. */
export const namedSources = <T extends object>(form: T): T =>
  Object.fromEntries(Object.entries(form).map(([k, v]) => [k, /source$/i.test(k) && typeof v === "string" ? sourceText(v) : v])) as T;
