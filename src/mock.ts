// MOCK data for the Analyst-only CoinGecko sections.
// Used ONLY when no API key is configured (or the key lacks the plan):
// every mock figure is labelled MOCK in the memo and the UI, and the memo
// lists these sections under `mockSections` so a judge can see exactly what
// becomes live once the Analyst key is set. Never present mock numbers as
// real data. Values below are plausible placeholders for BONK, not measurements.

import type { PoolData, TokenInfo, TopHolder } from "./coingecko.js";

export const MOCK_NOTE =
  "MOCK DATA — shown because no Analyst key is configured. Replace with live " +
  "CoinGecko onchain data once COINGECKO_API_KEY is set.";

export function mockTokenInfo(): TokenInfo {
  return {
    holderCount: 824_113,
    top10Pct: 31.4,
    top20Pct: 38.9,
    mintAuthorityDisabled: true,
    freezeAuthorityDisabled: true,
    gtScore: 78,
    honeypot: "unknown",
    devHoldingPct: 0,
  };
}

export function mockTopPools(): PoolData[] {
  return [
    {
      address: "MOCK-pool-1",
      name: "BONK / SOL",
      dex: "Raydium",
      reserveUsd: 4_820_000,
      volume24hUsd: 12_400_000,
      fdv: 1_510_000_000,
      url: "https://www.geckoterminal.com/solana/pools/mock",
    },
    {
      address: "MOCK-pool-2",
      name: "BONK / USDC",
      dex: "Orca",
      reserveUsd: 1_150_000,
      volume24hUsd: 2_900_000,
      fdv: 1_510_000_000,
      url: "https://www.geckoterminal.com/solana/pools/mock",
    },
  ];
}

export function mockTopHolders(): TopHolder[] {
  const pcts = [9.8, 6.4, 4.1, 2.9, 2.2, 1.7, 1.4, 1.1, 0.9, 0.8];
  return pcts.map((p, i) => ({
    rank: i + 1,
    address: `MOCK-holder-${i + 1}`,
    amount: "—",
    percentage: p,
  }));
}
