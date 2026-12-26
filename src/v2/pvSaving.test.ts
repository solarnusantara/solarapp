import { describe, expect, it } from "vitest";
import { pvTariff } from "../tariff";
import { npvText, paybackText, type BatteryResult, type StudyRow } from "./battery";
import { deckFacts, type DeckInput } from "./deck";
import { DEFAULT_ASSUMPTIONS, economics } from "./economics";
import { pvSaving } from "./pvSaving";

const ready = (savingIdr: number) => ({ state: "ready", bill: { tariff: "I-3", kva: 555 }, study: { base: { savingIdr } }, design: {}, row: {} }) as unknown as BatteryResult;
const BATTERIES: Array<[string, BatteryResult]> = [
  ["none", { state: "none" }], ["computing", { state: "pending", step: "1 unit" }], ["failed", { state: "failed", message: "x" }],
  ["stale", { state: "blocked", on: "calc", title: "Hasil Hitung dari layout lama" }], ["incomplete", { state: "incomplete", why: ["Isi kapasitas"] }],
  ["ready", ready(367_800_000)], ["ready zero", ready(0)], ["ready negative", ready(-5_000_000)],
];
const input = (saving: ReturnType<typeof pvSaving>, kwh: number) => ({ project: { id: "p", name: "Proyek" }, design: { planes: [], modules: 0, dcKwp: 0, moduleWatts: 0, ground: false }, energy: { p50Kwh: kwh, monthlyKwh: [], weather: "" }, report: { pr: { mode: "auto" }, co2: null }, deck: { title: "", place: "", tariff: "", grid: "", mounting: "" }, saving, usedShare: null, tariffGroup: "", supply: "" }) as unknown as DeckInput;

describe("PV saving", () => {
  const states = BATTERIES.flatMap(([name, battery]) => [null, 1250].flatMap((typed) => ["I-3", ""].flatMap((group) => [1, 0.6].map((share) => ({ name, battery, typed, pln: pvTariff(group, 555), share })))));

  it("gives every screen the same number and basis, in every state", () => {
    for (const s of states) {
      const kwh = 355_000, saving = pvSaving({ annualKwh: kwh, share: s.share, typed: s.typed, pln: s.pln, battery: s.battery });
      // Ekonomi, Laporan and Bandingkan count the years with this price; Proposal prints the amount.
      const facts = deckFacts(input(saving, kwh)), text = facts.analysis.join(" ");
      if (saving.state !== "ok") {
        expect(facts.savingsIdr).toBeNull();
        expect(text).not.toContain("equivalent to");
        continue;
      }
      const year = economics(kwh, { ...DEFAULT_ASSUMPTIONS, tariffIdr: saving.rate }, s.share).years[0].savings;
      expect(year).toBeCloseTo(saving.idr, 4);
      expect(facts.savingsIdr).toBe(saving.idr);
      expect(text).toContain(saving.basisEn);
    }
  });

  it("uses the engine bill whenever a battery is designed, and never the flat tariff in its place", () => {
    for (const s of states) {
      const saving = pvSaving({ annualKwh: 355_000, share: s.share, typed: s.typed, pln: s.pln, battery: s.battery });
      if (s.battery.state === "none") expect(saving.state).toBe(s.typed === null && s.pln.rate === null ? "missing" : "ok");
      else if (s.battery.state === "ready") expect(saving).toMatchObject({ state: "ok", engine: true, idr: s.battery.study.base.savingIdr });
      else expect(saving.state).toBe(s.battery.state === "pending" ? "pending" : "missing");
    }
  });

  it("is missing, not zero, without energy", () => expect(pvSaving({ annualKwh: 0, typed: 1000, pln: null, battery: { state: "none" } }).state).toBe("missing"));
});

describe("the customer's own bill holds the saving", () => {
  const i3 = (kva: number, monthlyKwh: number[]) => ({ rate: 1035.78, group: "I-3", basis: "b", customer: { kva, monthlyKwh } });
  const run = (pln: ReturnType<typeof i3>, annualKwh: number) => pvSaving({ annualKwh, typed: null, pln, battery: { state: "none" } });
  it("saves nothing under the minimum bill of a large contract", () => {
    const r = run(i3(4000, Array(12).fill(100_000)), 600_000);
    expect(r).toMatchObject({ state: "ok", idr: 0 });
    expect(r.state === "ok" && r.basis).toMatch(/dibatasi tagihan pelanggan/);
  });
  it("never saves more than is bought, and says what it could not apply", () => {
    const over = run(i3(0, Array(12).fill(10_000)), 600_000);
    expect(over.state === "ok" && over.idr).toBeCloseTo(120_000 * 1035.78, 0);
    expect(over.state === "ok" && over.basis).toMatch(/daya sambung belum diisi/);
    const blind = run(i3(555, []), 600_000);
    expect(blind.state === "ok" && blind.basis).toMatch(/pemakaian bulanan belum diisi/);
  });
});

describe("what a figure rests on is said with it", () => {
  it("states the self-use assumption in the proposal when there is no load data", () => {
    const saving = pvSaving({ annualKwh: 1000, typed: 1000, pln: null, battery: { state: "none" } });
    expect(deckFacts(input(saving, 1000)).analysis.join(" ")).toContain("assuming all production is used on site");
  });
  it("names a typed demand charge inside payback and NPV", () => {
    const r = { money: { paybackYears: 5, npv: 1, years: [] }, gap: null, saving: { energy: 1, demand: 2, total: 3 } };
    expect(paybackText(r, { eolYear: null } as StudyRow, false)).toContain("termasuk biaya beban yang Anda isi");
    expect(npvText(r)).toContain("termasuk biaya beban yang Anda isi");
  });
});
