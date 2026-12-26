import { useState } from "react";

const KEY = "sonus-acuan-tembus";
/** The panels (by step: 1 underlays, 7 drawing) and tools in which a base plan is traced. */
export const isTracing = (step: number, tool: string) => step === 1 || step === 7 || ["polygon", "rectangle", "keepout", "walkway"].includes(tool);
/** Whether modules let the underlay show through while tracing. Kept on this computer. */
export function useSeeThrough() {
  const [on, set] = useState(() => localStorage.getItem(KEY) !== "0");
  return [on, (next: boolean) => { localStorage.setItem(KEY, next ? "1" : "0"); set(next); }] as const;
}
