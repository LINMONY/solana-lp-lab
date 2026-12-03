"use client";

import { useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AlertTriangle, Loader2 } from "lucide-react";
import { WindowSelector } from "@/components/WindowSelector";
import { runDexBacktest } from "@/lib/backtester";
import {
  computeNiceTicks,
  formatExactUsd,
  formatPct,
  formatPrice,
  formatUsd,
} from "@/lib/format";
import type { BacktestStrategyType, OhlcvCandle, PoolSummary } from "@/lib/types";

interface BacktesterTabProps {
  pool: PoolSummary | null;
  candles: OhlcvCandle[];
  loadingPool: boolean;
  timeframeDays: number;
  onTimeframeChange: (days: number) => void;
  longTailPools: PoolSummary[];
  onSelectPool: (pool: PoolSummary) => void;
}

const STRATEGIES: { id: BacktestStrategyType; label: string; desc: string }[] = [
  {
    id: "rsi_mean_reversion",
    label: "RSI mean-reversion",
    desc: "Buy oversold dips, exit on overbought rebounds",
  },
  {
    id: "ema_crossover",
    label: "EMA trend cross",
    desc: "Enter when fast EMA crosses above slow EMA",
  },
  {
    id: "donchian_breakout",
    label: "Donchian breakout",
    desc: "Enter above N-bar high, exit below N-bar low",
  },
  {
    id: "dca",
    label: "Systematic DCA",
    desc: "Deploy capital in fixed periodic tranches",
  },
];

