import http from "node:http";
import { chromium } from "playwright-core";

const HOST = process.env.PDF_HOST || "127.0.0.1";
const PORT = Number(process.env.PDF_PORT || 4105);
const MAX_BODY_BYTES = 25 * 1024 * 1024; // 25 MB for rich reports with satellite & 3D images

// 210mm at 96dpi = 793.7px. Our preview sheets are 820px wide.
// Scaling by 793.7 / 820 = 0.9679 keeps exact line-wrapping & font sizes 1:1 with preview.
const PREVIEW_TO_A4_SCALE = 793.7 / 820;

let browserPromise = null;

async function getBrowser() {
  if (browserPromise) {
    try {
      const b = await browserPromise;
      if (b.isConnected()) return b;
    } catch {
      browserPromise = null;
    }
  }
  browserPromise = chromium.launch({
    headless: true,
    args: [
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-dev-shm-usage",
      "--disable-gpu",
      "--font-render-hinting=none",
    ],
  });
  const browser = await browserPromise;
  browser.on("disconnected", () => {
    browserPromise = null;
  });
  return browser;
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error("Payload too large (max 25 MB)"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        reject(new Error("Invalid JSON body"));
      }
    });
    req.on("error", reject);
  });
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
  });
  res.end(body);
}

function safePdfFilename(raw) {
  const base = String(raw || "Laporan_Sonus_Studio.pdf")
    .replace(/[^\w.\- ()]/g, "_")
    .trim();
  return base.toLowerCase().endsWith(".pdf") ? base : `${base}.pdf`;
}

const server = http.createServer(async (req, res) => {
  if (req.method === "GET" && req.url === "/health") {
    return sendJson(res, 200, { ok: true, service: "sonus-pdf-service" });
  }

  if (req.method === "POST" && req.url?.startsWith("/api/design/report/pdf")) {
    let context = null;
    try {
      const body = await readJsonBody(req);
      const html = typeof body?.html === "string" ? body.html : "";
      if (!html || html.length < 50) {
        return sendJson(res, 400, { ok: false, error: "Field html wajib diisi." });
      }
      const filename = safePdfFilename(body?.filename);

      const browser = await getBrowser();
      context = await browser.newContext({
        javaScriptEnabled: false,
        viewport: { width: 820, height: 1159 },
        deviceScaleFactor: 2,
      });

      const page = await context.newPage();

      // Block local/private network fetches for SSRF safety; allow https://sonus.studio, data:, and public fonts
      await page.route("**/*", (route) => {
        const u = route.request().url();
        if (u.startsWith("data:") || u.startsWith("about:") || u.startsWith("blob:")) {
          return route.continue();
        }
        try {
          const parsed = new URL(u);
          if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
            return route.abort();
          }
          const h = parsed.hostname.toLowerCase();
          if (
            h === "localhost" ||
            h === "127.0.0.1" ||
            h === "::1" ||
            h.startsWith("10.") ||
            h.startsWith("192.168.") ||
            h.startsWith("169.254.") ||
            /^172\.(1[6-9]|2\d|3[01])\./.test(h)
          ) {
            return route.abort();
          }
          return route.continue();
        } catch {
          return route.abort();
        }
      });

      await page.setContent(html, { waitUntil: "networkidle", timeout: 25000 });
      await page.evaluate(() => document.fonts?.ready).catch(() => {});
      await page.emulateMedia({ media: "print" });

      const pdfBuffer = await page.pdf({
        format: "A4",
        printBackground: true,
        preferCSSPageSize: true,
        scale: PREVIEW_TO_A4_SCALE,
        margin: { top: "0", right: "0", bottom: "0", left: "0" },
      });

      res.writeHead(200, {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Content-Length": pdfBuffer.length,
        "Cache-Control": "no-store",
      });
      res.end(pdfBuffer);
    } catch (err) {
      console.error("[sonus-pdf-service] render error:", err);
      if (!res.headersSent) {
        sendJson(res, 500, {
          ok: false,
          error: err instanceof Error ? err.message : "Gagal membuat PDF.",
        });
      }
    } finally {
      if (context) {
        await context.close().catch(() => {});
      }
    }
    return;
  }

  sendJson(res, 404, { ok: false, error: "Not found" });
});

server.listen(PORT, HOST, () => {
  console.log(`[sonus-pdf-service] listening on http://${HOST}:${PORT}`);
});
