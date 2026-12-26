import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("./v2.css", import.meta.url), "utf8");
const rule = (name: string) => css.match(new RegExp(`\\n\\.${name}\\{([^}]*)\\}`))![1];

describe("the notice on the roof", () => {
  it("stands below the bar of variants and above what else floats there", () => {
    const toast = rule("s2-toast");
    expect(Number(/top:(\d+)px/.exec(toast)![1])).toBeGreaterThanOrEqual(56);
    expect(Number(/z-index:(\d+)/.exec(toast)![1])).toBeGreaterThan(Number(/z-index:(\d+)/.exec(rule("s2-picked"))![1]));
  });
});
