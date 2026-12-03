import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  computeCandleInRangeRatio,
  computeClmmInventory,
  simulateClmmPosition,
} from "../clmm-math.ts";
import { estimateDynamicSlippageBps, runDexBacktest } from "../backtester.ts";
import { computeRwaComparison } from "../rwa-metrics.ts";
import type { OhlcvCandle } from "../types.ts";

function makeCandles(prices: number[], volumePerBar = 500_000): OhlcvCandle[] {
  const start = 1760000000;
  return prices.map((p, idx) => ({
    timestamp: start + idx * 86400,
    open: idx === 0 ? p : prices[idx - 1],
    high: p * 1.02,
    low: p * 0.98,
    close: p,
    volumeUsd: volumePerBar,
  }));
}

describe("CLMM Concentrated Liquidity Math", () => {
  it("preserves exact initial deposit value and 50/50 split on geometric symmetric band", () => {
    const P0 = 100;
    const k = 1.25;
    const Pa = P0 / k;
    const Pb = P0 * k;
    const deposit = 10_000;

    const unit = computeClmmInventory(1, P0, Pa, Pb);
    const L = deposit / unit.valueUsd;
    const inv = computeClmmInventory(L, P0, Pa, Pb);

    assert.ok(Math.abs(inv.valueUsd - deposit) < 1e-6);
    assert.ok(Math.abs(inv.baseAmount * P0 - inv.quoteAmount) < 1e-6);
  });

  it("yields strictly 0 impermanent loss when price returns to P0 and negative IL when price diverges", () => {
    const candles = makeCandles([100, 115, 130, 100], 1_000_000);
    const res = simulateClmmPosition(candles, {
      depositUsd: 10_000,
      lowerPrice: 80,
      upperPrice: 125,
      feeTierPct: 0.05,
      poolTvlUsd: 5_000_000,
    });

    assert.ok(Math.abs(res.impermanentLossUsd) < 1e-6, "IL should be 0 when ending at initial price");
    assert.ok(res.totalFeesEarnedUsd > 0, "Fees should accumulate while in range");
    assert.ok(res.alphaVsHodlUsd > 0, "Fees should beat HODL when price round-trips");

    const diverged = simulateClmmPosition(makeCandles([100, 120, 160], 0), {
      depositUsd: 10_000,
      lowerPrice: 80,
      upperPrice: 125,
      feeTierPct: 0.05,
      poolTvlUsd: 5_000_000,
    });
    assert.ok(diverged.impermanentLossUsd < 0, "IL must be negative on price divergence with 0 volume");
  });

  it("accrues strictly $0 fees when all candles are outside [Pa, Pb]", () => {
    const ratio = computeCandleInRangeRatio(200, 220, 80, 120);
    assert.equal(ratio, 0);

    const candles = makeCandles([100, 150, 160, 170], 2_000_000);
    const res = simulateClmmPosition(candles, {
      depositUsd: 5_000,
      lowerPrice: 80,
      upperPrice: 120,
      feeTierPct: 0.25,
      poolTvlUsd: 1_000_000,
    });
    assert.equal(res.totalFeesEarnedUsd, 0);
    assert.equal(res.timeInRangePct, 0);
  });
});

describe("Survivorship-Bias-Free DEX Backtester", () => {
  it("scales slippage higher on thin/dying pools and surfaces friction drag", () => {
    const deepSlip = estimateDynamicSlippageBps(2_000, 10_000_000, 10);
    const dyingSlip = estimateDynamicSlippageBps(2_000, 4_000, 10);
    assert.ok(dyingSlip > deepSlip * 10, "Thin pool slippage should be dramatically larger");

    // Simulate a pump-and-collapse long-tail Solana token
    const prices = [
      1.0, 1.1, 1.3, 1.8, 2.2, 1.9, 1.4, 0.9, 0.6, 0.4,
      0.35, 0.45, 0.55, 0.3, 0.2, 0.15, 0.12, 0.1, 0.08, 0.06,
      0.05, 0.04, 0.03, 0.03, 0.02,
    ];
    const res = runDexBacktest(makeCandles(prices, 25_000), {
      strategy: "ema_crossover",
      initialCapitalUsd: 2_000,
      poolFeeBps: 100,
      baseSlippageBps: 50,
      priorityFeeUsd: 0.01,
      poolTvlUsd: 4_500,
      emaFast: 3,
      emaSlow: 6,
    });

    assert.ok(res.survivalWarning !== null, "Collapsed thin pool must emit survivalWarning");
    assert.ok(res.finalNetEquityUsd <= res.finalGrossEquityUsd, "Net equity must not exceed 0-cost gross equity");
    assert.ok(res.poolPeakToTroughDropPct < -90);
  });
});

describe("Cross-Asset RWA Metrics & Correlation Matrix", () => {
  it("computes symmetric correlation matrix with 1.0 diagonal", () => {
    const c1 = makeCandles([100, 105, 103, 110, 108, 115, 120]);
    const c2 = makeCandles([50, 52.5, 51.5, 55, 54, 57.5, 60]);
    const out = computeRwaComparison(
      [
        {
          symbol: "SOL",
          name: "Solana",
          assetClass: "Crypto",
          poolAddress: "a",
          dexName: "Orca",
          reserveUsd: 10_000_000,
          volume24hUsd: 20_000_000,
          candles: c1,
        },
        {
          symbol: "NVDAx",
          name: "NVIDIA xStock",
          assetClass: "Tokenized Stock",
          poolAddress: "b",
          dexName: "Raydium CLMM",
          reserveUsd: 2_500_000,
          volume24hUsd: 1_000_000,
          candles: c2,
        },
      ],
      7
    );

    assert.equal(out.correlationMatrix.values[0][0], 1);
    assert.equal(out.correlationMatrix.values[1][1], 1);
    assert.equal(out.correlationMatrix.values[0][1], 1);
    assert.equal(out.correlationMatrix.values[1][0], 1);
  });
});
