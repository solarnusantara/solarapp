// Which interface to show. `?ui=v2` / `?ui=v1` in the URL wins and is remembered in this browser.
export type UiVersion = "v1" | "v2";

export const UI_STORAGE_KEY = "sonus_studio_ui";
export const DEFAULT_UI: UiVersion = "v2";

const isUi = (v: unknown): v is UiVersion => v === "v1" || v === "v2";

export function resolveUi(search: string, stored: string | null, fallback: UiVersion = DEFAULT_UI): UiVersion {
  const asked = new URLSearchParams(search).get("ui");
  if (isUi(asked)) return asked;
  return isUi(stored) ? stored : fallback;
}

export function readUi(): UiVersion {
  let stored: string | null = null;
  try { stored = localStorage.getItem(UI_STORAGE_KEY); } catch { /* storage blocked */ }
  const ui = resolveUi(window.location.search, stored);
  if (new URLSearchParams(window.location.search).has("ui")) {
    try { localStorage.setItem(UI_STORAGE_KEY, ui); } catch { /* storage blocked */ }
  }
  return ui;
}

export function switchUi(ui: UiVersion): void {
  try { localStorage.setItem(UI_STORAGE_KEY, ui); } catch { /* storage blocked */ }
  const url = new URL(window.location.href);
  url.searchParams.set("ui", ui);
  window.location.assign(url.toString());
}
