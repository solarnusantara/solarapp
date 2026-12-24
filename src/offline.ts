/** Keeps the studio usable on a roof without a signal. The worker itself is public/sw.js. */
export function startOffline(): void {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator) || !/^\/design(\/|$)/.test(location.pathname)) return;
  const start = async () => {
    try {
      await navigator.serviceWorker.register("/design/sw.js", { scope: "/design" });
      const ready = await navigator.serviceWorker.ready;
      // After the screen has settled, so it does not compete with the drawing for a slow connection.
      window.setTimeout(() => ready.active?.postMessage({ keep: performance.getEntriesByType("resource").map((r) => r.name) }), 4000);
    } catch { /* private window, or a server without the worker: the studio then needs a connection, as before */ }
  };
  // The forms that sign out leave the page at once; the worker outlives it.
  document.addEventListener("submit", (e) => { if ((e.target as HTMLFormElement).action.endsWith("/logout")) navigator.serviceWorker.controller?.postMessage({ forget: true }); }, true);
  if (document.readyState === "complete") void start(); else window.addEventListener("load", () => void start(), { once: true });
}
