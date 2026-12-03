"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  LineChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ArrowDownRight, ArrowUpRight, ExternalLink, Loader2 } from "lucide-react";
import { WindowSelector } from "@/components/WindowSelector";
import { simulateClmmPosition } from "@/lib/clmm-math";
import {
  computeNiceTicks,
  formatExactUsd,
  formatPct,
  formatPrice,
  formatUsd,
  getDexAppUrl,
  getSolscanUrl,
} from "@/lib/format";
import type { OhlcvCandle, PoolSummary, PoolTrade, WalletSummary } from "@/lib/types";

interface LpPlannerTabProps {
  pool: PoolSummary | null;
  candles: OhlcvCandle[];
  trades: PoolTrade[];
  loadingPool: boolean;
  timeframeDays: number;
  onTimeframeChange: (days: number) => void;
  depositUsd: number;
  onDepositChange: (usd: number) => void;
  wallet: WalletSummary | null;
  onSelectPoolAddress: (pool: PoolSummary) => void;
}

interface CompareRow {
  pool: PoolSummary;
  sim: {
    netPnlUsd: number;
    netPnlPct: number;
    totalFeesEarnedUsd: number;
    impermanentLossUsd: number;
    alphaVsHodlUsd: number;
    estimatedFeeAprPct: number;
    timeInRangePct: number;
    maxDrawdownPct: number;
    finalLpTotalValue: number;
  } | null;
}

