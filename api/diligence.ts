// Vercel serverless function: GET /api/diligence?input=<ticker or mint>
// Same pipeline as the local server (src/pipeline.ts) so live and local
// behave identically. API key and base URL come from the Vercel project
// environment variables (COINGECKO_API_KEY, COINGECKO_API_BASE) — never
// from a committed .env file.

import { CoinGecko } from "../src/coingecko.js";
import { runDiligence } from "../src/pipeline.js";

export default async function handler(req: any, res: any): Promise<void> {
  const input = String(req.query?.input ?? "");
  const cg = new CoinGecko({
    apiKey: process.env.COINGECKO_API_KEY ?? "",
    baseUrl:
      process.env.COINGECKO_API_BASE ?? "https://api.coingecko.com/api/v3",
  });
  const { status, body } = await runDiligence(cg, input);
  res.status(status).json(body);
}
