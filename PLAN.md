# PLAN — Token Diligence Agent (CoinGecko Long Tail, AI Agents track)

**Status (4 Dec 2026 ~22:30 WIB): scaffold COMPLETE and verified end-to-end
with the real Analyst key. No mock sections in live runs.**

## Product

Input a ticker (`BONK`) or a Solana mint address
(`EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v` = USDC) → the agent
gathers price history, pool liquidity, holder concentration, security flags
and same-category comparables from the CoinGecko API, then writes a short
memo in which **every figure links to its data source**. The agent does not
trade. Screening memo only — not investment advice.

## Architecture

```text
Browser (one-page UI, public/index.html)
   │  GET /api/diligence?input=BONK
   ▼
Node 24 server (src/server.ts, built-in http only, zero runtime deps)
   │  1. resolve ticker/mint → coin id + Solana mint (coingecko.ts)
   │  2. classic data in parallel: price, market, 30d chart
   │  3. onchain data in parallel: token info, top pools, top holders
   │     (401/403 → clearly-labelled MOCK fallback, mock.ts)
   │  4. comparables from the most specific Solana category
   │  5. memo builder + rubric scoring (memo.ts)
   ▼
Memo JSON → rendered in the UI, every figure a source link
```

- **Runtime:** TypeScript 5.9, Node ≥22 (tested on Node 24.22.1), `tsc` build
  to `dist/`. Dev: `npm run dev` (Node runs the TS source directly).
- **Dependencies:** `typescript` + `@types/node` (dev only). No runtime deps.
- **Config:** `.env` (git-ignored, mode 600) — `COINGECKO_API_KEY`,
  `COINGECKO_API_BASE`, `PORT`. `.env.example` documents demo vs pro.
- **Caching:** 60-second in-memory cache per URL, to stay under rate limits.

## CoinGecko endpoints (all verified live 4 Dec 2026)

| Endpoint | Used for | Key needed? | Verified |
|---|---|---|---|
| `GET /search?query=` | Ticker → coin id + Solana mint | No | ✓ keyless |
| `GET /simple/price` | Price, 24h change + volume | No | ✓ keyless |
| `GET /coins/{id}` | Market cap, FDV, supply, ATH, categories | No | ✓ keyless |
| `GET /coins/{id}/market_chart?days=30` | 30d history, drawdown, big-move days | No | ✓ keyless (721 points for BONK) |
| `GET /coins/categories/list` + `GET /coins/markets?category=` | Same-category comparables | No | ✓ keyless |
| `GET /onchain/networks/solana/tokens/{mint}/info` | Holder count + top-10/20 split, GT score, mint/freeze authority, honeypot, dev holding | Yes | ✓ Analyst key |
| `GET /onchain/networks/solana/tokens/{mint}?include=top_pools` | Top pools (3), reserve, volume, DEX | Yes | ✓ Analyst key |
| `GET /onchain/networks/solana/tokens/{mint}/top_holders` | Top 10 holders + shares | **Analyst+ only** | ✓ Analyst key |

