# Demo Video Script — Token Diligence Agent

- Project: CoinGecko Long Tail hackathon, AI Agents track
- Repo: https://github.com/qhieparcok/coingecko-longtail-diligence
- Word count: 353 words (spoken text)
- Estimated spoken duration: ~2:30 (at ~140 words per minute)
- Written by: bansos/claude-fable-5.2 via 9Router (4 Dec 2026, 22:53 WIB)

## Script

Judging a new Solana token quickly is harder than it should be. The key numbers are scattered across different pages, making a quick first look difficult. Token Diligence Agent brings those signals into one short memo. It is a screening tool, not a trading bot, and it is not investment advice.

I type BONK by ticker. The agent returns a score of one hundred out of one hundred, rated Strong. Its memo has five sections worth twenty points each: price and history, liquidity, holder concentration, security flags, and category comparables. Every number links to its CoinGecko data source, so readers can verify the figures. That includes price, liquidity, holders, and security.

For BONK, the holder data shows about one million, fifteen thousand, one hundred fifty-seven holders, with the top ten holders accounting for forty point seven percent. The largest pool shown is Bonk against USDC on Meteora. The memo also reports that both mint authority and freeze authority are disabled. For its category, it identifies Solana Meme and lists PENGU, TRUMP, and WIF as comparables. Together, those details make the result easier to inspect: the score is visible, and the supporting signals are right there, with links back to the data.

Here is a second example. Instead of a ticker, I enter USDC by its Solana mint address. The memo scores it eighty out of one hundred, rated Strong. Its security section receives zero out of twenty because mint authority and freeze authority are still active. That is correct for a centralized stablecoin, and the memo shows it honestly instead of hiding the flags. This gives readers the context behind the score, not just a headline number.

Behind the memo is CoinGecko API data, including the Solana onchain endpoints. The idea is to turn scattered information into a consistent starting point for due diligence, while keeping the underlying sources visible. Token Diligence Agent does not place trades or tell anyone what to buy. It helps surface signals for a closer look, and the final judgment stays with the person using it. To explore the project, visit the GitHub repository for CoinGecko Longtail Diligence.
