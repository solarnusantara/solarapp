import { useState } from "react";

const KEY = "sonus-acuan-tembus";
/** Whether modules let the underlay show through while its panel is open. Kept on this computer. */
export function useSeeThrough() {
  const [on, set] = useState(() => localStorage.getItem(KEY) !== "0");
  return [on, (next: boolean) => { localStorage.setItem(KEY, next ? "1" : "0"); set(next); }] as const;
}