Notes:
- **Onchain without a key → HTTP 401** ("Requests without API key are not
  allowed for this endpoint"), verified live. Demo key (free, 30 calls/min)
  unlocks most onchain endpoints; `top_holders` is Analyst plan and above.
- **Real `/info` response shape differs from the docs sketch:** holders live
  under `attributes.holders = { count, distribution_percentage: { top_10,
  "11_20", ... } }`; `mint_authority` / `freeze_authority` are the strings
  `"yes"` / `"no"`. Parser fixed to the live shape 4 Dec ~22:26 WIB.
- **Mint → coin id:** `/search` does not resolve a raw mint address. With a
  key, `/info` returns `coingecko_coin_id` (USDC mint → `usd-coin`), which
  unlocks the classic endpoints. Fixed 4 Dec ~22:27 WIB.
- **Analyst key: RECEIVED 4 Dec 22:22 WIB** (email from CoinGecko, verified
  via `/api/v3/ping` → HTTP 200). Stored mode 600 in
  `~/workspace/coingecko-api-credentials.txt` — never displayed, never
  committed. Project `.env` (mode 600) uses it with base
  `https://pro-api.coingecko.com/api/v3`, header `x-cg-pro-api-key`.
  Access ends 31 Dec 2026. The claim was submitted 22:21 WIB via the Tally
  form; the key arrived by email to parcok03@gmail.com.
- **Keyless mode still works:** classic sections live, onchain sections
  fall back to labelled mock data (`mockSections` in the JSON, `MOCK DATA`
  badges in the UI). Never present mock numbers as real.

## Solana integration

- Every token is a Solana mint; onchain calls use network id `solana`.
- Input is a ticker (resolved to `platforms.solana`) or a raw base58 mint.
- Liquidity, holders and security flags come from Solana DEX data
  (Raydium, Orca, Meteora, PumpSwap, …) via CoinGecko onchain API.
- Comparables prefer the token's most specific Solana category
  ("Solana Meme" > any Meme > any Solana > first) — the broad
  "Solana Ecosystem" category compared BONK against USDT and was fixed
  4 Dec ~22:24 WIB.
- No wallet connection or transaction is needed for the memo (wallet
  connect is a stretch goal, not required for the demo).

## Memo structure + scoring rubric

Five sections × 20 points = 100. Rubric drafted by
**bansos/claude-fable-5.2 via 9Router** (4 Dec ~22:20 WIB, HTTP 200 in
13.7s, small prompt, no refusal — see `docs-rubric-fable.md`):

1. **Price & history** — red flag: 3+ daily moves over 50% in 30 days.
2. **Liquidity** — red flag: under $50k two-sided depth across major pools.
3. **Holder concentration** — red flag: top 10 holders control over 50%.
4. **Security flags** — red flag: mint/freeze authority active, or honeypot.
5. **Category comparables** — red flag: FDV over 10× the comparable median
   without stronger traction.

A triggered red flag zeroes its section. Score ≥80 Strong, 50–79 Mixed,
under 50 Weak. Every figure carries `sourceLabel` + `sourceUrl`.

## Judge criteria (from the official listing) → how we meet them

| Criterion | How |
|---|---|
| Usefulness | Real question (is this token sketchy?) for a specific user (Solana trader/researcher), usable next week |
| CoinGecko data at work | Data drives every number; no invented figures; mock sections labelled |
| Execution | Works end to end; judge runs it from the README (`npm install && npm run build && npm start`) |
| Solana integration | All data is Solana onchain (network `solana`); mints, pools, holders |
| Design and demo | One-page UI, figures link to sources, verdict + score at a glance; demo video ≤3 min (TODO) |
| Track lens (AI Agents) | Acts on its own (one input → full memo), answers grounded in data |

## Verification log (4 Dec 2026, all live)

- `npm install` — 1 package (+2 dev with @types/node), clean. First build
  failed on missing `@types/node` (node: builtins untyped) — fixed by
  adding it as a devDependency; rebuild exit 0.
- `GET /api/health` → `{ok:true, keyConfigured:true}` (after key set).
- `GET /` → HTTP 200, 4,787 bytes.
- **BONK, keyless** (22:23 WIB): HTTP 200, 14.2s. Score 100 Strong.
  Live: price $0.00000199, 24h −5.54%, vol $24.28M. Mock: security,
  liquidity, holders.
- **BONK, Analyst key** (22:24 WIB): HTTP 200, 8.1s. Score 100 Strong.
  Mock: **none**. Live: top pool Bonk/USDC (meteora), reserve $441.95K,
  3 pools; holders 1,015,157, top-10 share 40.7%, top holder
  51yZyDSnec4x… 10.4%; mint/freeze disabled true, GT 59.81, honeypot
  unknown; comparables PENGU/TRUMP/WIF, median FDV $292.61M.
- **USDC mint, Analyst key** (22:28 WIB): HTTP 200, 7.3s. Score **80
  Strong**. Mock: none. Security 0/20 — mint AND freeze authorities active
  (correct for USDC: centrally issued stablecoin; the memo surfaces it,
  it does not hide it). Holders 9,656,926, top-10 33.5%.
- **Fable call** (rubric): HTTP 200, 13.7s, first try, no refusal.
  Response carried a trailing `data: [DONE]` SSE marker — parsed by
  stripping it. Gateway usage accounting looked inflated (4,970 prompt
  tokens for a small prompt) — gateway-side quirk, noted.
- **9Router forward** was dead at scaffold start; restored
  (`ssh -f -N -L 12028:127.0.0.1:20128 aws-vps`, /root/.ssh/config
  present). `ssh -f -N` sessions must never be killed
  (output_drain_timeout is normal).

## Known quirks / follow-ups

- `include=top_pools` returns only **3 pools**; reserve totals reflect
  those 3, not the whole market. For stablecoins the top pools can be
  odd pairs (USDC's top pool was MONERO/USDC) — read the liquidity
  figure with that caveat; a pool-list endpoint with sorting is a
  follow-up if time allows.
- Demo tier is 30 calls/min; Analyst is 500 RPM. The 60s cache plus
  parallel (not sequential) onchain calls keep a memo to ~7–10s.
- The UI has no screenshots yet (2–4 required) and no demo video
  (≤3 min) — both TODO after final UI polish.
- **GitHub repo must be created via browser/user** — `create_repository`
  fails 403 for the Muse GitHub App (known). Do NOT create via API/MCP.
- Deploy target for the live demo link is undecided (Vercel is the usual
  route; needs the user's Vercel account). Submit needs the live link or
  the repo link for the agent.

## What is waiting on what

- Analyst key: **DONE** (received 22:22 WIB, in project `.env`, live).
- GitHub repo (public): **TODO — browser/user step.**
- Screenshots (2–4) + demo video ≤3 min: **TODO.**
- Deploy (live link): **TODO — needs a decision.**
- Submit before **15 Dec 2026 23:59 UTC**; results 22 Dec.
- Test server is running detached on this VM:
  `http://localhost:3000` (PID in `server.pid`, log `server.log`).
  It dies on VM restart — restart with `npm start` (or `npm run dev`).

## Repo map

```text
PLAN.md                  # this file
README.md                # setup + required hackathon sections
docs-rubric-fable.md     # scoring rubric (fable draft)
package.json / tsconfig.json / .env.example / .gitignore
src/server.ts            # HTTP server + /api/diligence pipeline
src/coingecko.ts         # CoinGecko client (demo/pro, 60s cache)
src/memo.ts              # memo builder + rubric scoring
src/mock.ts              # labelled mock data (Analyst-only sections)
public/index.html        # one-page UI
```

## Push ke GitHub — BACA DULU (4 Des 22:42 WIB)

- Repo: https://github.com/qhieparcok/coingecko-longtail-diligence (branch master).
- JANGAN pakai `git push` dari VM — gagal 401. Kredensial tersimpan (custom.github, PAT scope `repo`) hanya di-swap untuk `api.github.com`, bukan `github.com`.
- Update kode pakai helper ini (commit lokal dulu, baru jalankan):

```text
python3 ~/workspace/custom-connectors/custom.github/bin/git-api-push.py ~/workspace/coingecko-longtail-diligence qhieparcok coingecko-longtail-diligence master "<pesan commit>"
```

- Helper mengunggah semua file terlacak lewat Git Data API (blob → tree → commit → ref) dan memverifikasi tree remote cocok. Riwayat commit lokal TIDAK terbawa ke remote (remote: seed + 1 commit tree penuh per update).
- Detail lengkap: ~/workspace/custom-connectors/custom.github/CONNECTOR.md

## Deploy ulang Vercel (helper lokal — JANGAN commit)
- Proyek Vercel `coingecko-longtail-diligence` TIDAK terhubung ke git, jadi perubahan kode tidak auto-deploy.
- Redeploy manual: `python3 deploy-vercel.py` (pakai konektor Vercel, target production). Script ini helper lokal saja — sudah ada di .gitignore, jangan commit ke repo publik.
