import { describe, expect, it } from "vitest";
import { pvTariff } from "../tariff";
import type { BatteryResult } from "./battery";
import { deckFacts, type DeckInput } from "./deck";
import { DEFAULT_ASSUMPTIONS, economics } from "./economics";
import { pvSaving } from "./pvSaving";

const ready = (savingIdr: number) => ({ state: "ready", bill: { tariff: "I-3", kva: 555 }, study: { base: { savingIdr } } }) as unknown as BatteryResult;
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