export function LpPlannerTab({
  pool,
  candles,
  trades,
  loadingPool,
  timeframeDays,
  onTimeframeChange,
  depositUsd,
  onDepositChange,
  wallet,
  onSelectPoolAddress,
}: LpPlannerTabProps) {
  const [rangePct, setRangePct] = useState(15);
  const [feeTierPct, setFeeTierPct] = useState(pool?.estimatedFeeTierPct ?? 0.04);
  const [activeTvlShare, setActiveTvlShare] = useState(0.35);

  const [compareRows, setCompareRows] = useState<CompareRow[]>([]);
  const [loadingCompare, setLoadingCompare] = useState(false);

  useEffect(() => {
    if (pool) {
      setFeeTierPct(pool.estimatedFeeTierPct);
    }
  }, [pool]);

  useEffect(() => {
    let cancelled = false;
    setLoadingCompare(true);
    fetch(
      `/api/compare?depositUsd=${encodeURIComponent(depositUsd)}&rangePct=${encodeURIComponent(
        rangePct
      )}&days=${encodeURIComponent(timeframeDays)}`
    )
      .then((r) => r.json())
      .then((d) => {
        if (!cancelled && Array.isArray(d.comparisons)) {
          setCompareRows(d.comparisons);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingCompare(false);
      });
    return () => {
      cancelled = true;
    };
  }, [depositUsd, rangePct, timeframeDays]);

  const initialPrice = candles.length > 0 ? candles[0].close : pool?.basePriceUsd ?? 1;
  const lowerPrice = Math.max(1e-12, initialPrice * (1 - rangePct / 100));
  const upperPrice = initialPrice * (1 + rangePct / 100);

  const sim = useMemo(() => {
    if (!candles.length || !pool) return null;
    try {
      return simulateClmmPosition(candles, {
        depositUsd,
        lowerPrice,
        upperPrice,
        feeTierPct,
        poolTvlUsd: Math.max(1000, pool.reserveUsd),
        activeTvlShare,
      });
    } catch {
      return null;
    }
  }, [candles, pool, depositUsd, lowerPrice, upperPrice, feeTierPct, activeTvlShare]);

  const equityAxis = useMemo(() => {
    if (!sim) return { domain: [0, 10000] as [number, number], ticks: [0, 5000, 10000] };
    const vals = sim.series.flatMap((p) => [p.lpTotalValue, p.hodlValue, p.lpValueWithoutFees]);
    return computeNiceTicks(Math.min(...vals), Math.max(...vals), 5);
  }, [sim]);

  const priceAxis = useMemo(() => {
    if (!sim) return { domain: [0, 100] as [number, number], ticks: [0, 50, 100] };
    const vals = sim.series.map((p) => p.price);
    const lo = Math.min(...vals, lowerPrice);
    const hi = Math.max(...vals, upperPrice);
    return computeNiceTicks(lo, hi, 5);
  }, [sim, lowerPrice, upperPrice]);

  if (loadingPool && !sim) {
    return (
      <div className="flex h-96 items-center justify-center p-8">
        <div className="flex items-center gap-2.5 text-sm text-[var(--ink-secondary)]">
          <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-signal)]" />
          Loading historical pool data...
        </div>
      </div>
    );
  }

  if (!pool || !sim) {
    return (
      <div className="p-10 text-center text-sm text-[var(--ink-secondary)]">
        Select a pool on the left to simulate concentrated liquidity fees and impermanent loss.
      </div>
    );
  }

  const outOfRangeNow = sim.finalPrice < lowerPrice || sim.finalPrice > upperPrice;

  const rulerMin = Math.min(lowerPrice, sim.finalPrice) * 0.92;
  const rulerMax = Math.max(upperPrice, sim.finalPrice) * 1.08;
  const rulerSpan = Math.max(1e-9, rulerMax - rulerMin);
  const pctPos = (v: number) => Math.max(0, Math.min(100, ((v - rulerMin) / rulerSpan) * 100));
  const bandLeft = pctPos(lowerPrice);
  const bandWidth = Math.max(2, pctPos(upperPrice) - bandLeft);
  const spotPos = pctPos(sim.finalPrice);
  const entryPos = pctPos(sim.initialPrice);

  const volToTvl =
    pool.reserveUsd > 0 ? `${((pool.volume24hUsd / pool.reserveUsd) * 100).toFixed(1)}%` : "—";

  return (
    <div className="divide-y divide-[var(--rule-subtle)]">
      {/* Instrument Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 sm:px-6">
        <div className="flex flex-wrap items-baseline gap-3">
          <h1 className="font-serif-display text-2xl font-semibold text-[var(--ink-primary)] sm:text-3xl">
            {pool.name}
          </h1>
          <span className="rounded-md border border-[var(--rule-subtle)] bg-[var(--bg-canvas)] px-2.5 py-0.5 text-xs font-medium text-[var(--ink-secondary)]">
            {pool.dexName}
          </span>
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
              outOfRangeNow
                ? "bg-[var(--semantic-loss-soft)] text-[var(--semantic-loss)]"
                : "bg-[var(--semantic-profit-soft)] text-[var(--semantic-profit)]"
            }`}
          >
            {outOfRangeNow ? "Out of range" : "In range"}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-5">
          <dl className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs">
            <div>
              <dt className="text-[var(--ink-muted)]">Spot</dt>
              <dd className="font-mono-num text-sm font-semibold text-[var(--ink-primary)]">
                {formatPrice(sim.finalPrice)}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--ink-muted)]">TVL</dt>
              <dd className="font-mono-num text-sm font-semibold text-[var(--ink-primary)]">
                {formatUsd(pool.reserveUsd, true)}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--ink-muted)]">24h vol</dt>
              <dd className="font-mono-num text-sm font-semibold text-[var(--ink-primary)]">
                {formatUsd(pool.volume24hUsd, true)}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--ink-muted)]">Vol / TVL</dt>
              <dd className="font-mono-num text-sm font-semibold text-[var(--semantic-profit)]">
                {volToTvl}
              </dd>
            </div>
          </dl>

          <WindowSelector value={timeframeDays} onChange={onTimeframeChange} />
        </div>
      </div>

      {/* Hierarchical Summary Strip (Lead Net Value + 5 Supporting Metrics) */}
      <div className="grid grid-cols-2 divide-x divide-y divide-[var(--rule-subtle)] bg-[var(--bg-inset)] sm:grid-cols-3 xl:grid-cols-12 xl:divide-y-0">
        <div className="bg-[var(--bg-surface)] px-5 py-4 sm:col-span-3 xl:col-span-3">
          <div className="text-xs font-medium text-[var(--ink-muted)]">Net LP value</div>
          <div className="font-mono-num mt-1 text-2xl font-semibold text-[var(--ink-primary)]">
            {formatExactUsd(sim.finalLpTotalValue)}
          </div>
          <div
            className={`font-mono-num mt-1 flex items-center gap-0.5 text-xs font-semibold ${
              sim.netPnlUsd >= 0 ? "text-[var(--semantic-profit)]" : "text-[var(--semantic-loss)]"
            }`}
          >
            {sim.netPnlUsd >= 0 ? (
              <ArrowUpRight className="h-3.5 w-3.5" />
            ) : (
              <ArrowDownRight className="h-3.5 w-3.5" />
            )}
            {formatExactUsd(sim.netPnlUsd)} ({formatPct(sim.netPnlPct)}) over{" "}
            {sim.daysAnalyzed.toFixed(0)}d
          </div>
        </div>

        <div className="px-4 py-4 xl:col-span-2">
          <div className="text-xs text-[var(--ink-muted)]">Fees earned</div>
          <div className="font-mono-num mt-1 text-lg font-semibold text-[var(--semantic-profit)]">
            +{formatExactUsd(sim.totalFeesEarnedUsd)}
          </div>
          <div className="font-mono-num mt-0.5 text-xs text-[var(--ink-secondary)]">
            {sim.estimatedFeeAprPct.toFixed(1)}% Fee APR
          </div>
        </div>

        <div className="px-4 py-4 xl:col-span-2">
          <div className="text-xs text-[var(--ink-muted)]">Impermanent loss</div>
          <div className="font-mono-num mt-1 text-lg font-semibold text-[var(--semantic-loss)]">
            {formatExactUsd(sim.impermanentLossUsd)}
          </div>
          <div className="font-mono-num mt-0.5 text-xs text-[var(--ink-secondary)]">
            {formatPct(sim.impermanentLossPct)} vs HODL
          </div>
        </div>

        <div className="px-4 py-4 xl:col-span-2">
          <div className="text-xs text-[var(--ink-muted)]">Alpha vs HODL</div>
          <div
            className={`font-mono-num mt-1 text-lg font-semibold ${
              sim.alphaVsHodlUsd >= 0
                ? "text-[var(--semantic-profit)]"
                : "text-[var(--semantic-loss)]"
            }`}
          >
            {sim.alphaVsHodlUsd >= 0 ? "+" : ""}
            {formatExactUsd(sim.alphaVsHodlUsd)}
          </div>
          <div className="font-mono-num mt-0.5 text-xs text-[var(--ink-secondary)]">
            {formatPct(sim.alphaVsHodlPct)} relative
          </div>
        </div>

        <div className="px-4 py-4 xl:col-span-3">
          <div className="flex items-center justify-between text-xs text-[var(--ink-muted)]">
            <span>Time in range</span>
            <span>Max drawdown</span>
          </div>
          <div className="mt-1 flex items-baseline justify-between">
            <span className="font-mono-num text-lg font-semibold text-[var(--ink-primary)]">
              {sim.timeInRangePct.toFixed(1)}%
            </span>
            <span className="font-mono-num text-lg font-semibold text-[var(--semantic-loss)]">
              {sim.maxDrawdownPct.toFixed(1)}%
            </span>
          </div>
          <div className="font-mono-num mt-0.5 flex items-center justify-between text-xs text-[var(--ink-secondary)]">
            <span>{sim.capitalEfficiencyMultiplier.toFixed(1)}× eff.</span>
            <span>
              IL payback:{" "}
              {sim.breakEvenDays === null
                ? "N/A"
                : sim.breakEvenDays === 0
                ? "0d"
                : `${sim.breakEvenDays.toFixed(1)}d`}
            </span>
          </div>
        </div>
      </div>

      {/* Streamlined Parameter Deck (no duplicated sliders + preset walls) */}
      <div className="bg-[var(--bg-surface)] px-5 py-4 sm:px-6">
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-12">
          {/* Deposit */}
          <div className="xl:col-span-3">
            <div className="flex items-baseline justify-between text-xs">
              <label htmlFor="lp-deposit" className="font-semibold text-[var(--ink-primary)]">
                Deposit
              </label>
              <div className="flex items-center gap-2">
                {wallet && wallet.totalUsd >= 100 && (
                  <button
                    onClick={() =>
                      onDepositChange(
                        Math.min(100000, Math.max(500, Math.round(wallet.totalUsd * 0.25)))
                      )
                    }
                    className="btn-tactile rounded-md border border-[var(--accent-signal)]/30 bg-[var(--accent-signal-soft)] px-2 py-0.5 text-xs font-medium text-[var(--accent-signal)]"
                  >
                    25% wallet
                  </button>
                )}
                <span className="font-mono-num font-semibold text-[var(--ink-primary)]">
                  {formatUsd(depositUsd)}
                </span>
              </div>
            </div>
            <input
              id="lp-deposit"
              type="range"
              min={500}
              max={100000}
              step={500}
              value={depositUsd}
              onChange={(e) => onDepositChange(Number(e.target.value))}
              className="mt-2 w-full"
            />
          </div>

          {/* Range Width */}
          <div className="xl:col-span-5">
            <div className="flex items-baseline justify-between text-xs">
              <label htmlFor="lp-range" className="font-semibold text-[var(--ink-primary)]">
                Price range (±{rangePct}%)
              </label>
              <span className="font-mono-num text-[var(--ink-secondary)]">
                {formatPrice(lowerPrice)} – {formatPrice(upperPrice)}
              </span>
            </div>
            <input
              id="lp-range"
              type="range"
              min={3}
              max={85}
              step={1}
              value={rangePct}
              onChange={(e) => setRangePct(Number(e.target.value))}
              className="mt-2 w-full"
            />
          </div>

          {/* Fee Tier */}
          <div className="xl:col-span-2">
            <label htmlFor="lp-fee-tier" className="text-xs font-semibold text-[var(--ink-primary)]">
              Fee tier
            </label>
            <select
              id="lp-fee-tier"
              value={feeTierPct}
              onChange={(e) => setFeeTierPct(Number(e.target.value))}
              className="font-mono-num mt-1.5 w-full rounded-lg border border-[var(--rule-subtle)] bg-[var(--bg-inset)] px-3 py-1.5 text-xs text-[var(--ink-primary)]"
            >
              {[0.01, 0.02, 0.04, 0.05, 0.1, 0.25, 0.3, 1.0].map((t) => (
                <option key={t} value={t}>
                  {t.toFixed(2)}%
                </option>
              ))}
            </select>
          </div>

          {/* Active TVL */}
          <div className="xl:col-span-2">
            <div className="flex justify-between text-xs">
              <label htmlFor="lp-active-tvl" className="font-semibold text-[var(--ink-primary)]">
                Active TVL
              </label>
              <span className="font-mono-num font-semibold text-[var(--ink-primary)]">
                {Math.round(activeTvlShare * 100)}%
              </span>
            </div>
            <input
              id="lp-active-tvl"
              type="range"
              min={0.15}
              max={0.8}
              step={0.05}
              value={activeTvlShare}
              onChange={(e) => setActiveTvlShare(Number(e.target.value))}
              className="mt-2 w-full"
            />
          </div>
        </div>

        {/* Physical Range Position Ruler */}
        <div className="mt-4 border-t border-[var(--rule-subtle)] pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ink-secondary)]">
            <span>
              Entry split at {formatPrice(sim.initialPrice)}:{" "}
              <strong className="font-mono-num text-[var(--ink-primary)]">
                {sim.initialBaseRatioPct.toFixed(1)}% {pool.baseSymbol}
              </strong>{" "}
              /{" "}
              <strong className="font-mono-num text-[var(--ink-primary)]">
                {(100 - sim.initialBaseRatioPct).toFixed(1)}% {pool.quoteSymbol}
              </strong>
            </span>
            <span className="font-mono-num">
              Fee / IL:{" "}
              <strong className="text-[var(--semantic-profit)]">
                {Math.abs(sim.impermanentLossUsd) > 0.5
                  ? `${(sim.totalFeesEarnedUsd / Math.abs(sim.impermanentLossUsd)).toFixed(2)}×`
                  : "∞"}
              </strong>
            </span>
          </div>

          <div className="relative mt-2 h-5 w-full overflow-hidden rounded-full border border-[var(--rule-subtle)] bg-[var(--bg-canvas)]">
            <div
              className="absolute inset-y-0 border-x border-[var(--semantic-profit)] bg-[var(--semantic-profit-soft)]"
              style={{ left: `${bandLeft}%`, width: `${bandWidth}%` }}
            />
            <div
              title={`Entry: ${formatPrice(sim.initialPrice)}`}
              className="absolute inset-y-0 w-[1.5px] bg-[var(--ink-secondary)]"
              style={{ left: `${entryPos}%` }}
            />
            <div
              title={`Spot: ${formatPrice(sim.finalPrice)}`}
              className={`absolute inset-y-0 w-[2.5px] ${
                outOfRangeNow ? "bg-[var(--semantic-loss)]" : "bg-[var(--accent-signal)]"
              }`}
              style={{ left: `${spotPos}%` }}
            />
          </div>
          <div className="mt-1 flex justify-between font-mono-num text-xs text-[var(--ink-muted)]">
            <span>Min {formatPrice(lowerPrice)}</span>
            <span>Entry {formatPrice(sim.initialPrice)}</span>
            <span
              className={
                outOfRangeNow
                  ? "font-semibold text-[var(--semantic-loss)]"
                  : "font-semibold text-[var(--accent-signal)]"
              }
            >
              Spot {formatPrice(sim.finalPrice)}
            </span>
            <span>Max {formatPrice(upperPrice)}</span>
          </div>
        </div>
      </div>

      {/* Dual Charts with Proper Colored Legends & Round Axis Ticks */}
      <div className="grid grid-cols-1 divide-y divide-[var(--rule-subtle)] xl:grid-cols-12 xl:divide-x xl:divide-y-0">
        <div className="p-5 sm:p-6 xl:col-span-7">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-serif-display text-lg font-semibold text-[var(--ink-primary)]">
              Position equity vs HODL
            </h2>
            <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--ink-secondary)]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-[2.5px] w-4 bg-[#0f6248]" aria-hidden="true" />
                LP + fees
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-[2px] w-4 bg-[#1d4e89]" aria-hidden="true" />
                Initial HODL
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="h-0 w-4 border-t-2 border-dashed border-[#9a6700]"
                  aria-hidden="true"
                />
                LP w/o fees
              </span>
            </div>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={sim.series} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <defs>
                  <linearGradient id="mineralLpGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0f6248" stopOpacity={0.18} />
                    <stop offset="95%" stopColor="#0f6248" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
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
                    boxShadow: "0 6px 18px rgba(17,22,29,0.12)",
                  }}
                  formatter={(val: unknown, name: string) => [formatExactUsd(Number(val)), name]}
                />
                <Area
                  type="monotone"
                  dataKey="lpTotalValue"
                  name="LP + fees"
                  stroke="#0f6248"
                  strokeWidth={2.2}
                  fill="url(#mineralLpGrad)"
                />
                <Line
                  type="monotone"
                  dataKey="hodlValue"
                  name="Initial HODL"
                  stroke="#1d4e89"
                  strokeWidth={1.8}
                  dot={false}
                />
                <Line
                  type="monotone"
                  dataKey="lpValueWithoutFees"
                  name="LP w/o fees"
                  stroke="#9a6700"
                  strokeWidth={1.7}
                  strokeDasharray="4 3"
                  dot={false}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="p-5 sm:p-6 xl:col-span-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-serif-display text-lg font-semibold text-[var(--ink-primary)]">
              Spot price &amp; range
            </h2>
            <div className="flex items-center gap-3 text-xs text-[var(--ink-secondary)]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-[2px] w-3.5 bg-[#11161d]" aria-hidden="true" />
                Spot
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="h-3 w-3 border border-[#0f6248] bg-[#e2f2ec]"
                  aria-hidden="true"
                />
                Fee band
              </span>
            </div>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={sim.series} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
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
                  domain={priceAxis.domain}
                  ticks={priceAxis.ticks}
                  tickFormatter={(v) => formatPrice(Number(v))}
                  width={62}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#ffffff",
                    borderColor: "#11161d",
                    borderRadius: "8px",
                    fontSize: "12px",
                    color: "#11161d",
                  }}
                  formatter={(val: unknown) => [formatPrice(Number(val)), "Close"]}
                />
                <ReferenceArea y1={lowerPrice} y2={upperPrice} fill="#0f6248" fillOpacity={0.12} />
                <ReferenceLine y={upperPrice} stroke="#0f6248" strokeDasharray="3 3" />
                <ReferenceLine y={lowerPrice} stroke="#b31d28" strokeDasharray="3 3" />
                <Line type="monotone" dataKey="price" stroke="#11161d" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Bottom Split: Multi-DEX Venue Comparison + Live Trades */}
      <div className="grid grid-cols-1 divide-y divide-[var(--rule-subtle)] xl:grid-cols-12 xl:divide-x xl:divide-y-0">
        <div className="p-5 sm:p-6 xl:col-span-8">
          <div className="flex flex-wrap items-baseline justify-between gap-2 pb-3">
            <h2 className="font-serif-display text-lg font-semibold text-[var(--ink-primary)]">
              SOL / USDC venue comparison ({timeframeDays}D, {formatUsd(depositUsd)}, ±{rangePct}%)
            </h2>
            {loadingCompare && (
              <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-signal)]" />
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-t border-[var(--rule-subtle)] text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--rule-subtle)] bg-[var(--bg-rail)] text-[var(--ink-secondary)]">
                  <th className="px-2.5 py-2 font-semibold">Venue</th>
                  <th className="px-2.5 py-2 text-right font-semibold">TVL</th>
                  <th className="px-2.5 py-2 text-right font-semibold">24h vol</th>
                  <th className="px-2.5 py-2 text-right font-semibold">Fees</th>
                  <th className="px-2.5 py-2 text-right font-semibold">Fee APR</th>
                  <th className="px-2.5 py-2 text-right font-semibold">Net PnL</th>
                  <th className="px-2.5 py-2 text-right font-semibold">Alpha</th>
                  <th className="px-2.5 py-2 text-right font-semibold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--rule-subtle)]">
                {compareRows.map((row, idx) => (
                  <tr key={row.pool.address} className="hover:bg-[var(--bg-inset)]">
                    <td className="px-2.5 py-2.5">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-[var(--ink-primary)]">
                          {row.pool.dexName}
                        </span>
                        {idx === 0 && (
                          <span className="rounded-full bg-[var(--semantic-profit-soft)] px-2 py-0.5 text-xs font-semibold text-[var(--semantic-profit)]">
                            Top
                          </span>
                        )}
                      </div>
                      <div className="font-mono-num text-xs text-[var(--ink-muted)]">
                        {row.pool.estimatedFeeTierPct.toFixed(2)}% tier
                      </div>
                    </td>
                    <td className="font-mono-num px-2.5 py-2.5 text-right text-[var(--ink-secondary)]">
                      {formatUsd(row.pool.reserveUsd, true)}
                    </td>
                    <td className="font-mono-num px-2.5 py-2.5 text-right text-[var(--ink-secondary)]">
                      {formatUsd(row.pool.volume24hUsd, true)}
                    </td>
                    <td className="font-mono-num px-2.5 py-2.5 text-right font-semibold text-[var(--semantic-profit)]">
                      {row.sim ? `+${formatExactUsd(row.sim.totalFeesEarnedUsd)}` : "—"}
                    </td>
                    <td className="font-mono-num px-2.5 py-2.5 text-right text-[var(--ink-primary)]">
                      {row.sim ? `${row.sim.estimatedFeeAprPct.toFixed(1)}%` : "—"}
                    </td>
                    <td
                      className={`font-mono-num px-2.5 py-2.5 text-right font-semibold ${
                        (row.sim?.netPnlUsd ?? 0) >= 0
                          ? "text-[var(--semantic-profit)]"
                          : "text-[var(--semantic-loss)]"
                      }`}
                    >
                      {row.sim ? formatExactUsd(row.sim.netPnlUsd) : "—"}
                    </td>
                    <td
                      className={`font-mono-num px-2.5 py-2.5 text-right ${
                        (row.sim?.alphaVsHodlUsd ?? 0) >= 0
                          ? "text-[var(--semantic-profit)]"
                          : "text-[var(--semantic-loss)]"
                      }`}
                    >
                      {row.sim ? formatExactUsd(row.sim.alphaVsHodlUsd) : "—"}
                    </td>
                    <td className="px-2.5 py-2.5 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          onClick={() => onSelectPoolAddress(row.pool)}
                          className="btn-tactile rounded-md border border-[var(--rule-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-semibold text-[var(--ink-primary)] hover:border-[var(--rule-medium)] hover:bg-[var(--bg-canvas)]"
                        >
                          Load
                        </button>
                        <a
                          href={getDexAppUrl(row.pool.dexId, row.pool.address)}
                          target="_blank"
                          rel="noreferrer"
                          aria-label={`Open ${row.pool.dexName}`}
                          className="text-[var(--ink-muted)] hover:text-[var(--accent-signal)]"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="p-5 sm:p-6 xl:col-span-4">
          <div className="flex items-baseline justify-between pb-3">
            <h2 className="font-serif-display text-lg font-semibold text-[var(--ink-primary)]">
              Recent on-chain swaps
            </h2>
            <span className="font-mono-num text-xs text-[var(--ink-muted)]">
              {pool.txCount24h.toLocaleString("en-US")} / 24h
            </span>
          </div>

          <div className="max-h-60 divide-y divide-[var(--rule-subtle)] overflow-y-auto border-t border-[var(--rule-subtle)]">
            {trades.length === 0 ? (
              <div className="py-8 text-center text-xs text-[var(--ink-muted)]">
                No recent trades available for this pool.
              </div>
            ) : (
              trades.slice(0, 12).map((t) => (
                <a
                  key={t.id}
                  href={getSolscanUrl(t.txHash, "tx")}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-between px-2 py-2 text-xs hover:bg-[var(--bg-inset)]"
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className={`w-11 rounded-md py-0.5 text-center text-xs font-semibold ${
                        t.kind === "buy"
                          ? "bg-[var(--semantic-profit-soft)] text-[var(--semantic-profit)]"
                          : "bg-[var(--semantic-loss-soft)] text-[var(--semantic-loss)]"
                      }`}
                    >
                      {t.kind === "buy" ? "Buy" : "Sell"}
                    </span>
                    <span className="font-mono-num font-medium text-[var(--ink-primary)]">
                      {formatExactUsd(t.volumeUsd)}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 text-[var(--ink-secondary)]">
                    <span className="font-mono-num">{formatPrice(t.priceUsd)}</span>
                    <ExternalLink className="h-3 w-3 text-[var(--ink-muted)]" />
                  </div>
                </a>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
