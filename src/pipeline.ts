// Shared diligence pipeline: input -> memo JSON.
// Used by the local server (src/server.ts) and the Vercel function
// (api/diligence.ts) so both behave identically. Returns an HTTP status
// plus the response body; the caller only serializes it.

import {
  CoinGecko,
  PlanRequiredError,
  looksLikeMint,
  type TokenIdentity,
} from "./coingecko.js";
import { buildMemo, type Memo } from "./memo.js";
import { mockTokenInfo, mockTopHolders, mockTopPools } from "./mock.js";

export async function runDiligence(
  cg: CoinGecko,
  rawInput: string,
): Promise<{ status: number; body: unknown }> {
  const input = (rawInput ?? "").trim();
  if (!input || input.length > 64) {
    return {
      status: 400,
      body: {
        error:
          "Query param 'input' (ticker or Solana mint) is required, max 64 chars.",
      },
    };
  }

  const mockUsed: string[] = [];
  try {
    // 1) Resolve ticker/address.
    const identity: TokenIdentity = await cg.resolveToken(input);
    if (!identity.coingeckoId && !identity.mint) {
      return { status: 404, body: { error: `Could not resolve "${input}" to a token.` } };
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
    return {
      status: 200,
      body: {
        ...memo,
        keyConfigured: cg.keyConfigured,
        inputEcho: input,
        looksLikeMint: looksLikeMint(input),
      },
    };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return { status: 502, body: { error: msg } };
  }
}
