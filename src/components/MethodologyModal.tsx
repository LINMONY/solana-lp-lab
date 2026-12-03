"use client";

import { ExternalLink, X } from "lucide-react";

interface MethodologyModalProps {
  open: boolean;
  onClose: () => void;
}

export function MethodologyModal({ open, onClose }: MethodologyModalProps) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Quantitative Methodology"
      className="fixed inset-0 z-50 flex justify-end bg-[#11161d]/40"
    >
      <div className="flex h-full w-full max-w-xl flex-col border-l border-[var(--rule-subtle)] bg-[var(--bg-surface)] shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-[var(--rule-subtle)] px-6 py-5">
          <div>
            <h2 className="font-serif-display text-xl font-semibold text-[var(--ink-primary)]">
              Quantitative Methodology &amp; Data Attribution
            </h2>
            <p className="mt-1 text-xs text-[var(--ink-secondary)]">
              Every curve and ratio is computed directly from live CoinGecko Onchain API OHLCV,
              volume, and pool reserves — zero fabricated figures.
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close methodology drawer"
            className="btn-tactile rounded-lg border border-[var(--rule-subtle)] p-1.5 text-[var(--ink-secondary)] hover:bg-[var(--bg-rail)] hover:text-[var(--ink-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 divide-y divide-[var(--rule-subtle)] overflow-y-auto px-6 py-4 text-xs leading-relaxed text-[var(--ink-secondary)]">
          <section className="py-4">
            <h3 className="font-serif-display text-base font-semibold text-[var(--ink-primary)]">
              1. Concentrated Liquidity (CLMM) Invariant
            </h3>
            <p className="mt-1.5">
              For deposit V₀ at starting price P₀ inside band [Pₐ, P_b], virtual liquidity L is
              solved from exact Uniswap v3 / Orca Whirlpool / Raydium CLMM reserve equations:
            </p>
            <pre className="font-mono-num mt-2.5 overflow-x-auto rounded-lg border border-[var(--rule-subtle)] bg-[var(--bg-canvas)] p-3 text-xs text-[var(--ink-primary)]">
{`x(P) = L * (1 / sqrt(clamp(P, Pa, Pb)) - 1 / sqrt(Pb))
y(P) = L * (sqrt(clamp(P, Pa, Pb)) - sqrt(Pa))
Value_no_fees(P) = x(P) * P + y(P)
IL(P) = Value_no_fees(P) - (x0 * P + y0)`}
            </pre>
            <p className="mt-2">
              Fees accrue only for the fraction of each candle&apos;s [low, high] path inside [Pₐ,
              P_b], scaled conservatively against active concentrated TVL (default 35% of total pool
              reserves).
            </p>
          </section>

          <section className="py-4">
            <h3 className="font-serif-display text-base font-semibold text-[var(--ink-primary)]">
              2. Survivorship-Bias-Free Backtester &amp; AMM Slippage
            </h3>
            <p className="mt-1.5">
              Older thin-TVL Solana pools are surfaced live via CoinGecko Megafilter alongside
              blue-chips. Every simulated order deducts pool swap fees, dynamic TVL-scaled price
              impact, and Solana priority fees:
            </p>
            <pre className="font-mono-num mt-2.5 overflow-x-auto rounded-lg border border-[var(--rule-subtle)] bg-[var(--bg-canvas)] p-3 text-xs text-[var(--ink-primary)]">
{`DynamicSlippageBps = BaseBps + (TradeUSD / PoolTVL) * 10000 * DepthFactor
ExecutedBuyPrice   = MarketPrice * (1 + DynamicSlippageBps / 10000)
NetSellProceeds    = Tokens * MarketPrice * (1 - Slip) * (1 - Fee) - Gas`}
            </pre>
          </section>

          <section className="py-4">
            <h3 className="font-serif-display text-base font-semibold text-[var(--ink-primary)]">
              3. Cross-Asset RWA Risk &amp; Correlation
            </h3>
            <p className="mt-1.5">
              Evaluates daily CoinGecko OHLCV across SOL, cbBTC, NVDAx, TSLAx, SPYx, and PAXG pools
              on Solana for annualized volatility (σ_daily × √365), max drawdown, Sharpe ratio, and
              pairwise Pearson return correlations.
            </p>
          </section>

          <section className="flex items-center justify-between gap-3 py-4">
            <div>
              <div className="font-semibold text-[var(--ink-primary)]">
                Data powered by CoinGecko API
              </div>
              <div className="text-xs text-[var(--ink-muted)]">
                Solana pools, OHLCV, trades, megafilter &amp; token prices via CoinGecko Pro /
                GeckoTerminal.
              </div>
            </div>
            <a
              href="https://www.coingecko.com/en/api"
              target="_blank"
              rel="noreferrer"
              className="btn-tactile inline-flex shrink-0 items-center gap-1 rounded-lg border border-[var(--semantic-profit)]/30 bg-[var(--semantic-profit-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--semantic-profit)]"
            >
              CoinGecko API
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </section>
        </div>
      </div>
    </div>
  );
}
