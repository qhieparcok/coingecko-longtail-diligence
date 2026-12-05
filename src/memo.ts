// Memo builder: turns fetched data into the due-diligence memo.
// Every figure carries a source link. Scoring follows the rubric drafted by
// bansos/claude-fable-5.2 (docs-rubric-fable.md): 5 sections x 20 points.
// A triggered red flag zeroes its section; a warning halves it.
// This is a SCREENING score, not investment advice.

import type {
  ChartSummary,
  Comparable,
  MarketData,
  PoolData,
  PriceData,
  TokenIdentity,
  TokenInfo,
  TopHolder,
} from "./coingecko.js";
import { MOCK_NOTE } from "./mock.js";

export interface Figure {
  label: string;
  value: string;
  sourceLabel: string;
  sourceUrl: string;
  mock?: boolean;
}

export interface MemoSection {
  id: string;
  title: string;
  score: number; // 0..20
  maxScore: number;
  figures: Figure[];
  flags: string[]; // red flags (zero the section) and warnings
  note: string;
  mock?: boolean;
}

export interface Memo {
  token: TokenIdentity;
  generatedAt: string;
  totalScore: number; // 0..100
  verdict: string;
  sections: MemoSection[];
  mockSections: string[];
  sources: string[];
  disclaimer: string;
}

