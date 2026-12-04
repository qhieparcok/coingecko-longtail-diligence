// Minimal web server (Node built-in http, zero runtime dependencies).
// Serves the one-page UI and the /api/diligence endpoint.
// Env: COINGECKO_API_KEY, COINGECKO_API_BASE, PORT (see .env.example).
// .env is loaded by hand (no dotenv dependency) — lines KEY=VALUE only.
// The diligence logic lives in src/pipeline.ts, shared with the Vercel
// function api/diligence.ts so local and live behave identically.

import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { CoinGecko } from "./coingecko.js";
import { runDiligence } from "./pipeline.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");

import { readFileSync } from "node:fs";

// Load .env synchronously (before the client is built). Real env vars win.
try {
  const text = readFileSync(join(ROOT, ".env"), "utf8");
  for (const line of text.split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)=(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) {
      process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  }
} catch {
  // no .env — fine
}

const PORT = Number(process.env.PORT ?? 3000);
const cg = new CoinGecko({
  apiKey: process.env.COINGECKO_API_KEY ?? "",
  baseUrl:
    process.env.COINGECKO_API_BASE ?? "https://api.coingecko.com/api/v3",
});

function sendJson(res: ServerResponse, status: number, obj: unknown): void {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(body);
}

async function handleDiligence(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  const url = new URL(req.url ?? "/", `http://localhost:${PORT}`);
  const input = url.searchParams.get("input") ?? "";
  const { status, body } = await runDiligence(cg, input);
  sendJson(res, status, body);
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://localhost:${PORT}`);
  try {
    if (url.pathname === "/") {
      const html = await readFile(join(ROOT, "public", "index.html"), "utf8");
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(html);
      return;
    }
    if (url.pathname === "/api/health") {
      sendJson(res, 200, {
        ok: true,
        keyConfigured: cg.keyConfigured,
        time: new Date().toISOString(),
      });
      return;
    }
    if (url.pathname === "/api/diligence") {
      await handleDiligence(req, res);
      return;
    }
    sendJson(res, 404, { error: "Not found" });
  } catch (e) {
    sendJson(res, 500, { error: e instanceof Error ? e.message : String(e) });
  }
});

server.listen(PORT, () => {
  console.log(`diligence agent listening on http://localhost:${PORT} (key configured: ${cg.keyConfigured})`);
});
