import type {
  BacktestEquityPoint,
  BacktestResult,
  BacktestStrategyConfig,
  BacktestTrade,
  OhlcvCandle,
} from "./types";

function formatShortDate(unixSec: number): string {
  const d = new Date(unixSec * 1000);
  const m = d.toLocaleString("en-US", { month: "short", timeZone: "UTC" });
  return `${m} ${d.getUTCDate()}`;
}

function computeEma(values: number[], period: number): number[] {
  const k = 2 / (period + 1);
  const out: number[] = [];
  let prev = values[0] ?? 0;
  for (let i = 0; i < values.length; i++) {
    prev = i === 0 ? values[i] : values[i] * k + prev * (1 - k);
    out.push(prev);
  }
  return out;
}

function computeRsi(values: number[], period: number): number[] {
  const out = new Array<number>(values.length).fill(50);
  if (values.length <= period) return out;

  let avgGain = 0;
  let avgLoss = 0;
  for (let i = 1; i <= period; i++) {
    const diff = values[i] - values[i - 1];
    if (diff >= 0) avgGain += diff;
    else avgLoss -= diff;
  }
  avgGain /= period;
  avgLoss /= period;
  out[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);

  for (let i = period + 1; i < values.length; i++) {
    const diff = values[i] - values[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    out[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }
  return out;
}

/**
 * Estimate dynamic AMM price-impact slippage in bps based on trade notional vs pool TVL.
 * For constant-product / concentrated liquidity pools, depth scales with pool reserveUsd.
 */
export function estimateDynamicSlippageBps(
  tradeUsd: number,
  poolTvlUsd: number,
  baseSlippageBps: number
): number {
  const safeTvl = Math.max(100, poolTvlUsd);
  // On a constant-product pool with 50/50 reserves (TVL/2 per side), price impact ~ tradeUsd / (TVL/2) = 2 * tradeUsd / TVL.
  // For concentrated liquidity, deeper near spot for big pools, worse for thin dead pools:
  const depthFactor = safeTvl < 25000 ? 1.5 : 0.75;
  const impactBps = (tradeUsd / safeTvl) * 10000 * depthFactor;
  return Math.min(5000, Math.max(0, baseSlippageBps) + impactBps);
}

/**
 * Survivorship-bias-free bar-by-bar DEX strategy backtester with explicit
 * swap fees, dynamic TVL-scaled slippage, and Solana priority fees shown on every trade.
 */
export function runDexBacktest(
  rawCandles: OhlcvCandle[],
  config: BacktestStrategyConfig
): BacktestResult {
  if (rawCandles.length < 5) {
    throw new Error("Need at least 5 historical OHLCV candles to run backtest.");
  }

  const candles = [...rawCandles].sort((a, b) => a.timestamp - b.timestamp);
  const closes = candles.map((c) => c.close);
  const initialCapital = Math.max(10, config.initialCapitalUsd);
  const feeRate = Math.max(0, config.poolFeeBps) / 10000;
  const priorityFee = Math.max(0, config.priorityFeeUsd);

  const rsiPeriod = config.rsiPeriod ?? 14;
  const rsiOversold = config.rsiOversold ?? 32;
  const rsiOverbought = config.rsiOverbought ?? 68;
  const emaFastPeriod = config.emaFast ?? 7;
  const emaSlowPeriod = config.emaSlow ?? 21;
  const breakoutWindow = config.breakoutWindow ?? 14;
  const dcaInterval = Math.max(1, config.dcaIntervalBars ?? Math.max(1, Math.floor(candles.length / 8)));

  const rsi = computeRsi(closes, rsiPeriod);
  const emaFast = computeEma(closes, emaFastPeriod);
  const emaSlow = computeEma(closes, emaSlowPeriod);

  // Net portfolio (with real fees + dynamic slippage + Solana priority fees)
  let netCash = initialCapital;
  let netTokens = 0;
  let entryCostBasisUsd = 0;

  // Gross fantasy portfolio (0 fees, 0 slippage — exposes execution friction clearly)
  let grossCash = initialCapital;
  let grossTokens = 0;

  // DCA tranche size
  const totalDcaSlices = Math.max(1, Math.floor((candles.length - 1) / dcaInterval));
  const dcaSliceUsd = initialCapital / totalDcaSlices;

  let totalFeesUsd = 0;
  let totalSlippageUsd = 0;
  let totalPriorityFeesUsd = 0;
  let slippageBpsSum = 0;

  const trades: BacktestTrade[] = [];
  const series: BacktestEquityPoint[] = [];

  let peakNetEquity = initialCapital;
  let maxDrawdownPct = 0;
  let peakHodlEquity = initialCapital;
  let hodlMaxDrawdownPct = 0;
  let peakPrice = closes[0];
  let poolPeakToTroughDropPct = 0;

  const hodlTokens = initialCapital / closes[0];
  let winningRoundTrips = 0;
  let grossWinSum = 0;
  let grossLossSum = 0;
  let closedRoundTrips = 0;

  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    const price = c.close;

    if (price > peakPrice) peakPrice = price;
    const priceDrop = peakPrice > 0 ? ((price - peakPrice) / peakPrice) * 100 : 0;
    if (priceDrop < poolPeakToTroughDropPct) poolPeakToTroughDropPct = priceDrop;

    let signal: "BUY" | "SELL" | null = null;
    let reason = "";

    if (config.strategy === "dca") {
      if (i % dcaInterval === 0 && netCash > 1) {
        signal = "BUY";
        reason = `Scheduled DCA tranche #${trades.length + 1}`;
      }
    } else if (i >= 2) {
      if (config.strategy === "rsi_mean_reversion" && i >= rsiPeriod) {
        if (netTokens === 0 && rsi[i] <= rsiOversold) {
          signal = "BUY";
          reason = `RSI(${rsiPeriod}) = ${rsi[i].toFixed(1)} <= ${rsiOversold}`;
        } else if (netTokens > 0 && rsi[i] >= rsiOverbought) {
          signal = "SELL";
          reason = `RSI(${rsiPeriod}) = ${rsi[i].toFixed(1)} >= ${rsiOverbought}`;
        }
      } else if (config.strategy === "ema_crossover" && i >= emaSlowPeriod) {
        if (netTokens === 0 && emaFast[i - 1] <= emaSlow[i - 1] && emaFast[i] > emaSlow[i]) {
          signal = "BUY";
          reason = `EMA(${emaFastPeriod}) crossed above EMA(${emaSlowPeriod})`;
        } else if (netTokens > 0 && emaFast[i - 1] >= emaSlow[i - 1] && emaFast[i] < emaSlow[i]) {
          signal = "SELL";
          reason = `EMA(${emaFastPeriod}) crossed below EMA(${emaSlowPeriod})`;
        }
      } else if (config.strategy === "donchian_breakout" && i >= breakoutWindow) {
        let prevHigh = -Infinity;
        let prevLow = Infinity;
        for (let j = i - breakoutWindow; j < i; j++) {
          if (candles[j].high > prevHigh) prevHigh = candles[j].high;
          if (candles[j].low < prevLow) prevLow = candles[j].low;
        }
        if (netTokens === 0 && price > prevHigh) {
          signal = "BUY";
          reason = `Breakout above ${breakoutWindow}-bar high`;
        } else if (netTokens > 0 && price < prevLow) {
          signal = "SELL";
          reason = `Breakdown below ${breakoutWindow}-bar low`;
        }
      }
    }

    if (signal === "BUY" && netCash > priorityFee + 1) {
      const deployNet =
        config.strategy === "dca" ? Math.min(netCash - priorityFee, dcaSliceUsd) : netCash - priorityFee;
      const deployGross =
        config.strategy === "dca" ? Math.min(grossCash, dcaSliceUsd) : grossCash;

      if (deployNet > 1) {
        const slipBps = estimateDynamicSlippageBps(
          deployNet,
          config.poolTvlUsd,
          config.baseSlippageBps
        );
        const slipRate = slipBps / 10000;
        const feeUsd = deployNet * feeRate;
        const netAfterFee = Math.max(0, deployNet - feeUsd);
        const execPrice = price * (1 + slipRate);
        const slippageUsd = netAfterFee - (netAfterFee / (1 + slipRate));
        const boughtTokens = execPrice > 0 ? netAfterFee / execPrice : 0;

        netCash -= deployNet + priorityFee;
        netTokens += boughtTokens;
        entryCostBasisUsd += deployNet + priorityFee;

        // Gross fantasy trade
        if (deployGross > 0 && price > 0) {
          grossTokens += deployGross / price;
          grossCash -= deployGross;
        }

        totalFeesUsd += feeUsd;
        totalSlippageUsd += slippageUsd;
        totalPriorityFeesUsd += priorityFee;
        slippageBpsSum += slipBps;

        trades.push({
          index: trades.length + 1,
          timestamp: c.timestamp,
          dateLabel: formatShortDate(c.timestamp),
          side: "BUY",
          marketPrice: price,
          executedPrice: execPrice,
          tradeUsd: deployNet,
          feeUsd,
          slippageBps: slipBps,
          slippageUsd,
          priorityFeeUsd: priorityFee,
          reason,
        });
      }
    } else if (signal === "SELL" && netTokens > 0) {
      const notionalUsd = netTokens * price;
      const slipBps = estimateDynamicSlippageBps(
        notionalUsd,
        config.poolTvlUsd,
        config.baseSlippageBps
      );
      const slipRate = Math.min(0.95, slipBps / 10000);
      const execPrice = price * (1 - slipRate);
      const proceedsBeforeFee = netTokens * execPrice;
      const slippageUsd = notionalUsd - proceedsBeforeFee;
      const feeUsd = proceedsBeforeFee * feeRate;
      const netProceeds = Math.max(0, proceedsBeforeFee - feeUsd - priorityFee);

      const pnlUsd = netProceeds - entryCostBasisUsd;
      const pnlPct = entryCostBasisUsd > 0 ? (pnlUsd / entryCostBasisUsd) * 100 : 0;

      closedRoundTrips++;
      if (pnlUsd >= 0) {
        winningRoundTrips++;
        grossWinSum += pnlUsd;
      } else {
        grossLossSum += Math.abs(pnlUsd);
      }

      netCash += netProceeds;
      netTokens = 0;
      entryCostBasisUsd = 0;

      // Gross fantasy sell
      if (grossTokens > 0) {
        grossCash += grossTokens * price;
        grossTokens = 0;
      }

      totalFeesUsd += feeUsd;
      totalSlippageUsd += slippageUsd;
      totalPriorityFeesUsd += priorityFee;
      slippageBpsSum += slipBps;

      trades.push({
        index: trades.length + 1,
        timestamp: c.timestamp,
        dateLabel: formatShortDate(c.timestamp),
        side: "SELL",
        marketPrice: price,
        executedPrice: execPrice,
        tradeUsd: notionalUsd,
        feeUsd,
        slippageBps: slipBps,
        slippageUsd,
        priorityFeeUsd: priorityFee,
        reason,
        pnlUsd,
        pnlPct,
      });
    }

    const netEquityUsd = netCash + netTokens * price;
    const grossEquityUsd = grossCash + grossTokens * price;
    const hodlEquityUsd = hodlTokens * price;

    if (netEquityUsd > peakNetEquity) peakNetEquity = netEquityUsd;
    const dd = peakNetEquity > 0 ? ((netEquityUsd - peakNetEquity) / peakNetEquity) * 100 : 0;
    if (dd < maxDrawdownPct) maxDrawdownPct = dd;

    if (hodlEquityUsd > peakHodlEquity) peakHodlEquity = hodlEquityUsd;
    const hdd = peakHodlEquity > 0 ? ((hodlEquityUsd - peakHodlEquity) / peakHodlEquity) * 100 : 0;
    if (hdd < hodlMaxDrawdownPct) hodlMaxDrawdownPct = hdd;

    series.push({
      timestamp: c.timestamp,
      dateLabel: formatShortDate(c.timestamp),
      price,
      netEquityUsd,
      grossEquityUsd,
      hodlEquityUsd,
      drawdownPct: dd,
      signal,
    });
  }

  // Annualized Sharpe ratio computed from bar returns
  const barReturns: number[] = [];
  for (let i = 1; i < series.length; i++) {
    const prev = series[i - 1].netEquityUsd;
    if (prev > 0) barReturns.push((series[i].netEquityUsd - prev) / prev);
  }
  const avgSpanSec =
    candles.length > 1
      ? (candles[candles.length - 1].timestamp - candles[0].timestamp) / (candles.length - 1)
      : 86400;
  const barsPerYear = (365 * 86400) / Math.max(60, avgSpanSec);
  const meanR =
    barReturns.length > 0 ? barReturns.reduce((a, b) => a + b, 0) / barReturns.length : 0;
  const variance =
    barReturns.length > 1
      ? barReturns.reduce((acc, r) => acc + (r - meanR) ** 2, 0) / (barReturns.length - 1)
      : 0;
  const stdR = Math.sqrt(variance);
  const sharpeRatio = stdR > 1e-9 ? (meanR / stdR) * Math.sqrt(barsPerYear) : 0;

  const last = series[series.length - 1];
  const netReturnPct = ((last.netEquityUsd - initialCapital) / initialCapital) * 100;
  const grossReturnPct = ((last.grossEquityUsd - initialCapital) / initialCapital) * 100;
  const hodlReturnPct = ((last.hodlEquityUsd - initialCapital) / initialCapital) * 100;
  const frictionDragUsd = Math.max(0, last.grossEquityUsd - last.netEquityUsd);
  const frictionDragPct = (frictionDragUsd / initialCapital) * 100;
  const avgSlippageBps = trades.length > 0 ? slippageBpsSum / trades.length : config.baseSlippageBps;

  let survivalWarning: string | null = null;
  if (config.poolTvlUsd < 20000 || poolPeakToTroughDropPct < -75) {
    survivalWarning = `Survivorship-Bias Alert: Pool suffered ${poolPeakToTroughDropPct.toFixed(
      1
    )}% drawdown with only $${Math.round(config.poolTvlUsd).toLocaleString("en-US")} live TVL (avg slippage ${avgSlippageBps.toFixed(
      0
    )} bps).`;
  }

  return {
    initialCapitalUsd: initialCapital,
    finalNetEquityUsd: last.netEquityUsd,
    finalGrossEquityUsd: last.grossEquityUsd,
    finalHodlEquityUsd: last.hodlEquityUsd,
    netReturnPct,
    grossReturnPct,
    hodlReturnPct,
    frictionDragUsd,
    frictionDragPct,
    totalFeesUsd,
    totalSlippageUsd,
    totalPriorityFeesUsd,
    avgSlippageBps,
    maxDrawdownPct,
    hodlMaxDrawdownPct,
    sharpeRatio,
    tradeCount: trades.length,
    closedRoundTrips,
    winRatePct: closedRoundTrips > 0 ? (winningRoundTrips / closedRoundTrips) * 100 : 0,
    profitFactor:
      closedRoundTrips === 0
        ? null
        : grossLossSum > 0
        ? grossWinSum / grossLossSum
        : grossWinSum > 0
        ? 99
        : 0,
    poolPeakToTroughDropPct,
    survivalWarning,
    trades,
    series,
  };
}
