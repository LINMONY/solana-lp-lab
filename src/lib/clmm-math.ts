import type {
  LpSimulationInput,
  LpSimulationPoint,
  LpSimulationResult,
  OhlcvCandle,
} from "./types";

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function formatShortDate(unixSec: number): string {
  const d = new Date(unixSec * 1000);
  const m = d.toLocaleString("en-US", { month: "short", timeZone: "UTC" });
  const day = d.getUTCDate();
  return `${m} ${day}`;
}

/**
 * Exact Uniswap v3 / Orca Whirlpool / Raydium CLMM virtual liquidity math.
 *
 * Given depositUsd V0 at price P0 within [Pa, Pb]:
 *   x(P) = L * (1/sqrt(clamp(P, Pa, Pb)) - 1/sqrt(Pb))
 *   y(P) = L * (sqrt(clamp(P, Pa, Pb)) - sqrt(Pa))
 *   Value(P) = x(P) * P + y(P)
 *
 * Capital efficiency multiplier vs full-range v2 AMM:
 *   M_cap = L_clmm / L_v2 = (2 * sqrt(P0)) / (2*sqrt(P0) - P0/sqrt(Pb) - sqrt(Pa))
 *   For geometric symmetric range [P0/k, P0*k], M_cap = 1 / (1 - (Pa/Pb)^(1/4)).
 */
export function computeClmmInventory(
  L: number,
  price: number,
  lowerPrice: number,
  upperPrice: number
): { baseAmount: number; quoteAmount: number; valueUsd: number } {
  const sqrtPa = Math.sqrt(lowerPrice);
  const sqrtPb = Math.sqrt(upperPrice);
  const clampedP = clamp(price, lowerPrice, upperPrice);
  const sqrtP = Math.sqrt(clampedP);

  const baseAmount = L * (1 / sqrtP - 1 / sqrtPb);
  const quoteAmount = L * (sqrtP - sqrtPa);
  const valueUsd = baseAmount * price + quoteAmount;
  return { baseAmount, quoteAmount, valueUsd };
}

/**
 * Fraction of a candle's [low, high] price path that lies inside [lowerPrice, upperPrice].
 */
export function computeCandleInRangeRatio(
  low: number,
  high: number,
  lowerPrice: number,
  upperPrice: number
): number {
  const cLow = Math.min(low, high);
  const cHigh = Math.max(low, high);

  if (cHigh <= lowerPrice || cLow >= upperPrice) {
    return 0;
  }
  if (cHigh - cLow < 1e-12) {
    return cLow >= lowerPrice && cLow <= upperPrice ? 1 : 0;
  }
  const overlapLow = Math.max(cLow, lowerPrice);
  const overlapHigh = Math.min(cHigh, upperPrice);
  return clamp((overlapHigh - overlapLow) / (cHigh - cLow), 0, 1);
}

/**
 * Run exact historical CLMM LP simulation on real CoinGecko OHLCV + volume candles.
 * Candles must be ordered chronologically (oldest -> newest); function sorts defensively.
 */
