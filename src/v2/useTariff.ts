// The project's class and power, shared by every screen that prices a kWh, with the Kalkulator daya field they come from.
import { useEffect, useState, useSyncExternalStore } from "react";
import * as api from "../api";
import type { PowerCalculatorData, Project } from "../api";
import { whileSaving } from "../collab/busy";
import { pvTariff, type PvTariff } from "../tariff";
import { billNow, designedBattery, type Bill } from "./battery";
import { calculatorOf } from "./calculator";
import { assumptionsFrom, priced } from "./economics";
import { readCalculator, readEconomics } from "./stored";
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

/** A battery project's money is the engine's bill, so the old pages show no saving of their own for it. */
export function useHasBattery(id: string | null | undefined): boolean {
  const [has, setHas] = useState<{ id: string; yes: boolean } | null>(null);
  useEffect(() => {
    let live = true;
    if (id) api.fetchProjectLayout(id).then((l) => live && setHas({ id, yes: !!designedBattery(l) }), () => {});
    return () => { live = false; };
  }, [id]);
  return has?.id === id && !!has?.yes;
}

/** The price per kWh of a project for the pages that have no layout at hand: the typed one, else the class's. */
export function useProjectPrice(id: string | null | undefined): number | null {
  const calc = useCalculator(id), battery = useHasBattery(id);
  const [stored, setStored] = useState<{ id: string; a: ReturnType<typeof assumptionsFrom> } | null>(null);
  useEffect(() => {
    let live = true;
    if (id) readEconomics(id).then((e) => live && setStored({ id, a: assumptionsFrom(e) }), () => {});
    return () => { live = false; };
  }, [id]);
  if (battery || !stored || stored.id !== id || calc === undefined || calc === "failed") return null;
  return priced(stored.a, tariffOf(null, calc, null).pln)?.tariffIdr ?? null;
}

export interface UseTariff {
  /** null while the class is still being read, or when it cannot be read. */ pln: PvTariff | null;
  failed: boolean;
  /** Writes the Kalkulator daya's own fields. */ save: (patch: Partial<Pick<PowerCalculatorData, "tariffGroup" | "installedKva">>) => Promise<boolean>;
}
export function tariffOf(layout: StudioData["layout"], calc: PowerCalculatorData | null, run: StudioData["engineResult"]): { bill: Bill; pln: PvTariff } {
  const bill = billNow(layout?.engine_inputs as Record<string, unknown> | undefined, calc, run ?? null);
  return { bill, pln: pvTariff(bill.tariff, bill.kva) };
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
