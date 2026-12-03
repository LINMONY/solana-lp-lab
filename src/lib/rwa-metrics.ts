import type { OhlcvCandle, RwaAssetMetrics, RwaComparisonResult } from "./types";

export interface RawRwaAssetInput {
  symbol: string;
  name: string;
  assetClass: RwaAssetMetrics["assetClass"];
  poolAddress: string;
  dexName: string;
  reserveUsd: number;
  volume24hUsd: number;
  candles: OhlcvCandle[];
}

function formatDayKey(unixSec: number): string {
  const d = new Date(unixSec * 1000);
  return d.toISOString().slice(0, 10);
}

function formatShortDate(unixSec: number): string {
  const d = new Date(unixSec * 1000);
  const m = d.toLocaleString("en-US", { month: "short", timeZone: "UTC" });
  return `${m} ${d.getUTCDate()}`;
}

function pearsonCorrelation(xs: number[], ys: number[]): number {
  const n = Math.min(xs.length, ys.length);
  if (n < 3) return 0;
  let sumX = 0;
  let sumY = 0;
  for (let i = 0; i < n; i++) {
    sumX += xs[i];
    sumY += ys[i];
  }
  const meanX = sumX / n;
  const meanY = sumY / n;
  let num = 0;
  let denX = 0;
  let denY = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }
  const denom = Math.sqrt(denX * denY);
  return denom > 1e-12 ? num / denom : 0;
}

export function computeRwaComparison(
  inputs: RawRwaAssetInput[],
  days: number
): RwaComparisonResult {
  const returnMaps: Record<string, Map<string, number>> = {};
  const assets: RwaAssetMetrics[] = [];

  for (const item of inputs) {
    const candles = [...item.candles].sort((a, b) => a.timestamp - b.timestamp);
    if (candles.length < 3) continue;

    const firstPrice = candles[0].close;
    const lastPrice = candles[candles.length - 1].close;
    const periodReturnPct = firstPrice > 0 ? ((lastPrice - firstPrice) / firstPrice) * 100 : 0;

    let peak = firstPrice;
    let maxDrawdownPct = 0;
    const dailyReturns: number[] = [];
    const rMap = new Map<string, number>();

    for (let i = 0; i < candles.length; i++) {
      const p = candles[i].close;
      if (p > peak) peak = p;
      const dd = peak > 0 ? ((p - peak) / peak) * 100 : 0;
      if (dd < maxDrawdownPct) maxDrawdownPct = dd;

      if (i > 0 && candles[i - 1].close > 0) {
        const ret = (p - candles[i - 1].close) / candles[i - 1].close;
        dailyReturns.push(ret);
        rMap.set(formatDayKey(candles[i].timestamp), ret);
      }
    }

    returnMaps[item.symbol] = rMap;

    const meanR =
      dailyReturns.length > 0
        ? dailyReturns.reduce((a, b) => a + b, 0) / dailyReturns.length
        : 0;
    const variance =
      dailyReturns.length > 1
        ? dailyReturns.reduce((acc, r) => acc + (r - meanR) ** 2, 0) / (dailyReturns.length - 1)
        : 0;
    const stdDaily = Math.sqrt(variance);
    const annualizedVolPct = stdDaily * Math.sqrt(365) * 100;
    const sharpeRatio = stdDaily > 1e-9 ? (meanR / stdDaily) * Math.sqrt(365) : 0;

    const volToTvlRatio = item.reserveUsd > 0 ? item.volume24hUsd / item.reserveUsd : 0;
    // Higher Volume/TVL per unit of annualized volatility => better LP fee-to-IL risk-adjusted efficiency
    const lpEfficiencyScore =
      annualizedVolPct > 1 ? (volToTvlRatio * 100) / (annualizedVolPct / 10) : volToTvlRatio * 100;

    const normalizedSeries = candles.map((c) => ({
      timestamp: c.timestamp,
      dateLabel: formatShortDate(c.timestamp),
      indexed: firstPrice > 0 ? (c.close / firstPrice) * 100 : 100,
    }));

    assets.push({
      symbol: item.symbol,
      name: item.name,
      assetClass: item.assetClass,
      poolAddress: item.poolAddress,
      dexName: item.dexName,
      currentPriceUsd: lastPrice,
      reserveUsd: item.reserveUsd,
      volume24hUsd: item.volume24hUsd,
      periodReturnPct,
      annualizedVolPct,
      maxDrawdownPct,
      sharpeRatio,
      volToTvlRatio,
      lpEfficiencyScore,
      normalizedSeries,
    });
  }

  const symbols = assets.map((a) => a.symbol);
  const values: number[][] = symbols.map((symA) =>
    symbols.map((symB) => {
      if (symA === symB) return 1;
      const mapA = returnMaps[symA];
      const mapB = returnMaps[symB];
      const xs: number[] = [];
      const ys: number[] = [];
      for (const [day, valA] of mapA.entries()) {
        const valB = mapB.get(day);
        if (valB !== undefined) {
          xs.push(valA);
          ys.push(valB);
        }
      }
      return Number(pearsonCorrelation(xs, ys).toFixed(2));
    })
  );

  return {
    days,
    assets,
    correlationMatrix: { symbols, values },
  };
}
