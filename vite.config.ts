import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import fs from "node:fs";
import path from "node:path";

/** Claims the reports once made with nothing behind them. */
const INVENTED = [/ground truth/i, /ray[- ]tracing/i, /78[.,]1°/];

/** What the build refuses to ship: a source file that nothing imports, and an invented claim that came back. */
function shipped(): string[] {
  const src = path.resolve(__dirname, "src"), wrong: string[] = [], seen = new Set<string>(), next = [path.join(src, "main.tsx")];
  while (next.length) {
    const file = next.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    const text = fs.readFileSync(file, "utf8");
    // Type imports count too, so a file of types alone is not called unused.
    for (const [, to] of text.matchAll(/(?:from|import|new URL)\s*\(?\s*["'](\.[^"'?]+)/g)) {
      const at = path.resolve(path.dirname(file), to);
      const hit = [at, `${at}.ts`, `${at}.tsx`, path.join(at, "index.ts")].find((f) => fs.existsSync(f) && fs.statSync(f).isFile());
      if (hit) next.push(hit);
    }
    for (const claim of INVENTED) if (claim.test(text)) wrong.push(`${path.relative(__dirname, file)} says ${claim.source}`);
  }
  for (const name of fs.readdirSync(src, { recursive: true, encoding: "utf8" })) {
    // Tests, their fixtures and generated types are not part of the app.
    if (!/\.(tsx?|css)$/.test(name) || /\.test\.|\.d\.ts$|fixture|__tests__|engine[\\/]types[\\/]/i.test(name)) continue;
    if (!seen.has(path.join(src, name))) wrong.push(`${path.join("src", name)} is not imported by anything`);
  }
  return wrong;
}

export default defineConfig(({ command }) => {
  const isInsideMonolith = fs.existsSync(path.resolve(__dirname, "../../Cargo.toml"));
  const forceStandalone = process.env.STANDALONE === "true";
  const forceERP = process.env.BUILD_TARGET === "erp";
  const isERP = (isInsideMonolith || forceERP) && !forceStandalone;

  const base = command === "serve" || !isERP ? "/" : "/static/apps/solar-studio/";
  const outDir = isInsideMonolith && !forceStandalone ? "../../static/apps/solar-studio" : "dist";

  return {
    plugins: [react(), {
      name: "shipped",
      apply: "build",
      buildStart() {
        const wrong = shipped();
        if (wrong.length) this.error(wrong.join("; "));
      },
    }, {
      name: "one-app",
      generateBundle(_, files) {
        const twice = Object.values(files).filter((f) => f.type === "chunk" && !f.isEntry && f.imports.includes("solar-studio.js")).map((f) => f.fileName);
        if (twice.length) this.error(`${twice.join(", ")} imports the main file and would load the app a second time. Add what they share to manualChunks.`);
      },
    }],
    base,
    worker: { format: "es", rollupOptions: { output: { entryFileNames: "solar-studio-[name]-[hash].js", chunkFileNames: "solar-studio-[name]-[hash].js" } } },
    build: {
      outDir,
      emptyOutDir: true,
      rollupOptions: {
        output: {
          entryFileNames: "solar-studio.js",
          // The page asks for the main file with a version number behind it. A chunk that imports the main file asks without,
          // gets a second copy of the whole app, and that copy draws itself over the first. So what they share stands apart.
          manualChunks: (id) => (/preload-helper|commonjsHelpers|@babel\/runtime|node_modules\/(fflate|react|scheduler)\/|node_modules\/react-dom\/(index|cjs\/react-dom\.)/.test(id) ? "helpers" : undefined),
          chunkFileNames: "solar-studio-[name]-[hash].js",
          assetFileNames: (assetInfo) => {
            if (assetInfo.name && assetInfo.name.endsWith(".css")) {
              return "solar-studio.css";
            }
            return "solar-studio-[name].[ext]";
          },
        },
      },
    },
    server: {
      host: "0.0.0.0",
      port: 5173,
    },
  };
});
