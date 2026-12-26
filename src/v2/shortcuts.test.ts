import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { findKeys, SHORTCUTS } from "./shortcuts";

const listed = new Set(SHORTCUTS.flatMap((s) => s.rows.flatMap((r) => r.keys.toLowerCase().split(/[ ,]+/))));
/** First group of names of every typed command in a source file. */
const names = (src: string): string[][] => [
  ...[...src.matchAll(/names: \[((?:"[^"]+"(?:, )?)+)\]/g)].map((m) => m[1]),
  ...[...src.matchAll(/\bcmd\("\w+", ((?:"[^"]+"(?:, )?)+)\)/g)].map((m) => m[1]),
  ...[...src.matchAll(/\bdim\("[^"]+", "\w+", ((?:"[^"]+"(?:, )?)+)\)/g)].map((m) => m[1]),
  ...[...src.matchAll(/\btool\("[^"]+", "\w+", ((?:"[^"]+"(?:, )?)+)\)/g)].map((m) => m[1]),
].map((s) => [...s.matchAll(/"([^"]+)"/g)].map((m) => m[1]));

describe("shortcut list", () => {
  it("names every typed command of the layout screen", () => {
    const all = [...names(readFileSync("src/PVLayout.tsx", "utf8")), ...names(readFileSync("src/v2/draw/useDraw.ts", "utf8"))];
    expect(all.length).toBeGreaterThan(50);
    expect(all.filter((n) => !n.some((x) => listed.has(x)))).toEqual([]);
  });
  it("finds by command and by word", () => {
    expect(findKeys("tr").flatMap((s) => s.rows.map((r) => r.keys))).toContain("TR");
    expect(findKeys("offset").flatMap((s) => s.rows.map((r) => r.keys))).toContain("O");
    expect(findKeys("xyzzy")).toEqual([]);
  });
});
