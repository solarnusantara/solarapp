// The project's class and power, shared by every screen that prices a kWh, with the Kalkulator daya field they come from.
import { useEffect, useState, useSyncExternalStore } from "react";
import * as api from "../api";
import type { PowerCalculatorData, Project } from "../api";
import { whileSaving } from "../collab/busy";
import { pvTariff, type PvTariff } from "../tariff";
import { billNow, type Bill } from "./battery";
import { calculatorOf } from "./calculator";
import { readCalculator } from "./stored";
import type { StudioData } from "./useStudioData";

type Calc = PowerCalculatorData | null | "failed";
const docs = new Map<string, Calc>(), listeners = new Set<() => void>();
const subscribe = (f: () => void) => { listeners.add(f); return () => void listeners.delete(f); };
const put = (id: string, c: Calc) => { docs.set(id, c); listeners.forEach((f) => f()); };
export const loadCalculator = (id: string) => readCalculator(id).then((c) => put(id, c), () => put(id, "failed"));

/** undefined while it is being read. Read again each time a screen opens, as Kalkulator daya may have changed it. */
export function useCalculator(id: string | null | undefined): Calc | undefined {
  const now = useSyncExternalStore(subscribe, () => (id ? docs.get(id) : undefined));
  useEffect(() => { if (id) void loadCalculator(id); }, [id]);
  return now;
}

export interface UseTariff {
  /** null while the class is still being read, or when it cannot be read. */ pln: PvTariff | null;
  failed: boolean;
  /** Writes the Kalkulator daya's own fields. */ save: (patch: Partial<Pick<PowerCalculatorData, "tariffGroup" | "installedKva">>) => Promise<boolean>;
}
export function tariffOf(layout: StudioData["layout"], calc: PowerCalculatorData | null, run: StudioData["engineResult"]): { bill: Bill; pln: PvTariff } {
  const bill = billNow(layout?.engine_inputs as Record<string, unknown> | undefined, calc, run ?? null);
  const monthlyKwh = (calc?.months ?? []).map((m) => Number(m.kwhTotal) || Number(m.kwhLwbp) || 0).filter((k) => k > 0);
  return { bill, pln: { ...pvTariff(bill.tariff, bill.kva), customer: { kva: bill.kva, monthlyKwh } } };
}
export function useTariff(project: Project | null | undefined, layout: StudioData["layout"], run: StudioData["engineResult"]): UseTariff {
  const id = project?.id, calc = useCalculator(id);
  return {
    pln: calc === undefined || calc === "failed" ? null : tariffOf(layout, calc, run).pln,
    failed: calc === "failed",
    save: async (patch) => {
      const now = id ? docs.get(id) : undefined;
      // Writing over a calculator that could not be read would empty it.
      if (!id || !project || now === undefined || now === "failed") return false;
      const next = { ...calculatorOf(now, project), ...patch };
      put(id, next);
      return whileSaving(async () => !!(await api.saveProjectCalculator(id, next)));
    },
  };
}