function parseDecimalInput(raw: string, fallback: number, min: number, max: number): number {
  const normalized = raw.replace(",", ".").trim();
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

export function BacktesterTab({
  pool,
  candles,
  loadingPool,
  timeframeDays,
  onTimeframeChange,
  longTailPools,
  onSelectPool,
}: BacktesterTabProps) {
  const [strategy, setStrategy] = useState<BacktestStrategyType>("rsi_mean_reversion");
  const [capitalUsd, setCapitalUsd] = useState(5000);
  const [feeInput, setFeeInput] = useState("25");
  const [slipInput, setSlipInput] = useState("20");
  const [gasInput, setGasInput] = useState("0.01");

  const [rsiOversold, setRsiOversold] = useState(34);
  const [rsiOverbought, setRsiOverbought] = useState(66);
  const [emaFast, setEmaFast] = useState(7);
  const [emaSlow, setEmaSlow] = useState(21);
  const [breakoutWindow, setBreakoutWindow] = useState(12);

  const poolFeeBps = parseDecimalInput(feeInput, 25, 0, 500);
  const baseSlippageBps = parseDecimalInput(slipInput, 20, 0, 500);
  const priorityFeeUsd = parseDecimalInput(gasInput, 0.01, 0, 5);

  const result = useMemo(() => {
    if (!pool || candles.length < 6) return null;
    try {
      return runDexBacktest(candles, {
        strategy,
        initialCapitalUsd: capitalUsd,
        poolFeeBps,
        baseSlippageBps,
        priorityFeeUsd,
        poolTvlUsd: Math.max(200, pool.reserveUsd),
        rsiPeriod: 14,
        rsiOversold,
        rsiOverbought,
        emaFast,
        emaSlow,
        breakoutWindow,
      });
    } catch {
      return null;
    }
  }, [
    pool,
    candles,
    strategy,
    capitalUsd,
    poolFeeBps,
    baseSlippageBps,
    priorityFeeUsd,
    rsiOversold,
    rsiOverbought,
    emaFast,
    emaSlow,
    breakoutWindow,
  ]);

  const equityAxis = useMemo(() => {
    if (!result) return { domain: [0, 5000] as [number, number], ticks: [0, 2500, 5000] };
    const vals = result.series.flatMap((p) => [
      p.netEquityUsd,
      p.grossEquityUsd,
      p.hodlEquityUsd,
    ]);
    return computeNiceTicks(Math.min(...vals), Math.max(...vals), 5);
  }, [result]);

  if (loadingPool && !result) {
    return (
      <div className="flex h-96 items-center justify-center p-8">
        <div className="flex items-center gap-2.5 text-sm text-[var(--ink-secondary)]">
          <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-signal)]" />
          Running backtest with pool fees and slippage...
        </div>
      </div>
    );
  }

  return (
    <div className="divide-y divide-[var(--rule-subtle)]">
      {/* Header + Thin-Pool Selector */}
      <div className="px-5 py-4 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-baseline gap-3">
            <h1 className="font-serif-display text-2xl font-semibold text-[var(--ink-primary)] sm:text-3xl">
              {pool ? `${pool.name} — Strategy Backtest` : "Strategy Backtest"}
            </h1>
            {pool && (
              <span className="font-mono-num text-xs text-[var(--ink-secondary)]">
                Live TVL {formatUsd(pool.reserveUsd, true)}
              </span>
            )}
          </div>

          <WindowSelector value={timeframeDays} onChange={onTimeframeChange} />
        </div>

        {/* One-Click Thin / Declining Pools from CoinGecko */}
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[var(--rule-subtle)] pt-3">
          <span className="text-xs font-semibold text-[var(--ink-secondary)]">
            Thin-liquidity pools (&gt;30d old):
          </span>
          {longTailPools.slice(0, 6).map((lp) => {
            const active = pool?.address === lp.address;
            return (
              <button
                key={lp.address}
                onClick={() => onSelectPool(lp)}
                className={`btn-tactile rounded-lg border px-2.5 py-1 text-xs ${
                  active
                    ? "border-[var(--ink-primary)] bg-[var(--ink-primary)] font-semibold text-[var(--bg-surface)]"
                    : "border-[var(--rule-subtle)] bg-[var(--bg-surface)] text-[var(--ink-primary)] hover:border-[var(--rule-medium)] hover:bg-[var(--bg-canvas)]"
                }`}
              >
                <span>{lp.name}</span>
                <span className="font-mono-num ml-1.5 opacity-80">
                  {formatUsd(lp.reserveUsd, true)}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Thin-Pool Risk Warning */}
      {result?.survivalWarning && (
        <div className="flex items-start gap-2.5 bg-[var(--semantic-loss-soft)] px-5 py-3 text-xs text-[var(--semantic-loss)] sm:px-6">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{result.survivalWarning}</span>
        </div>
      )}

      {/* Hierarchical Summary Strip */}
      {result && (
        <div className="grid grid-cols-2 divide-x divide-y divide-[var(--rule-subtle)] bg-[var(--bg-inset)] sm:grid-cols-3 xl:grid-cols-12 xl:divide-y-0">
          <div className="bg-[var(--bg-surface)] px-5 py-4 sm:col-span-3 xl:col-span-3">
            <div className="text-xs font-medium text-[var(--ink-muted)]">Net return (after costs)</div>
            <div
              className={`font-mono-num mt-1 text-2xl font-semibold ${
                result.netReturnPct >= 0
                  ? "text-[var(--semantic-profit)]"
                  : "text-[var(--semantic-loss)]"
              }`}
            >
              {formatPct(result.netReturnPct)}
            </div>
            <div className="font-mono-num mt-1 text-xs text-[var(--ink-secondary)]">
              End equity {formatExactUsd(result.finalNetEquityUsd)}
            </div>
          </div>

          <div className="px-4 py-4 xl:col-span-2">
            <div className="text-xs text-[var(--ink-muted)]">Execution drag</div>
            <div className="font-mono-num mt-1 text-lg font-semibold text-[var(--semantic-loss)]">
              -{formatExactUsd(result.frictionDragUsd)}
            </div>
            <div className="font-mono-num mt-0.5 text-xs text-[var(--ink-secondary)]">
              Avg slip {result.avgSlippageBps.toFixed(0)} bps
            </div>
          </div>

          <div className="px-4 py-4 xl:col-span-2">
            <div className="text-xs text-[var(--ink-muted)]">Before costs</div>
            <div className="font-mono-num mt-1 text-lg font-semibold text-[var(--semantic-warn)]">
              {formatPct(result.grossReturnPct)}
            </div>
            <div className="font-mono-num mt-0.5 text-xs text-[var(--ink-secondary)]">
              0-fee paper result
            </div>
          </div>

          <div className="px-4 py-4 xl:col-span-2">
            <div className="text-xs text-[var(--ink-muted)]">Buy &amp; hold</div>
            <div
              className={`font-mono-num mt-1 text-lg font-semibold ${
                result.hodlReturnPct >= 0
                  ? "text-[var(--accent-signal)]"
                  : "text-[var(--semantic-loss)]"
              }`}
            >
              {formatPct(result.hodlReturnPct)}
            </div>
            <div className="font-mono-num mt-0.5 text-xs text-[var(--ink-secondary)]">
              Max DD {result.maxDrawdownPct.toFixed(1)}%
            </div>
          </div>

          <div className="px-4 py-4 xl:col-span-3">
            <div className="flex items-center justify-between text-xs text-[var(--ink-muted)]">
              <span>Closed trades</span>
              <span>Sharpe</span>
            </div>
            <div className="mt-1 flex items-baseline justify-between">
              <span className="font-mono-num text-lg font-semibold text-[var(--ink-primary)]">
                {result.closedRoundTrips > 0
                  ? `${result.winRatePct.toFixed(0)}% win`
                  : `${result.tradeCount} fills`}
              </span>
              <span className="font-mono-num text-lg font-semibold text-[var(--ink-primary)]">
                {result.sharpeRatio.toFixed(2)}
              </span>
            </div>
            <div className="font-mono-num mt-0.5 flex items-center justify-between text-xs text-[var(--ink-secondary)]">
              <span>
                {result.tradeCount} orders ({result.closedRoundTrips} closed)
              </span>
              <span>
                PF:{" "}
                {result.profitFactor === null
                  ? "—"
                  : result.profitFactor >= 99
                  ? "∞"
                  : result.profitFactor.toFixed(2)}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Main Split */}
      <div className="grid grid-cols-1 divide-y divide-[var(--rule-subtle)] xl:grid-cols-12 xl:divide-x xl:divide-y-0">
        {/* Left Controls */}
        <div className="space-y-4 bg-[var(--bg-inset)] p-5 xl:col-span-4">
          <div>
            <h2 className="text-xs font-semibold text-[var(--ink-primary)]">Strategy</h2>
            <div className="mt-2 space-y-1.5">
              {STRATEGIES.map((s) => {
                const active = strategy === s.id;
                return (
                  <button
                    key={s.id}
                    onClick={() => setStrategy(s.id)}
                    className={`btn-tactile flex w-full items-start gap-2.5 rounded-lg border px-3 py-2.5 text-left ${
                      active ? "border-[var(--accent-signal)]/40 bg-[var(--bg-surface)] shadow-[0_1px_2px_rgba(17,22,29,0.06)]" : "border-[var(--rule-subtle)] bg-[var(--bg-surface)]/70 hover:bg-[var(--bg-surface)]"
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full border-2 ${
                        active
                          ? "border-[var(--accent-signal)] bg-[var(--accent-signal)]"
                          : "border-[var(--rule-medium)]"
                      }`}
                    />
                    <div>
                      <div className="text-xs font-semibold text-[var(--ink-primary)]">
                        {s.label}
                      </div>
                      <div className="text-xs text-[var(--ink-secondary)]">{s.desc}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {strategy === "rsi_mean_reversion" && (
            <div className="grid grid-cols-2 gap-3 border-t border-[var(--rule-subtle)] pt-3">
              <div>
                <label className="text-xs text-[var(--ink-secondary)]">
                  Buy RSI &le;{" "}
                  <strong className="font-mono-num text-[var(--ink-primary)]">{rsiOversold}</strong>
                </label>
                <input
                  type="range"
                  min={15}
                  max={48}
                  value={rsiOversold}
                  onChange={(e) => setRsiOversold(Number(e.target.value))}
                  className="mt-1 w-full"
                />
              </div>
              <div>
                <label className="text-xs text-[var(--ink-secondary)]">
                  Sell RSI &ge;{" "}
                  <strong className="font-mono-num text-[var(--ink-primary)]">
                    {rsiOverbought}
                  </strong>
                </label>
                <input
                  type="range"
                  min={52}
                  max={85}
                  value={rsiOverbought}
                  onChange={(e) => setRsiOverbought(Number(e.target.value))}
                  className="mt-1 w-full"
                />
              </div>
            </div>
          )}

          {strategy === "ema_crossover" && (
            <div className="grid grid-cols-2 gap-3 border-t border-[var(--rule-subtle)] pt-3">
              <div>
                <label className="text-xs text-[var(--ink-secondary)]">
                  Fast EMA:{" "}
                  <strong className="font-mono-num text-[var(--ink-primary)]">{emaFast}</strong>
                </label>
                <input
                  type="range"
                  min={3}
                  max={15}
                  value={emaFast}
                  onChange={(e) => setEmaFast(Number(e.target.value))}
                  className="mt-1 w-full"
                />
              </div>
              <div>
                <label className="text-xs text-[var(--ink-secondary)]">
                  Slow EMA:{" "}
                  <strong className="font-mono-num text-[var(--ink-primary)]">{emaSlow}</strong>
                </label>
                <input
                  type="range"
                  min={10}
                  max={50}
                  value={emaSlow}
                  onChange={(e) => setEmaSlow(Math.max(emaFast + 2, Number(e.target.value)))}
                  className="mt-1 w-full"
                />
              </div>
            </div>
          )}

          {strategy === "donchian_breakout" && (
            <div className="border-t border-[var(--rule-subtle)] pt-3">
              <label className="text-xs text-[var(--ink-secondary)]">
                Channel window:{" "}
                <strong className="font-mono-num text-[var(--ink-primary)]">
                  {breakoutWindow} bars
                </strong>
              </label>
              <input
                type="range"
                min={5}
                max={30}
                value={breakoutWindow}
                onChange={(e) => setBreakoutWindow(Number(e.target.value))}
                className="mt-1 w-full"
              />
            </div>
          )}

          <div className="space-y-3 border-t border-[var(--rule-subtle)] pt-3">
            <h3 className="text-xs font-semibold text-[var(--ink-primary)]">Execution costs</h3>
            <div>
              <div className="flex justify-between text-xs">
                <span className="text-[var(--ink-secondary)]">Capital</span>
                <span className="font-mono-num font-semibold text-[var(--ink-primary)]">
                  {formatUsd(capitalUsd)}
                </span>
              </div>
              <input
                type="range"
                min={500}
                max={50000}
                step={500}
                value={capitalUsd}
                onChange={(e) => setCapitalUsd(Number(e.target.value))}
                className="mt-1 w-full"
              />
            </div>

            <div className="grid grid-cols-3 gap-2 text-xs">
              <div>
                <label htmlFor="bt-fee" className="text-xs text-[var(--ink-secondary)]">
                  Fee (bps)
                </label>
                <input
                  id="bt-fee"
                  type="text"
                  inputMode="decimal"
                  value={feeInput}
                  onChange={(e) => setFeeInput(e.target.value)}
                  className="font-mono-num mt-1 w-full rounded-lg border border-[var(--rule-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--ink-primary)]"
                />
              </div>
              <div>
                <label htmlFor="bt-slip" className="text-xs text-[var(--ink-secondary)]">
                  Base slip
                </label>
                <input
                  id="bt-slip"
                  type="text"
                  inputMode="decimal"
                  value={slipInput}
                  onChange={(e) => setSlipInput(e.target.value)}
                  className="font-mono-num mt-1 w-full rounded-lg border border-[var(--rule-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--ink-primary)]"
                />
              </div>
              <div>
                <label htmlFor="bt-gas" className="text-xs text-[var(--ink-secondary)]">
                  Gas ($/tx)
                </label>
                <input
                  id="bt-gas"
                  type="text"
                  inputMode="decimal"
                  value={gasInput}
                  onChange={(e) => setGasInput(e.target.value)}
                  className="font-mono-num mt-1 w-full rounded-lg border border-[var(--rule-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--ink-primary)]"
                />
              </div>
            </div>

            <p className="text-xs text-[var(--ink-muted)]">
              Price impact scales automatically with order size relative to pool TVL.
            </p>
          </div>
        </div>

        {/* Right Charts */}
        <div className="divide-y divide-[var(--rule-subtle)] xl:col-span-8">
          {!result ? (
            <div className="p-10 text-center text-sm text-[var(--ink-secondary)]">
              Not enough historical bars for this pool. Select another pool or window.
            </div>
          ) : (
            <>
              <div className="p-5 sm:p-6">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-serif-display text-lg font-semibold text-[var(--ink-primary)]">
                    Equity curve: net vs before costs
                  </h2>
                  <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--ink-secondary)]">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-[2.5px] w-4 bg-[#0f6248]" aria-hidden="true" />
                      Net equity
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        className="h-0 w-4 border-t-2 border-dashed border-[#9a6700]"
                        aria-hidden="true"
                      />
                      Before costs
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-[2px] w-4 bg-[#1d4e89]" aria-hidden="true" />
                      Buy &amp; hold
                    </span>
                  </div>
                </div>

                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={result.series} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="2 3" stroke="#dce2ea" vertical={false} />
                      <XAxis
                        dataKey="dateLabel"
                        tick={{ fill: "#4e5866", fontSize: 12 }}
                        axisLine={{ stroke: "#cfd6df" }}
                        tickLine={false}
                        minTickGap={28}
                      />
                      <YAxis
                        tick={{ fill: "#4e5866", fontSize: 12 }}
                        axisLine={false}
                        tickLine={false}
                        domain={equityAxis.domain}
                        ticks={equityAxis.ticks}
                        tickFormatter={(v) => formatUsd(Number(v), true)}
                        width={60}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "#ffffff",
                          borderColor: "#11161d",
                          borderRadius: "8px",
                          fontSize: "12px",
                          color: "#11161d",
                        }}
                        formatter={(val: unknown, name: string) => [
                          formatExactUsd(Number(val)),
                          name,
                        ]}
                      />
                      <Line
                        type="monotone"
                        dataKey="netEquityUsd"
                        name="Net equity"
                        stroke="#0f6248"
                        strokeWidth={2.3}
                        dot={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="grossEquityUsd"
                        name="Before costs"
                        stroke="#9a6700"
                        strokeWidth={1.7}
                        strokeDasharray="4 3"
                        dot={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="hodlEquityUsd"
                        name="Buy & hold"
                        stroke="#1d4e89"
                        strokeWidth={1.6}
                        dot={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="p-5 sm:p-6">
                <h2 className="font-serif-display mb-2 text-base font-semibold text-[var(--ink-primary)]">
                  Drawdown (%)
                </h2>
                <div className="h-32 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={result.series} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="2 3" stroke="#dce2ea" vertical={false} />
                      <XAxis
                        dataKey="dateLabel"
                        tick={{ fill: "#4e5866", fontSize: 12 }}
                        axisLine={{ stroke: "#cfd6df" }}
                        tickLine={false}
                        minTickGap={30}
                      />
                      <YAxis
                        tick={{ fill: "#4e5866", fontSize: 12 }}
                        axisLine={false}
                        tickLine={false}
                        tickFormatter={(v) => `${Number(v).toFixed(0)}%`}
                        width={48}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "#ffffff",
                          borderColor: "#11161d",
                          borderRadius: "8px",
                          fontSize: "12px",
                          color: "#11161d",
                        }}
                        formatter={(val: unknown) => [`${Number(val).toFixed(2)}%`, "Drawdown"]}
                      />
                      <Area
                        type="monotone"
                        dataKey="drawdownPct"
                        stroke="#b31d28"
                        fill="#b31d28"
                        fillOpacity={0.14}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Trade Log */}
      {result && (
        <div className="p-5 sm:p-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3">
            <h2 className="font-serif-display text-lg font-semibold text-[var(--ink-primary)]">
              Trade log
            </h2>
            <span className="font-mono-num text-xs text-[var(--ink-secondary)]">
              Fees {formatExactUsd(result.totalFeesUsd)} · Slippage{" "}
              {formatExactUsd(result.totalSlippageUsd)} · Gas{" "}
              {formatExactUsd(result.totalPriorityFeesUsd)}
            </span>
          </div>

          {result.trades.length === 0 ? (
            <p className="border-t border-[var(--rule-subtle)] py-6 text-center text-xs text-[var(--ink-muted)]">
              No triggers fired in this window. Adjust strategy parameters or try EMA trend cross.
            </p>
          ) : (
            <div className="max-h-64 overflow-auto">
              <table className="w-full border-t border-[var(--rule-subtle)] text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--rule-subtle)] bg-[var(--bg-rail)] text-[var(--ink-secondary)]">
                    <th className="px-2.5 py-2 font-semibold">#</th>
                    <th className="px-2.5 py-2 font-semibold">Date</th>
                    <th className="px-2.5 py-2 font-semibold">Side</th>
                    <th className="px-2.5 py-2 text-right font-semibold">Market px</th>
                    <th className="px-2.5 py-2 text-right font-semibold">Exec px</th>
                    <th className="px-2.5 py-2 text-right font-semibold">Slip (bps)</th>
                    <th className="px-2.5 py-2 text-right font-semibold">Total cost</th>
                    <th className="px-2.5 py-2 text-right font-semibold">Realized PnL</th>
                    <th className="px-2.5 py-2 font-semibold">Signal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--rule-subtle)]">
                  {result.trades.map((t) => (
                    <tr key={t.index} className="hover:bg-[var(--bg-inset)]">
                      <td className="font-mono-num px-2.5 py-2 text-[var(--ink-muted)]">
                        {t.index}
                      </td>
                      <td className="font-mono-num px-2.5 py-2 text-[var(--ink-secondary)]">
                        {t.dateLabel}
                      </td>
                      <td className="px-2.5 py-2">
                        <span
                          className={`rounded-md px-2 py-0.5 text-xs font-semibold ${
                            t.side === "BUY"
                              ? "bg-[var(--semantic-profit-soft)] text-[var(--semantic-profit)]"
                              : "bg-[var(--semantic-loss-soft)] text-[var(--semantic-loss)]"
                          }`}
                        >
                          {t.side}
                        </span>
                      </td>
                      <td className="font-mono-num px-2.5 py-2 text-right text-[var(--ink-secondary)]">
                        {formatPrice(t.marketPrice)}
                      </td>
                      <td className="font-mono-num px-2.5 py-2 text-right font-medium text-[var(--ink-primary)]">
                        {formatPrice(t.executedPrice)}
                      </td>
                      <td className="font-mono-num px-2.5 py-2 text-right text-[var(--ink-primary)]">
                        {t.slippageBps.toFixed(0)}
                      </td>
                      <td className="font-mono-num px-2.5 py-2 text-right text-[var(--semantic-loss)]">
                        -{formatExactUsd(t.feeUsd + t.slippageUsd + t.priorityFeeUsd)}
                      </td>
                      <td
                        className={`font-mono-num px-2.5 py-2 text-right font-semibold ${
                          t.pnlUsd === undefined
                            ? "text-[var(--ink-muted)]"
                            : t.pnlUsd >= 0
                            ? "text-[var(--semantic-profit)]"
                            : "text-[var(--semantic-loss)]"
                        }`}
                      >
                        {t.pnlUsd === undefined
                          ? "—"
                          : `${formatExactUsd(t.pnlUsd)} (${formatPct(t.pnlPct ?? 0)})`}
                      </td>
                      <td className="px-2.5 py-2 text-[var(--ink-secondary)]">{t.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
