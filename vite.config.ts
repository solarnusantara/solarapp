import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import fs from "node:fs";
import path from "node:path";

export default defineConfig(({ command }) => {
  const isInsideMonolith = fs.existsSync(path.resolve(__dirname, "../../Cargo.toml"));
  const forceStandalone = process.env.STANDALONE === "true";
  const forceERP = process.env.BUILD_TARGET === "erp";
  const isERP = (isInsideMonolith || forceERP) && !forceStandalone;

  const base = command === "serve" || !isERP ? "/" : "/static/apps/solar-studio/";
  const outDir = isInsideMonolith && !forceStandalone ? "../../static/apps/solar-studio" : "dist";

  return {
    plugins: [react(), {
      name: "one-app",
      generateBundle(_, files) {
        const twice = Object.values(files).filter((f) => f.type === "chunk" && !f.isEntry && f.imports.includes("solar-studio.js")).map((f) => f.fileName);
        if (twice.length) this.error(`${twice.join(", ")} imports the main file and would load the app a second time. Add what they share to manualChunks.`);
      },
    }],
    base,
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
