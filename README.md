# Solana LP Lab

**Concentrated Liquidity (CLMM) Position Planner, Survivorship-Bias-Free DEX Backtester & Tokenized RWA Risk Terminal on Solana**

Built for **Long Tail: Trading & Financial Markets with CoinGecko Data** on Superteam Earn.

> **Data powered by [CoinGecko API](https://www.coingecko.com/en/api)** & on-chain DEX data via [GeckoTerminal](https://www.geckoterminal.com/solana/pools).

---

## Screenshots

| CLMM LP Position Planner & Multi-DEX Comparison | Survivorship-Bias-Free DEX Backtester |
| :---: | :---: |
| ![CLMM LP Planner](docs/screenshots/1_lp_planner.png) | ![DEX Backtester](docs/screenshots/2_backtester.png) |

| Crypto vs Tokenized Stocks & Gold (RWA Risk Matrix) | Solana Mainnet Wallet Inspector |
| :---: | :---: |
| ![Crypto vs RWA Matrix](docs/screenshots/3_rwa_matrix.png) | ![Solana Wallet Inspector](docs/screenshots/4_wallet_inspector.png) |

---

## What It Solves

Solana liquidity providers and DEX traders routinely get burned by three hidden risks:
1. **Naive APR illusions:** Concentrated liquidity (CLMM) pools quote huge headline APRs without showing exact **Impermanent Loss**, out-of-range `$0` fee periods, or head-to-head venue efficiency across **Orca Whirlpool**, **Raydium CLMM**, and **Meteora DLMM**.
2. **Survivorship bias & zero-cost paper backtests:** Standard backtesters ignore pools that crashed or lost liquidity and assume 0% slippage — turning strategies that lose `-75%` in reality into `+390%` paper fantasies.
3. **Unhedged crypto correlation:** Solana treasuries and LPs often pool correlated crypto pairs (`SOL` / `cbBTC`) without comparing volatility, max drawdown, and pairwise correlation against on-chain **tokenized stocks (`NVDAx`, `TSLAx`, `SPYx`)** and **tokenized gold (`PAXG`)**.

**Solana LP Lab** puts all three in one transparent quantitative terminal where **every number is computed directly from live CoinGecko Onchain API data and every risk assumption is visible**.

---

## Key Features

### 1. CLMM LP Position Planner & Multi-DEX Comparison
- Exact Uniswap v3 / Orca Whirlpool / Raydium CLMM virtual reserve math (`x(P)`, `y(P)`, capital efficiency multiplier, candle-level `[low, high]` in-range overlap, and Impermanent Loss vs exact initial-split HODL).
- Live **Head-to-Head Multi-DEX Comparison** running identical capital and range bands across **Orca Whirlpool**, **Raydium CLMM**, and **Meteora DLMM** `SOL/USDC` pools side by side.
- Live **Onchain Trades Tape** with direct **Solscan** transaction links and 1-click deep links to open positions on Orca, Raydium, or Meteora.
- Search **any Solana token or paste any Solana pool address** live.

### 2. Survivorship-Bias-Free DEX Strategy Backtester
- Automatically discovers older, thin-liquidity / high-drawdown Solana pools (`>30d old`, TVL `$300–$30,000`) via CoinGecko's **Onchain Megafilter** alongside blue-chip DEX pools.
- Evaluates 4 quantitative strategies (**RSI Mean-Reversion**, **EMA Trend Cross**, **Donchian Breakout**, **Systematic DCA**) bar-by-bar with explicit **DEX swap fee (`bps`)**, **base slippage (`bps`)**, **dynamic TVL-scaled price-impact slippage**, and **Solana priority fee (`$`)**.
- Plots **Real Net Equity** vs **0-Cost Gross Fantasy** vs **Buy & Hold**, underwater drawdown, Survivorship-Bias alert banners, and a full **Trade-by-Trade Execution Audit Ledger**.

### 3. Crypto vs Tokenized Stocks & Gold (Solana RWA Risk Matrix)
- Compares live Solana DEX pools for **Crypto** (`SOL`, `cbBTC`), **Tokenized Equities** (`NVDAx`, `TSLAx`), **Tokenized Index** (`SPYx`), and **Tokenized Gold** (`PAXG`) over 30D / 60D / 90D windows.
- Computes indexed performance (`Start = 100`), annualized realized volatility, max drawdown, Sharpe ratio, **Risk-Adjusted LP Efficiency Score**, and a color-coded **Daily Return Pearson Correlation Matrix**.

---

## How CoinGecko API is Used

All CoinGecko requests execute **strictly server-side** through Next.js API Route Handlers (`/src/lib/coingecko.ts`, `/src/app/api/*`) with in-memory TTL caching so API keys are never exposed to the browser:

| Endpoint | Purpose in Solana LP Lab |
| :--- | :--- |
| `GET /onchain/pools/megafilter` | Discovers top active Solana DEX pools (Orca, Raydium CLMM, Meteora) AND older thin-TVL / collapsed long-tail Solana pools for survivorship-bias-free backtesting. |
| `GET /onchain/networks/solana/pools/multi/{addresses}` | Fetches real-time reserves (TVL), 24h volume, 24h swap counts, and spot prices across multi-DEX `SOL/USDC` and Solana RWA (`NVDAx`, `TSLAx`, `SPYx`, `PAXG`) pools. |
| `GET /onchain/networks/solana/pools/{address}/ohlcv/{timeframe}` | Pulls historical `1h`, `4h`, and `1d` OHLCV + USD volume candles driving exact CLMM simulation, DEX backtesting, and cross-asset correlation calculations. |
| `GET /onchain/networks/solana/pools/{address}/trades` | Streams live on-chain swap executions (side, USD notional, price, tx hash) for the active pool. |
| `GET /onchain/search/pools` | Powers instant live search across all Solana tokens and pool addresses. |
| `GET /onchain/simple/networks/solana/token_price/{addresses}` | Values connected Solana Mainnet wallet SOL + SPL token balances in live USD. |

---

## How Solana is Used

1. **Solana Mainnet JSON-RPC Wallet Inspector (`/src/lib/solana.ts`, `/api/wallet`):** Connects to Phantom / Solflare browser wallets OR inspects any public Solana mainnet address via live `getBalance` and `getTokenAccountsByOwner` (`Tokenkeg` + `Token-2022`) RPC calls, pricing holdings in USD via CoinGecko and letting users auto-size LP deposit simulations from their real wallet balance.
2. **Native Solana DEX Mechanics:** Models concentrated liquidity across **Orca Whirlpool**, **Raydium CLMM**, and **Meteora DLMM** pools (plus PumpSwap long-tail pools) with explicit Solana priority-fee accounting, Solscan account/tx links, and direct pool deep links.
3. **Solana On-Chain RWA Ecosystem:** Evaluates real Solana mainnet DEX liquidity for tokenized equities (`NVDAx`, `TSLAx`, `SPYx`) and tokenized gold (`PAXG`).

---

## Local Setup & Verification

### Prerequisites
- Node.js `>= 20` (tested on Node `v24.11.1`)
- A CoinGecko Pro / Analyst API key ([get one here](https://www.coingecko.com/en/api))

### Quick Start

```bash
# 1. Install dependencies
npm install

# 2. Configure environment variables (NEVER commit .env.local!)
cp .env.example .env.local
# Edit .env.local and set COINGECKO_API_KEY=<your_key>

# 3. Run financial math unit tests (CLMM invariant, IL symmetry, backtester friction, correlation matrix)
npm test

# 4. Run development server (or production build)
npm run dev
# Open http://localhost:3000
```

### Environment Variables (`.env.example`)
```env
COINGECKO_API_KEY=your_coingecko_pro_api_key_here
SOLANA_RPC_URL=https://api.mainnet-beta.solana.com
```

---

## Attribution & Disclaimer

- Market, OHLCV, trade, and on-chain Solana pool data powered by **[CoinGecko API](https://www.coingecko.com/en/api)** and **[GeckoTerminal](https://www.geckoterminal.com/solana/pools)**.
- Historical simulations and backtests are for quantitative research and risk transparency only — not financial advice.
