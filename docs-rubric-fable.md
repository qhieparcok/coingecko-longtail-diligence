# Due-Diligence Rubric (drafted by bansos/claude-fable-5.2 via 9Router, 4 Dec 2026 ~22:20 WIB)
# Call: HTTP 200 in 13.7s, small prompt, no refusal. Model rule compliance: fable used for rubric generation.

# Solana Token Due-Diligence Rubric

Thresholds are screening triggers, not universal standards.

## 1) Price and history
Check launch age, price and volume history, volatility, drawdowns, and whether activity is concentrated in a brief burst. Cross-check reported volume against on-chain swaps.  
**Red flag:** Three or more daily price moves above 50% within 30 days.

## 2) Liquidity
Check executable depth near the mid-price, liquidity across major pools, venue concentration, and who controls or can withdraw liquidity.  
**Red flag:** Less than $50,000 of two-sided depth within 2% of the mid-price across major pools.

## 3) Holder concentration
Review the largest holders, excluding burn addresses, liquidity pools, known exchanges, and program accounts where identifiable. Check for linked wallets and upcoming vesting unlocks.  
**Red flag:** The 10 largest identified beneficial holders control over 50% of circulating supply.

## 4) Security flags
Check mint and freeze authorities, Token-2022 extensions, program upgrade permissions, admin controls, and audit scope and recency.  
**Red flag:** An unrestricted mint or freeze authority remains active.

## 5) Category comparables
Compare with at least three similar Solana tokens at a similar stage, using FDV, market cap, liquidity, activity, holders, and product traction.  
**Red flag:** FDV exceeds 10× the median of the three closest comparables without demonstrably stronger traction.