export function simulateClmmPosition(
  rawCandles: OhlcvCandle[],
  input: LpSimulationInput
): LpSimulationResult {
  if (!rawCandles.length) {
    throw new Error("Cannot simulate CLMM position on empty OHLCV series.");
  }

  const candles = [...rawCandles].sort((a, b) => a.timestamp - b.timestamp);
  const depositUsd = Math.max(1, input.depositUsd);
  const initialPrice = candles[0].close > 0 ? candles[0].close : candles[0].open;
  const lowerPrice = Math.max(1e-12, Math.min(input.lowerPrice, input.upperPrice * 0.9999));
  const upperPrice = Math.max(lowerPrice * 1.0001, input.upperPrice);
  const feeRate = Math.max(0, input.feeTierPct) / 100;
  const poolTvlUsd = Math.max(1000, input.poolTvlUsd);
  // Real Solana CLMM pools concentrate a meaningful share of TVL around spot.
  // Assuming ~35% of pool TVL is actively concentrated in an average +/-20% market band
  // gives conservative, realistic fee capture instead of naive full-range overestimates.
  const activeTvlShare = clamp(input.activeTvlShare ?? 0.35, 0.1, 1.0);

  // Solve for virtual liquidity L such that initial USD value at P0 equals depositUsd
  const unitAtP0 = computeClmmInventory(1, initialPrice, lowerPrice, upperPrice);
  const L = unitAtP0.valueUsd > 0 ? depositUsd / unitAtP0.valueUsd : 0;

  const initInv = computeClmmInventory(L, initialPrice, lowerPrice, upperPrice);
  const initialBaseAmount = initInv.baseAmount;
  const initialQuoteAmount = initInv.quoteAmount;
  const initialBaseRatioPct =
    depositUsd > 0 ? ((initialBaseAmount * initialPrice) / depositUsd) * 100 : 0;

  // Theoretical capital efficiency vs full-range Uniswap v2 (L_v2 = V0 / (2*sqrt(P0)))
  const lFullRange = depositUsd / (2 * Math.sqrt(initialPrice));
  const rawEfficiency = lFullRange > 0 ? L / lFullRange : 1;
  const capitalEfficiencyMultiplier = clamp(rawEfficiency, 1, 50);

  // Market baseline average CLMM multiplier (~+/-20% band => ~5.4x over full-range)
  // Effective fee share scales smoothly relative to active pool liquidity.
  const baselinePoolConcentration = 4.5;
  const effectiveActiveTvl = poolTvlUsd * activeTvlShare;
  const relativeConcentrationBoost = clamp(
    capitalEfficiencyMultiplier / baselinePoolConcentration,
    0.25,
    6.0
  );
  // User's share of active fee-earning liquidity when in range
  const userPoolShare =
    (depositUsd * relativeConcentrationBoost) /
    (effectiveActiveTvl + depositUsd * relativeConcentrationBoost);

  let cumulativeFeesUsd = 0;
  let totalInRangeWeight = 0;
  let peakTotalValue = depositUsd;
  let maxDrawdownPct = 0;

  const baseOnlyUnits = depositUsd / initialPrice;
  const series: LpSimulationPoint[] = [];

  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    const price = c.close > 0 ? c.close : initialPrice;
    const inRangeRatio = computeCandleInRangeRatio(c.low, c.high, lowerPrice, upperPrice);
    const inRange = price >= lowerPrice && price <= upperPrice;

    // Candle fee accrues ONLY for the fraction of candle range overlapping [Pa, Pb]
    const candleFeeUsd = i === 0 ? 0 : c.volumeUsd * feeRate * userPoolShare * inRangeRatio;
    cumulativeFeesUsd += candleFeeUsd;
    if (i > 0) {
      totalInRangeWeight += inRangeRatio;
    }

    const inv = computeClmmInventory(L, price, lowerPrice, upperPrice);
    const lpValueWithoutFees = inv.valueUsd;
    const lpTotalValue = lpValueWithoutFees + cumulativeFeesUsd;

    // Exact apples-to-apples HODL of the exact initial token split (x0, y0)
    const hodlValue = initialBaseAmount * price + initialQuoteAmount;
    const baseOnlyHodlValue = baseOnlyUnits * price;

    const impermanentLossUsd = lpValueWithoutFees - hodlValue;
    const impermanentLossPct = hodlValue > 0 ? (impermanentLossUsd / hodlValue) * 100 : 0;

    if (lpTotalValue > peakTotalValue) {
      peakTotalValue = lpTotalValue;
    }
    const dd = peakTotalValue > 0 ? ((lpTotalValue - peakTotalValue) / peakTotalValue) * 100 : 0;
    if (dd < maxDrawdownPct) {
      maxDrawdownPct = dd;
    }

    series.push({
      timestamp: c.timestamp,
      dateLabel: formatShortDate(c.timestamp),
      price,
      lowerPrice,
      upperPrice,
      inRange,
      inRangeRatio,
      lpValueWithoutFees,
      cumulativeFeesUsd,
      lpTotalValue,
      hodlValue,
      baseOnlyHodlValue,
      impermanentLossUsd,
      impermanentLossPct,
      candleFeeUsd,
      volumeUsd: c.volumeUsd,
    });
  }

  const last = series[series.length - 1];
  const spanSeconds = Math.max(
    3600,
    candles[candles.length - 1].timestamp - candles[0].timestamp
  );
  const daysAnalyzed = Math.max(1 / 24, spanSeconds / 86400);
  const timeInRangePct =
    candles.length > 1
      ? (totalInRangeWeight / (candles.length - 1)) * 100
      : last.inRange
      ? 100
      : 0;

  const netPnlUsd = last.lpTotalValue - depositUsd;
  const netPnlPct = (netPnlUsd / depositUsd) * 100;
  const alphaVsHodlUsd = last.lpTotalValue - last.hodlValue;
  const alphaVsHodlPct =
    last.hodlValue > 0 ? (alphaVsHodlUsd / last.hodlValue) * 100 : 0;

  const estimatedFeeAprPct = (cumulativeFeesUsd / depositUsd) * (365 / daysAnalyzed) * 100;
  const netAnnualizedAprPct = (netPnlUsd / depositUsd) * (365 / daysAnalyzed) * 100;

  const dailyFeeRate = cumulativeFeesUsd / daysAnalyzed;
  const absIl = Math.abs(Math.min(0, last.impermanentLossUsd));
  const breakEvenDays =
    absIl < 0.01 ? 0 : dailyFeeRate > 0 ? absIl / dailyFeeRate : null;

  return {
    initialPrice,
    finalPrice: last.price,
    initialBaseAmount,
    initialQuoteAmount,
    initialBaseRatioPct,
    capitalEfficiencyMultiplier,
    effectiveFeeMultiplier: relativeConcentrationBoost,
    timeInRangePct,
    daysAnalyzed,
    finalLpValueWithoutFees: last.lpValueWithoutFees,
    totalFeesEarnedUsd: cumulativeFeesUsd,
    finalLpTotalValue: last.lpTotalValue,
    finalHodlValue: last.hodlValue,
    finalBaseOnlyHodlValue: last.baseOnlyHodlValue,
    netPnlUsd,
    netPnlPct,
    impermanentLossUsd: last.impermanentLossUsd,
    impermanentLossPct: last.impermanentLossPct,
    alphaVsHodlUsd,
    alphaVsHodlPct,
    estimatedFeeAprPct,
    netAnnualizedAprPct,
    maxDrawdownPct,
    breakEvenDays,
    series,
  };
}
