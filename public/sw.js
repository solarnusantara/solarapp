// Lets the studio open without a signal: the page, its program files, and who is signed in with their projects.
// Drawings are kept by the page itself (src/collab/copies.ts). Registered from /design/sw.js, see main.tsx.
const FILES = "studio-files-1", ANSWERS = "studio-answers-1", DOCS = "studio-docs-1", PAGE = "/design/__page";
const KEEP = new Set(["/api/design/studio-me", "/api/design/projects", "/api/design/catalog"]);
/** On a weak signal the kept page is shown rather than a white screen. */
const PAGE_WAIT_MS = 6000;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

/** Signed out, or another person: nothing of the previous one may stay readable. */
const forget = () => Promise.all([ANSWERS, DOCS].map((n) => caches.delete(n)).concat(caches.open(FILES).then((c) => c.delete(PAGE))));
const isFile = (u) => u.pathname.startsWith("/static/") && !u.pathname.startsWith("/static/uploads/") && /\.(m?js|css|woff2?|svg|png|webmanifest)$/.test(u.pathname);

async function keepFile(request, response) {
  const cache = await caches.open(FILES), url = new URL(request.url);
  await cache.put(request, response);
  // One version of each file is enough.
  for (const old of await cache.keys(request, { ignoreSearch: true })) if (new URL(old.url).search !== url.search) await cache.delete(old);
}
async function page(event) {
  const cache = await caches.open(FILES), kept = await cache.match(PAGE);
  const fresh = fetch(event.request).then(async (r) => {
    if (r.type === "opaqueredirect" || r.redirected) await forget();
    // A page opened for one project in the query carries that project, so it does not fit the others.
    else if (r.ok && !new URL(event.request.url).searchParams.has("project_id")) await cache.put(PAGE, r.clone());
    return r;
  });
  if (!kept) return fresh;
  event.waitUntil(fresh.catch(() => undefined));
  const late = new Promise((done) => setTimeout(() => done(null), PAGE_WAIT_MS));
  const r = await Promise.race([fresh, late]).catch(() => null);
  return r && r.status < 500 ? r : kept;
}
async function file(event) {
  const { request } = event, cache = await caches.open(FILES), versioned = new URL(request.url).searchParams.has("v"), kept = await cache.match(request);
  if (kept && versioned) return kept;
  try {
    const r = await fetch(request);
    if (r.ok && !r.redirected) event.waitUntil(keepFile(request, r.clone()));
    return r;
  } catch (e) {
    const any = kept ?? (await cache.match(request, { ignoreSearch: true }));
    if (any) return any;
    throw e;
  }
}
async function answer(event) {
  const { request } = event, cache = await caches.open(ANSWERS);
  try {
    const r = await fetch(request);
    if (r.redirected) { await forget(); return r; }
    if (r.ok) {
      if (new URL(request.url).pathname.endsWith("/studio-me")) {
        const id = async (x) => (await x?.json().catch(() => null))?.user?.id, was = await id(await cache.match(request)), now = await id(r.clone());
        if (was !== undefined && was !== now) await forget();
      }
      await (await caches.open(ANSWERS)).put(request, r.clone());
    }
    return r;
  } catch (e) {
    const kept = await cache.match(request);
    if (kept) return kept;
    throw e;
  }
}
self.addEventListener("fetch", (event) => {
  const { request } = event, u = new URL(request.url);
  if (request.method !== "GET" || u.origin !== self.location.origin) return;
  if (request.mode === "navigate") { if (/^\/design(\/|$)/.test(u.pathname)) event.respondWith(page(event)); }
  else if (isFile(u)) event.respondWith(file(event));
  else if (KEEP.has(u.pathname)) event.respondWith(answer(event));
});
/** The first visit loads everything before this worker is in charge, so the page says what it used. */
self.addEventListener("message", (event) => {
  if (event.data?.forget) return event.waitUntil(forget());
  const urls = Array.isArray(event.data?.keep) ? event.data.keep.slice(0, 200) : [];
  event.waitUntil((async () => {
    const files = await caches.open(FILES), answers = await caches.open(ANSWERS);
    for (const s of urls) {
      const u = new URL(s, self.location.origin);
      if (u.origin !== self.location.origin) continue;
      const into = isFile(u) ? files : KEEP.has(u.pathname) ? answers : null;
      if (!into || (await into.match(u.href))) continue;
      const r = await fetch(u.href, { credentials: "same-origin" }).catch(() => null);
      if (r?.ok && !r.redirected) await (into === files ? keepFile(new Request(u.href), r) : into.put(u.href, r));
    }
    if (!(await files.match(PAGE))) {
      const r = await fetch("/design", { credentials: "same-origin" }).catch(() => null);
      if (r?.ok && !r.redirected) await files.put(PAGE, r);
    }
  })());
});
