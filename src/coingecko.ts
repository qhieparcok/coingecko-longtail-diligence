// CoinGecko API client.
// Two tiers, both verified live 4 Dec 2026 (no key):
//   - Classic endpoints (/simple/price, /search, /coins/*, /coins/markets,
//     /coins/{id}/market_chart) work WITHOUT any key.
//   - Onchain endpoints (/onchain/...) return 401 without a key. They need a
//     Demo key (free, 30 calls/min) or an Analyst+ key (top_holders is
//     Analyst plan and above only).
// The client never invents data: onchain calls that fail with 401/403 raise
// PlanRequiredError, and the memo builder substitutes clearly-marked MOCK data.

export interface CgConfig {
  apiKey: string; // empty = keyless
  baseUrl: string; // e.g. https://api.coingecko.com/api/v3
}

export class PlanRequiredError extends Error {
  constructor(
    public endpoint: string,
    public status: number,
  ) {
    super(`CoinGecko ${endpoint} needs an API key (HTTP ${status})`);
    this.name = "PlanRequiredError";
  }
}

export interface TokenIdentity {
  symbol: string;
  name: string;
  mint: string | null; // Solana mint address, when known
  coingeckoId: string | null;
  categories: string[];
}

export interface PriceData {
  usd: number;
  usd24hChange: number | null;
  usd24hVol: number | null;
}

export interface MarketData {
  marketCap: number | null;
  fdv: number | null;
  totalVolume24h: number | null;
  circulatingSupply: number | null;
  totalSupply: number | null;
  maxSupply: number | null;
  ath: number | null;
  athChangePct: number | null;
  categories: string[];
}

export interface ChartSummary {
  points: number;
  firstPrice: number;
  lastPrice: number;
  change30dPct: number;
  maxDrawdownPct: number; // worst peak-to-trough fall inside the window, %
  bigMoveDays: number; // days with |move| > 50% (rubric red-flag input)
  sourceUrl: string;
}

export interface PoolData {
  address: string;
  name: string;
  dex: string;
  reserveUsd: number | null;
  volume24hUsd: number | null;
  fdv: number | null;
  url: string;
}

export interface TopHolder {
  rank: number;
  address: string;
  amount: string;
  percentage: number;
}

export interface TokenInfo {
  holderCount: number | null;
  top10Pct: number | null;
  top20Pct: number | null;
  mintAuthorityDisabled: boolean | null;
  freezeAuthorityDisabled: boolean | null;
  gtScore: number | null;
  honeypot: string | null;
  devHoldingPct: number | null;
}

export interface Comparable {
  symbol: string;
  name: string;
  price: number;
  marketCap: number | null;
  fdv: number | null;
  volume24h: number | null;
}

const cache = new Map<string, { at: number; data: unknown }>();
const CACHE_TTL_MS = 60_000;

function isBase58Mint(s: string): boolean {
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s);
}

export function looksLikeMint(input: string): boolean {
  return isBase58Mint(input.trim());
}

export class CoinGecko {
  private keyHeader: string | null;

  constructor(private cfg: CgConfig) {
    // Demo base uses x-cg-demo-api-key; Pro base uses x-cg-pro-api-key.
    this.keyHeader = cfg.baseUrl.includes("pro-api.coingecko.com")
      ? "x-cg-pro-api-key"
      : "x-cg-demo-api-key";
  }

  get keyConfigured(): boolean {
    return this.cfg.apiKey.length > 0;
  }