const fmtUsd = (n: number | null, digits = 2): string => {
  if (n === null || !Number.isFinite(n)) return "n/a";
  if (Math.abs(n) >= 1_000_000_000) return `$${(n / 1_000_000_000).toFixed(2)}B`;
  if (Math.abs(n) >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`;
  if (Math.abs(n) >= 1_000) return `$${(n / 1_000).toFixed(2)}K`;
  return `$${n.toFixed(digits)}`;
};

const fmtPct = (n: number | null): string =>
  n === null || !Number.isFinite(n) ? "n/a" : `${n >= 0 ? "+" : ""}${n.toFixed(2)}%`;

const fmtNum = (n: number | null): string =>
  n === null || !Number.isFinite(n) ? "n/a" : n.toLocaleString("en-US");

export interface MemoInputs {
  identity: TokenIdentity;
  price: PriceData;
  market: MarketData;
  chart: ChartSummary;
  info: TokenInfo;
  pools: PoolData[];
  holders: TopHolder[];
  comparables: Comparable[];
  mockUsed: string[]; // section ids served from mock data
}

export function buildMemo(inp: MemoInputs): Memo {
  const { identity, price, market, chart, info, pools, holders, comparables, mockUsed } = inp;
  const isMock = (id: string) => mockUsed.includes(id);
  const cgCoinUrl = identity.coingeckoId
    ? `https://www.coingecko.com/en/coins/${identity.coingeckoId}`
    : "https://www.coingecko.com/";
  const sections: MemoSection[] = [];

  // 1) Price & history (live, classic endpoints)
  const s1flags: string[] = [];
  if (chart.bigMoveDays >= 3) {
    s1flags.push(`RED FLAG: ${chart.bigMoveDays} daily moves over 50% in 30 days.`);
  }
  if (chart.change30dPct <= -50) {
    s1flags.push(`Warning: 30-day price change ${fmtPct(chart.change30dPct)}.`);
  }
  sections.push({
    id: "price-history",
    title: "1. Price & history",
    score: s1flags.some((f) => f.startsWith("RED FLAG")) ? 0 : s1flags.length > 0 ? 10 : 20,
    maxScore: 20,
    figures: [
      { label: "Price (USD)", value: `$${price.usd}`, sourceLabel: "CoinGecko /simple/price", sourceUrl: cgCoinUrl },
      { label: "24h change", value: fmtPct(price.usd24hChange), sourceLabel: "CoinGecko /simple/price", sourceUrl: cgCoinUrl },
      { label: "24h volume", value: fmtUsd(price.usd24hVol ?? market.totalVolume24h), sourceLabel: "CoinGecko market data", sourceUrl: cgCoinUrl },
      { label: "30-day change", value: fmtPct(chart.change30dPct), sourceLabel: "CoinGecko market_chart (30d)", sourceUrl: chart.sourceUrl },
      { label: "Max drawdown (30d)", value: `${chart.maxDrawdownPct.toFixed(1)}%`, sourceLabel: "CoinGecko market_chart (30d)", sourceUrl: chart.sourceUrl },
      { label: "Market cap", value: fmtUsd(market.marketCap), sourceLabel: "CoinGecko market data", sourceUrl: cgCoinUrl },
      { label: "FDV", value: fmtUsd(market.fdv), sourceLabel: "CoinGecko market data", sourceUrl: cgCoinUrl },
      { label: "All-time high", value: fmtUsd(market.ath, 8), sourceLabel: "CoinGecko market data", sourceUrl: cgCoinUrl },
      { label: "Down from ATH", value: fmtPct(market.athChangePct), sourceLabel: "CoinGecko market data", sourceUrl: cgCoinUrl },
    ],
    flags: s1flags,
    note: "Price, volume and 30-day history come from CoinGecko classic endpoints (keyless).",
  });

  // 2) Liquidity (mock until Analyst key — top pools are onchain)
  const topPool = pools[0] ?? null;
  const totalReserve = pools.reduce((s, p) => s + (p.reserveUsd ?? 0), 0);
  const s2flags: string[] = [];
  if (totalReserve > 0 && totalReserve < 50_000) {
    s2flags.push("RED FLAG: under $50,000 of two-sided depth across major pools.");
  }
  if (pools.length === 0) {
    s2flags.push("Warning: no top pools returned.");
  }
  sections.push({
    id: "liquidity",
    title: "2. Liquidity",
    score: s2flags.some((f) => f.startsWith("RED FLAG")) ? 0 : s2flags.length > 0 ? 10 : 20,
    maxScore: 20,
    mock: isMock("liquidity"),
    figures: [
      { label: "Top pool", value: topPool ? `${topPool.name} (${topPool.dex})` : "n/a", sourceLabel: "CoinGecko onchain top pools", sourceUrl: topPool?.url ?? "https://www.geckoterminal.com/", mock: isMock("liquidity") },
      { label: "Total reserve (top pools)", value: fmtUsd(totalReserve), sourceLabel: "CoinGecko onchain top pools", sourceUrl: "https://www.geckoterminal.com/", mock: isMock("liquidity") },
      { label: "Top-pool 24h volume", value: fmtUsd(topPool?.volume24hUsd ?? null), sourceLabel: "CoinGecko onchain top pools", sourceUrl: topPool?.url ?? "https://www.geckoterminal.com/", mock: isMock("liquidity") },
      { label: "Pools tracked", value: String(pools.length), sourceLabel: "CoinGecko onchain top pools", sourceUrl: "https://www.geckoterminal.com/", mock: isMock("liquidity") },
    ],
    flags: s2flags,
    note: isMock("liquidity") ? MOCK_NOTE : "Live CoinGecko onchain top-pools data.",
  });

  // 3) Holder concentration (mock until Analyst key — top_holders is Analyst+)
  const top10Sum = holders.slice(0, 10).reduce((s, h) => s + h.percentage, 0);
  const s3flags: string[] = [];
  if (top10Sum > 50) {
    s3flags.push(`RED FLAG: top 10 holders control ${top10Sum.toFixed(1)}% of supply.`);
  }
  if ((info.top10Pct ?? 0) > 50) {
    s3flags.push(`RED FLAG: CoinGecko top-10 share ${info.top10Pct}%.`);
  }
  sections.push({
    id: "holders",
    title: "3. Holder concentration",
    score: s3flags.some((f) => f.startsWith("RED FLAG")) ? 0 : 20,
    maxScore: 20,
    mock: isMock("holders"),
    figures: [
      { label: "Holder count", value: fmtNum(info.holderCount), sourceLabel: "CoinGecko onchain token info", sourceUrl: "https://docs.coingecko.com/reference/token-info", mock: isMock("holders") },
      { label: "Top 10 holders share", value: `${top10Sum.toFixed(1)}%`, sourceLabel: "CoinGecko onchain top_holders", sourceUrl: "https://docs.coingecko.com/reference/top-token-holders-token-address", mock: isMock("holders") },
      { label: "Top holder", value: holders[0] ? `${holders[0].address.slice(0, 12)}… (${holders[0].percentage}%)` : "n/a", sourceLabel: "CoinGecko onchain top_holders", sourceUrl: "https://docs.coingecko.com/reference/top-token-holders-token-address", mock: isMock("holders") },
    ],
    flags: s3flags,
    note: isMock("holders")
      ? MOCK_NOTE + " Top-holders endpoint needs an Analyst plan key."
      : "Live CoinGecko onchain top-holders data.",
  });

  // 4) Security flags (mock until Analyst key — token info is onchain)
  const s4flags: string[] = [];
  if (info.mintAuthorityDisabled === false) {
    s4flags.push("RED FLAG: mint authority still active.");
  }
  if (info.freezeAuthorityDisabled === false) {
    s4flags.push("RED FLAG: freeze authority still active.");
  }
  if (info.honeypot === "yes") {
    s4flags.push("RED FLAG: flagged as a honeypot by CoinGecko.");
  }
  sections.push({
    id: "security",
    title: "4. Security flags",
    score: s4flags.length > 0 ? 0 : 20,
    maxScore: 20,
    mock: isMock("security"),
    figures: [
      { label: "Mint authority disabled", value: info.mintAuthorityDisabled === null ? "n/a" : String(info.mintAuthorityDisabled), sourceLabel: "CoinGecko onchain token info", sourceUrl: "https://docs.coingecko.com/reference/token-info", mock: isMock("security") },
      { label: "Freeze authority disabled", value: info.freezeAuthorityDisabled === null ? "n/a" : String(info.freezeAuthorityDisabled), sourceLabel: "CoinGecko onchain token info", sourceUrl: "https://docs.coingecko.com/reference/token-info", mock: isMock("security") },
      { label: "GT score", value: info.gtScore === null ? "n/a" : info.gtScore.toFixed(2), sourceLabel: "CoinGecko onchain token info", sourceUrl: "https://docs.coingecko.com/reference/token-info", mock: isMock("security") },
      { label: "Honeypot", value: info.honeypot ?? "n/a", sourceLabel: "CoinGecko onchain token info", sourceUrl: "https://docs.coingecko.com/reference/token-info", mock: isMock("security") },
      { label: "Developer holding", value: info.devHoldingPct === null ? "n/a" : `${info.devHoldingPct}%`, sourceLabel: "CoinGecko onchain token info", sourceUrl: "https://docs.coingecko.com/reference/token-info", mock: isMock("security") },
    ],
    flags: s4flags,
    note: isMock("security") ? MOCK_NOTE : "Live CoinGecko onchain token-info data.",
  });

  // 5) Category comparables (live, classic endpoints)
  const fdvs = comparables.map((c) => c.fdv ?? 0).filter((v) => v > 0);
  const medianFdv = fdvs.length
    ? [...fdvs].sort((a, b) => a - b)[Math.floor(fdvs.length / 2)]
    : null;
  const s5flags: string[] = [];
  if (medianFdv && market.fdv && market.fdv > 10 * medianFdv) {
    s5flags.push(
      `RED FLAG: FDV ${fmtUsd(market.fdv)} is over 10x the comparable median ${fmtUsd(medianFdv)}.`,
    );
  }
  const compFigs: Figure[] = comparables.map((c) => ({
    label: `${c.symbol} — market cap`,
    value: fmtUsd(c.marketCap),
    sourceLabel: "CoinGecko /coins/markets",
    sourceUrl: "https://www.coingecko.com/",
  }));
  sections.push({
    id: "comparables",
    title: "5. Category comparables",
    score: s5flags.length > 0 ? 0 : comparables.length > 0 ? 20 : 10,
    maxScore: 20,
    figures: [
      { label: "Token FDV", value: fmtUsd(market.fdv), sourceLabel: "CoinGecko market data", sourceUrl: cgCoinUrl },
      { label: "Comparable median FDV", value: fmtUsd(medianFdv), sourceLabel: "CoinGecko /coins/markets", sourceUrl: "https://www.coingecko.com/" },
      ...compFigs,
    ],
    flags: s5flags,
    note: `Compared against ${comparables.length} tokens from the same CoinGecko category (${(() => {
      const cats = identity.categories;
      return (
        cats.find((c) => c.toLowerCase() === "solana meme") ??
        cats.find((c) => /meme/i.test(c)) ??
        cats.find((c) => /solana/i.test(c)) ??
        cats[0] ??
        "category"
      );
    })()}) via /coins/markets.`,
  });

  const total = sections.reduce((s, x) => s + x.score, 0);
  const verdict =
    total >= 80
      ? "Strong — no red flag triggered"
      : total >= 50
        ? "Mixed — review the flagged sections"
        : "Weak — multiple red flags";

  return {
    token: identity,
    generatedAt: new Date().toISOString(),
    totalScore: total,
    verdict,
    sections,
    mockSections: mockUsed,
    sources: [...new Set(sections.flatMap((s) => s.figures.map((f) => f.sourceUrl)))],
    disclaimer:
      "Screening memo generated from CoinGecko API data. Not investment advice. " +
      "Mock-labelled sections use placeholder data until the Analyst key is configured.",
  };
}
