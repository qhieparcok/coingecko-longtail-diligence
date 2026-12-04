// Minimal web server (Node built-in http, zero runtime dependencies).
// Serves the one-page UI and the /api/diligence endpoint.
// Env: COINGECKO_API_KEY, COINGECKO_API_BASE, PORT (see .env.example).
// .env is loaded by hand (no dotenv dependency) — lines KEY=VALUE only.

import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import {
  CoinGecko,
  PlanRequiredError,
  looksLikeMint,
  type TokenIdentity,
} from "./coingecko.js";
import { buildMemo, type Memo } from "./memo.js";
import { mockTokenInfo, mockTopHolders, mockTopPools } from "./mock.js";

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
  const input = (url.searchParams.get("input") ?? "").trim();
  if (!input || input.length > 64) {
    sendJson(res, 400, { error: "Query param 'input' (ticker or Solana mint) is required, max 64 chars." });
    return;
  }

  const mockUsed: string[] = [];
  try {
    // 1) Resolve ticker/address.
    const identity: TokenIdentity = await cg.resolveToken(input);
    if (!identity.coingeckoId && !identity.mint) {
      sendJson(res, 404, { error: `Could not resolve "${input}" to a token.` });
      return;
    }

    // 2) Classic data (works keyless).
    let price = null as Awaited<ReturnType<typeof cg.getPrice>> | null;
    let market = null as Awaited<ReturnType<typeof cg.getMarket>> | null;
    let chart = null as Awaited<ReturnType<typeof cg.getChart30d>> | null;
    if (identity.coingeckoId) {
      [price, market, chart] = await Promise.all([
        cg.getPrice(identity.coingeckoId),
        cg.getMarket(identity.coingeckoId),
        cg.getChart30d(identity.coingeckoId),
      ]);
    } else {
      // Mint-only token: no classic id — price via onchain simple price needs a key.
      throw new Error(
        `Mint ${identity.mint} has no CoinGecko coin id; a key is required for onchain-only tokens.`,
      );
    }

    // 3) Onchain data (needs a key; fall back to labelled mock).
    // Run in parallel — each is independent.
    let info = mockTokenInfo();
    let pools = mockTopPools();
    let holders = mockTopHolders();
    if (identity.mint) {
      const [infoR, poolsR, holdersR] = await Promise.allSettled([
        cg.getTokenInfo(identity.mint),
        cg.getTopPools(identity.mint),
        cg.getTopHolders(identity.mint),
      ]);
      if (infoR.status === "fulfilled") info = infoR.value;
      else if (infoR.reason instanceof PlanRequiredError) mockUsed.push("security");
      else throw infoR.reason;
      if (poolsR.status === "fulfilled" && poolsR.value.length > 0) pools = poolsR.value;
      else if (poolsR.status === "rejected" && poolsR.reason instanceof PlanRequiredError) mockUsed.push("liquidity");
      else if (poolsR.status === "fulfilled") mockUsed.push("liquidity");
      else throw poolsR.reason;
      if (holdersR.status === "fulfilled" && holdersR.value.length > 0) holders = holdersR.value;
      else if (holdersR.status === "rejected" && holdersR.reason instanceof PlanRequiredError) mockUsed.push("holders");
      else if (holdersR.status === "fulfilled") mockUsed.push("holders");
      else throw holdersR.reason;
    } else {
      mockUsed.push("security", "liquidity", "holders");
    }

    // 4) Comparables from the token's most specific Solana category (live, classic).
    // Prefer "Solana Meme" over the broad "Solana Ecosystem", then any Meme
    // category, then any Solana category — the broad ecosystem category would
    // compare a memecoin against USDT/stablecoins and make the memo useless.
    let comparables: Awaited<ReturnType<typeof cg.getComparables>> = [];
    const pickCategory = (cats: string[]): string | undefined =>
      cats.find((c) => c.toLowerCase() === "solana meme") ??
      cats.find((c) => /meme/i.test(c)) ??
      cats.find((c) => /solana/i.test(c)) ??
      cats[0];
    const catName = pickCategory(market.categories);
    if (catName) {
      const catId = await cg.resolveCategoryId(catName);
      if (catId) {
        comparables = await cg.getComparables(catId, identity.symbol);
      }
    }

    const memo: Memo = buildMemo({
      identity,
      price,
      market,
      chart,
      info,
      pools,
      holders,
      comparables,
      mockUsed: [...new Set(mockUsed)],
    });
    sendJson(res, 200, {
      ...memo,
      keyConfigured: cg.keyConfigured,
      inputEcho: input,
      looksLikeMint: looksLikeMint(input),
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    sendJson(res, 502, { error: msg });
  }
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