  private async get<T>(path: string): Promise<T> {
    const url = `${this.cfg.baseUrl}${path}`;
    const cached = cache.get(url);
    if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
      return cached.data as T;
    }
    const headers: Record<string, string> = { Accept: "application/json" };
    if (this.cfg.apiKey && this.keyHeader) {
      headers[this.keyHeader] = this.cfg.apiKey;
    }
    const res = await fetch(url, { headers });
    if (res.status === 401 || res.status === 403) {
      throw new PlanRequiredError(path, res.status);
    }
    if (res.status === 429) {
      throw new Error(`CoinGecko rate limited (429) on ${path}`);
    }
    if (!res.ok) {
      throw new Error(`CoinGecko ${path} failed: HTTP ${res.status}`);
    }
    const data = (await res.json()) as T;
    cache.set(url, { at: Date.now(), data });
    return data;
  }

  // Resolve a ticker ("BONK") or a Solana mint address to an identity.
  async resolveToken(input: string): Promise<TokenIdentity> {
    const q = input.trim();
    if (isBase58Mint(q)) {
      // Mint address given directly. With a key, the onchain /info endpoint
      // reveals the classic coingecko_coin_id (e.g. USDC mint -> "usd-coin"),
      // which unlocks the classic price/market/chart endpoints.
      if (this.keyConfigured) {
        try {
          const info = await this.get<{
            data?: {
              attributes?: {
                coingecko_coin_id?: string;
                name?: string;
                symbol?: string;
              };
            };
          }>(`/onchain/networks/solana/tokens/${q}/info`);
          const a = info.data?.attributes;
          if (a?.coingecko_coin_id) {
            const detail = await this.get<{
              platforms?: Record<string, string>;
              categories?: string[];
            }>(
              `/coins/${encodeURIComponent(a.coingecko_coin_id)}?localization=false&tickers=false&market_data=false&community_data=false&developer_data=false`,
            );
            return {
              symbol: (a.symbol ?? "").toUpperCase(),
              name: a.name ?? q,
              mint: q,
              coingeckoId: a.coingecko_coin_id,
              categories: detail.categories ?? [],
            };
          }
        } catch {
          // fall through to the search fallback
        }
      }
      // Keyless: try to enrich via search (works keyless).
      try {
        const s = await this.get<{
          coins: Array<{ id: string; name: string; symbol: string }>;
        }>(`/search?query=${encodeURIComponent(q)}`);
        const hit = s.coins?.[0];
        if (hit) {
          return {
            symbol: hit.symbol.toUpperCase(),
            name: hit.name,
            mint: q,
            coingeckoId: hit.id,
            categories: [],
          };
        }
      } catch {
        // fall through to bare identity
      }
      return { symbol: "UNKNOWN", name: q, mint: q, coingeckoId: null, categories: [] };
    }

    const s = await this.get<{
      coins: Array<{ id: string; name: string; symbol: string }>;
    }>(`/search?query=${encodeURIComponent(q)}`);
    const hit =
      s.coins?.find((c) => c.symbol.toLowerCase() === q.toLowerCase()) ?? s.coins?.[0];
    if (!hit) {
      throw new Error(`No CoinGecko coin found for "${q}"`);
    }
    // Enrich with the Solana mint + categories from the coin detail call.
    const detail = await this.get<{
      platforms?: Record<string, string>;
      categories?: string[];
    }>(
      `/coins/${encodeURIComponent(hit.id)}?localization=false&tickers=false&market_data=false&community_data=false&developer_data=false`,
    );
    return {
      symbol: hit.symbol.toUpperCase(),
      name: hit.name,
      mint: detail.platforms?.solana ?? null,
      coingeckoId: hit.id,
      categories: detail.categories ?? [],
    };
  }

  async getPrice(id: string): Promise<PriceData> {
    const d = await this.get<Record<string, { usd: number; usd_24h_change?: number; usd_24h_vol?: number }>>(
      `/simple/price?ids=${encodeURIComponent(id)}&vs_currencies=usd&include_24hr_change=true&include_24hr_vol=true`,
    );
    const row = d[id];
    if (!row) throw new Error(`No price data for "${id}"`);
    return {
      usd: row.usd,
      usd24hChange: row.usd_24h_change ?? null,
      usd24hVol: row.usd_24h_vol ?? null,
    };
  }

  async getMarket(id: string): Promise<MarketData> {
    const d = await this.get<{
      market_data?: {
        market_cap?: { usd?: number };
        fully_diluted_valuation?: { usd?: number };
        total_volume?: { usd?: number };
        circulating_supply?: number;
        total_supply?: number;
        max_supply?: number;
        ath?: { usd?: number };
        ath_change_percentage?: { usd?: number };
      };
      categories?: string[];
    }>(
      `/coins/${encodeURIComponent(id)}?localization=false&tickers=false&market_data=true&community_data=false&developer_data=false`,
    );
    const m = d.market_data ?? {};
    return {
      marketCap: m.market_cap?.usd ?? null,
      fdv: m.fully_diluted_valuation?.usd ?? null,
      totalVolume24h: m.total_volume?.usd ?? null,
      circulatingSupply: m.circulating_supply ?? null,
      totalSupply: m.total_supply ?? null,
      maxSupply: m.max_supply ?? null,
      ath: m.ath?.usd ?? null,
      athChangePct: m.ath_change_percentage?.usd ?? null,
      categories: d.categories ?? [],
    };
  }

  async getChart30d(id: string): Promise<ChartSummary> {
    const d = await this.get<{ prices?: Array<[number, number]> }>(
      `/coins/${encodeURIComponent(id)}/market_chart?vs_currency=usd&days=30`,
    );
    const prices = d.prices ?? [];
    if (prices.length < 2) throw new Error(`No chart data for "${id}"`);
    const first = prices[0][1];
    const last = prices[prices.length - 1][1];
    // Daily closes approximated by sampling every 24 points (hourly data).
    let peak = first;
    let maxDd = 0;
    let bigMoves = 0;
    let prevDay = first;
    for (let i = 0; i < prices.length; i++) {
      const p = prices[i][1];
      if (p > peak) peak = p;
      const dd = ((peak - p) / peak) * 100;
      if (dd > maxDd) maxDd = dd;
      if (i > 0 && i % 24 === 0) {
        const move = Math.abs((p - prevDay) / prevDay) * 100;
        if (move > 50) bigMoves++;
        prevDay = p;
      }
    }
    return {
      points: prices.length,
      firstPrice: first,
      lastPrice: last,
      change30dPct: ((last - first) / first) * 100,
      maxDrawdownPct: maxDd,
      bigMoveDays: bigMoves,
      sourceUrl: `https://www.coingecko.com/en/coins/${encodeURIComponent(id)}`,
    };
  }

  // --- Onchain (needs a key; top_holders needs Analyst+) ---

  async getTokenInfo(mint: string): Promise<TokenInfo> {
    // Real shape (verified live 4 Dec 2026):
    // attributes.holders = { count, distribution_percentage: { top_10, "11_20", ... } }
    // attributes.mint_authority / freeze_authority are the strings "yes" | "no".
    const d = await this.get<{
      data?: {
        attributes?: {
          holders?: {
            count?: number;
            distribution_percentage?: Record<string, string>;
          };
          gt_score?: number;
          mint_authority?: string;
          freeze_authority?: string;
          is_honeypot?: string;
          developer_holding_percentage?: string;
        };
      };
    }>(`/onchain/networks/solana/tokens/${mint}/info`);
    const a = d.data?.attributes ?? {};
    const dist = a.holders?.distribution_percentage ?? {};
    const top10 = dist.top_10 ? Number(dist.top_10) : null;
    const next10 = dist["11_20"] ? Number(dist["11_20"]) : null;
    return {
      holderCount: a.holders?.count ?? null,
      top10Pct: top10,
      top20Pct: top10 !== null && next10 !== null ? top10 + next10 : null,
      mintAuthorityDisabled: a.mint_authority === undefined ? null : a.mint_authority === "no",
      freezeAuthorityDisabled:
        a.freeze_authority === undefined ? null : a.freeze_authority === "no",
      gtScore: a.gt_score ?? null,
      honeypot: a.is_honeypot ?? null,
      devHoldingPct:
        a.developer_holding_percentage !== undefined
          ? Number(a.developer_holding_percentage)
          : null,
    };
  }

  async getTopPools(mint: string): Promise<PoolData[]> {
    const d = await this.get<{
      data?: Array<{
        id?: string;
        attributes?: {
          name?: string;
          reserve_in_usd?: string;
          volume_usd?: { h24?: string };
          fdv_usd?: string;
        };
        relationships?: { dex?: { data?: { id?: string } } };
      }>;
    }>(`/onchain/networks/solana/tokens/${mint}?include=top_pools`);
    // The token endpoint with include=top_pools returns pools under `included`.
    const raw = d as unknown as {
      included?: Array<{
        id?: string;
        attributes?: {
          name?: string;
          reserve_in_usd?: string;
          volume_usd?: { h24?: string };
          fdv_usd?: string;
        };
        relationships?: { dex?: { data?: { id?: string } } };
      }>;
    };
    const pools = (raw.included ?? []).slice(0, 5);
    return pools.map((p) => ({
      address: p.id ?? "",
      name: p.attributes?.name ?? "",
      dex: p.relationships?.dex?.data?.id ?? "",
      reserveUsd: p.attributes?.reserve_in_usd ? Number(p.attributes.reserve_in_usd) : null,
      volume24hUsd: p.attributes?.volume_usd?.h24 ? Number(p.attributes.volume_usd.h24) : null,
      fdv: p.attributes?.fdv_usd ? Number(p.attributes.fdv_usd) : null,
      url: p.id ? `https://www.geckoterminal.com/solana/pools/${p.id}` : "",
    }));
  }

  async getTopHolders(mint: string): Promise<TopHolder[]> {
    const d = await this.get<{
      data?: {
        attributes?: {
          holders?: Array<{
            rank?: number;
            address?: string;
            amount?: string;
            percentage?: string;
          }>;
        };
      };
    }>(`/onchain/networks/solana/tokens/${mint}/top_holders?holders=10`);
    const hs = d.data?.attributes?.holders ?? [];
    return hs.map((h) => ({
      rank: h.rank ?? 0,
      address: h.address ?? "",
      amount: h.amount ?? "",
      percentage: h.percentage ? Number(h.percentage) : 0,
    }));
  }

  async getComparables(categoryId: string, excludeSymbol: string): Promise<Comparable[]> {
    const d = await this.get<
      Array<{
        symbol?: string;
        name?: string;
        current_price?: number;
        market_cap?: number;
        fully_diluted_valuation?: number;
        total_volume?: number;
      }>
    >(
      `/coins/markets?vs_currency=usd&category=${encodeURIComponent(categoryId)}&order=market_cap_desc&per_page=10&page=1`,
    );
    return d
      .filter((c) => (c.symbol ?? "").toUpperCase() !== excludeSymbol.toUpperCase())
      .slice(0, 3)
      .map((c) => ({
        symbol: (c.symbol ?? "").toUpperCase(),
        name: c.name ?? "",
        price: c.current_price ?? 0,
        marketCap: c.market_cap ?? null,
        fdv: c.fully_diluted_valuation ?? null,
        volume24h: c.total_volume ?? null,
      }));
  }

  async resolveCategoryId(name: string): Promise<string | null> {
    const list = await this.get<Array<{ category_id?: string; name?: string }>>(
      `/coins/categories/list`,
    );
    const hit = list.find((c) => (c.name ?? "").toLowerCase() === name.toLowerCase());
    return hit?.category_id ?? null;
  }
}
