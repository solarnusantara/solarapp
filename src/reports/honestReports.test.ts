import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it } from "vitest";
import EngineeringCalc from "./EngineeringCalc";
import ProductionReport from "./ProductionReport";
import type { ReportData } from "./useReportData";

beforeEach(() => { (globalThis as any).localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {}, length: 0, key: () => null }; });

const none = { status: "empty", data: null } as any;
const data = { result: null, engine: none, layout: none, meta: none, hourly: none, sun: none, shade: none, iso: none } as unknown as ReportData;

describe("reports without a calculation", () => {
  for (const [name, View] of [["production", ProductionReport], ["engineering", EngineeringCalc]] as const) {
    it(`${name}: invents no equipment, place, owner or energy`, () => {
      const text = renderToStaticMarkup(createElement(View, { data, projectId: "p", project: { id: "p", name: "Proyek Lain" } as any })).replace(/<[^>]+>/g, " ");
      expect(text).toContain("Proyek Lain");
      expect(text).toContain("belum dihitung");
      expect(text).not.toContain("—");
      expect(text).not.toMatch(/Huawei|SUN2000|LR8-66|Mas Silueta|Spandek|NASA|6[.,]96|110[.,]33|744|1[.,]?200 |4[.,]?820/);
    });
  }
});
