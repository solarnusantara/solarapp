// Ctrl+K and the warning links land by the text on a control. A renamed heading or button breaks that without any
// error, so every target must still be written somewhere in the source of the screen it opens.
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { everyPlace, type Place } from "./places";

const here = resolve(process.cwd(), "src/v2");
const read = (f: string) => readFileSync(f, "utf8");
const screens = read(resolve(here, "screens.tsx"));
const fileOf = (from: string, path: string) => [".tsx", ".ts", "/index.tsx", "/index.ts"].map((x) => resolve(dirname(from), path + x)).find(existsSync);

/** Module to component, read from the table of screens itself. */
function componentFile(module: string): string {
  const imports = new Map<string, string>();
  for (const [, names, path] of screens.matchAll(/^import (.+?) from "(\.[^"]+)";/gm)) for (const name of names.replace(/[{}]/g, "").split(",")) imports.set(name.trim(), path);
  const at = screens.indexOf(`case "${module}":`), name = at < 0 ? "" : /return (?:p\.isAdmin \? )?<(\w+)/.exec(screens.slice(at))?.[1] ?? "";
  const file = imports.has(name) ? fileOf(resolve(here, "screens.tsx"), imports.get(name)!) : undefined;
  if (!file) throw new Error(`no screen found for ${module}`);
  return file;
}

/** The screen and the parts it is built from. Lists of names are left out: they would make any text count. */
const sources = new Map<string, string>();
function sourceOf(module: string, depth = 3): string {
  const known = sources.get(module);
  if (known !== undefined) return known;
  const seen = new Set<string>();
  const walk = (file: string, left: number) => {
    if (seen.has(file) || /[\\/](places|steps|warnings)\.ts$/.test(file)) return;
    seen.add(file);
    if (left) for (const [, path] of read(file).matchAll(/from "(\.[^"]+)"/g)) { const next = fileOf(file, path); if (next) walk(next, left - 1); }
  };
  walk(componentFile(module), depth);
  const text = [...seen].map(read).join("\n");
  sources.set(module, text);
  return text;
}
/** The text opens a JSX text or a string, which is what "starts with" means on the screen. */
const written = (source: string, text: string) => new RegExp(`(?:[>"'\`}]|^)[ \\t]*${text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "im").test(source);
const missing = (p: Pick<Place, "to" | "at" | "press">) => [...(p.press ?? []), ...(p.at ? [p.at] : [])].filter((t) => !written(sourceOf(p.to), t));

/** The same kind of target inside the warnings. */
const linked = [...read(resolve(here, "warnings.ts")).matchAll(/to: "(\w+)", at: "([^"]+)"/g)].map(([, to, at]) => ({ to: to as Place["to"], at }));

describe("every Ctrl+K target is still on its screen", () => {
  it("finds the text of each place", () => {
    expect(everyPlace.flatMap((p) => missing(p).map((t) => `${p.label}: "${t}" di layar ${p.to}`))).toEqual([]);
  });
  it("finds the text of each warning link", () => {
    expect(linked.length).toBeGreaterThan(3);
    expect(linked.flatMap((p) => missing(p).map((t) => `"${t}" di layar ${p.to}`))).toEqual([]);
  });
  it("would notice a renamed control", () => {
    expect(missing({ to: "string", at: "Pilihan inverter yang tidak ada" })).toHaveLength(1);
  });
});
