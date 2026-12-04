# Token Diligence Agent — CoinGecko Long Tail (AI Agents track)

A Solana token due-diligence agent. Give it a ticker or a Solana mint
address and it gathers price history, pool liquidity, holder concentration,
security flags and same-category comparables from the CoinGecko API, then
writes a short memo in which **every figure links to the data behind it**.
The agent does not trade. Screening memo only — not investment advice.

Built for the Superteam Earn hackathon
**"Long Tail: a CoinGecko API Hackathon on Solana"** (1–15 Dec 2026).

**Live demo:** https://coingecko-longtail-diligence.vercel.app

## Quickstart

```bash
npm install
npm run build
npm start
# open http://localhost:3000
# try: BONK, or USDC mint EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v
```

Or run directly from source (Node 22+):

```bash
npm run dev
```

## Setup

1. Copy `.env.example` to `.env`.
2. Without a key the app still runs: classic CoinGecko endpoints
   (price, search, market data, 30-day charts, categories) work keyless,
   and the onchain sections (pools, holders, token info) show
   **clearly-marked MOCK data**.
3. With a key, set in `.env`:

```bash
COINGECKO_API_KEY=CG-xxxxxxxxxxxxxxxx
COINGECKO_API_BASE=https://pro-api.coingecko.com/api/v3   # Analyst/Lite/Pro
# or https://api.coingecko.com/api/v3 for the free Demo key
PORT=3000
```

Analyst keys for the hackathon are free until 31 Dec 2026 (claim via the
Tally access form before 12 Dec 23:59 UTC). **Never commit `.env` or any
real key** — `.env` is git-ignored and `.env.example` carries placeholders
only.

## How CoinGecko API is used

| Endpoint | Used for | Needs key? |
|---|---|---|
| `GET /search?query=` | Resolve ticker → coin id + Solana mint | No |
| `GET /simple/price` | Live price, 24h change + volume | No |
| `GET /coins/{id}` | Market cap, FDV, supply, ATH, categories | No |
| `GET /coins/{id}/market_chart?days=30` | 30-day history, drawdown, big-move days | No |
| `GET /coins/categories/list` + `GET /coins/markets?category=` | Same-category comparables | No |
| `GET /onchain/networks/solana/tokens/{mint}/info` | Holder count, top-10/20 share, GT score, mint/freeze authorities | Yes |
| `GET /onchain/networks/solana/tokens/{mint}?include=top_pools` | Top pools, reserve, volume | Yes |
| `GET /onchain/networks/solana/tokens/{mint}/top_holders` | Top 10 holders + shares (**Analyst plan and above**) | Yes |

Every memo figure links to its CoinGecko source (coin page, GeckoTerminal
pool page, or the endpoint's docs page). Onchain endpoints return
HTTP 401 without a key — the app catches that and substitutes labelled
mock data instead of inventing numbers.

## How Solana is used

- All tokens are Solana mints (network id `solana` in every onchain call).
- Input is a ticker (resolved to its Solana mint via `platforms.solana`)
  or a raw Solana mint address (base58, 32–44 chars).
- Pool liquidity, holder concentration and security flags come from
  Solana DEX data (Raydium, Orca, Meteora, PumpSwap, …) through
  CoinGecko's onchain API; categories use the token's Solana categories
  (e.g. "Solana Meme").
- No wallet connection or transaction is needed for the memo. A wallet
  connect is a planned stretch goal, not required for the hackathon demo.

## Scoring rubric

Five sections × 20 points = 100 (rubric drafted with
`bansos/claude-fable-5.2`, see `docs-rubric-fable.md`):

1. **Price & history** — red flag: 3+ daily moves over 50% in 30 days.
2. **Liquidity** — red flag: under $50k two-sided depth across major pools.
3. **Holder concentration** — red flag: top 10 holders control over 50%.
4. **Security flags** — red flag: mint or freeze authority still active.
5. **Category comparables** — red flag: FDV over 10× the comparable median
   without stronger traction.

A triggered red flag zeroes its section. Score ≥80 Strong, 50–79 Mixed,
under 50 Weak.

## API

- `GET /` — the one-page UI.
- `GET /api/health` — `{ ok, keyConfigured, time }`.
- `GET /api/diligence?input=BONK` — the memo as JSON
  (`sections[]` with `figures[]`, each with `sourceUrl`; `mockSections[]`
  lists any section served from mock data).

## Screenshots

Captured from the live demo on 4 Dec 2026:

![Home page](docs/screenshots/1-home.png)

![BONK memo — 100/100 Strong](docs/screenshots/2-bonk-memo.png)

![USDC memo — 80/100, security section 0/20 with mint/freeze red flags](docs/screenshots/3-usdc-memo.png)

![JUP memo — 80/100, holder-concentration section 0/20 with top-10 red flags](docs/screenshots/4-jup-memo.png)

## Demo video

> TODO — ≤3 minutes, recorded after final UI polish.

## Project structure

```text
src/
  server.ts     # HTTP server (Node built-ins only), /api/diligence pipeline
  pipeline.ts   # shared diligence pipeline (local server + Vercel function)
  coingecko.ts  # CoinGecko client (demo/pro key handling, 60s cache)
  memo.ts       # memo builder + rubric scoring
  mock.ts       # clearly-labelled mock data for Analyst-only sections
api/
  diligence.ts  # Vercel serverless function, GET /api/diligence
public/
  index.html    # one-page UI (no build step, no external assets)
docs/
  screenshots/  # screenshots from the live demo
```
