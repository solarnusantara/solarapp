// Lands on a control: opens its panel, brings it into view and marks it.
import type { Place } from "./places";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const said = (e: Element) => (e.textContent ?? "").trim().toLowerCase();
/** Finds something that starts with this text, waiting for the screen to be drawn. */
async function seek(css: string, text: string): Promise<HTMLElement | null> {
  const t = text.toLowerCase();
  for (let i = 0; i < 40; i++) {
    const all = [...document.querySelectorAll<HTMLElement>(css)].filter((e) => said(e).startsWith(t));
    const hit = all.find((e) => said(e) === t) ?? all[0];
    if (hit) return hit;
    await wait(100);
  }
  return null;
}
/** Opens the panel, brings the control into view and marks it for a moment. False when it is not on the screen now. */
export async function reveal(p: Pick<Place, "at" | "press">): Promise<boolean> {
  window.dispatchEvent(new Event("s2-fields"));
  document.querySelectorAll(".s2-found").forEach((e) => e.classList.remove("s2-found"));
  for (const b of p.press ?? []) {
    const e = await seek(".s2-rail button, .s2-left button, .s2-toggle button, .gb-tabs button, .s2-section header button", b);
    if (!e) return false;
    e.click(); await wait(150);
  }
  if (!p.at) return true;
  const e = await seek("main h2, main h3, main summary, main button, main label, aside h2, aside summary, aside button, aside label, .s2-body h2, .s2-body summary, .s2-body button, .s2-body label", p.at);
  if (!e) return false;
  for (let d = e.closest("details"); d; d = d.parentElement?.closest("details") ?? null) d.open = true;
  const box = e.closest<HTMLElement>(".s2-section") ?? e;
  box.scrollIntoView({ block: "center" });
  box.classList.add("s2-found"); setTimeout(() => box.classList.remove("s2-found"), 1800);
  (e.matches("button, summary") ? e : box.querySelector<HTMLElement>("input, select, button, summary"))?.focus({ preventScroll: true });
  return true;
}
