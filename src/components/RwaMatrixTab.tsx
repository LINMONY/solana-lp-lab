"use client";

import { useEffect, useMemo, useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Loader2 } from "lucide-react";
import { WindowSelector } from "@/components/WindowSelector";
import { computeNiceTicks, formatPct, formatPrice, formatUsd } from "@/lib/format";
import type { RwaComparisonResult } from "@/lib/types";

interface RwaMatrixTabProps {
  onJumpToLpPool: (poolAddress: string) => void;
}

const LINE_COLORS = ["#0f6248", "#1d4e89", "#9a6700", "#b31d28", "#6e2e4c", "#3a454f"];
const RWA_WINDOWS = [
  { days: 30, label: "30D" },
  { days: 60, label: "60D" },
  { days: 90, label: "90D" },
];

function corrCellStyle(val: number): string {
  if (val >= 0.75) return "bg-[#0f6248] text-[#ffffff]";
  if (val >= 0.45) return "bg-[#cde2d9] text-[#11161d]";
  if (val >= 0.15) return "bg-[#e7efe9] text-[#11161d]";
  if (val > -0.15) return "bg-[#e4e8ee] text-[#11161d]";
  if (val > -0.45) return "bg-[#f3d4d6] text-[#11161d]";
  return "bg-[#b31d28] text-[#ffffff]";
}

export function RwaMatrixTab({ onJumpToLpPool }: RwaMatrixTabProps) {
  const [days, setDays] = useState(60);
  const [data, setData] = useState<RwaComparisonResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetch(`/api/rwa?days=${days}`)
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Failed to load RWA analytics");
        return json as RwaComparisonResult;
      })
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Error");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [days]);

  const mergedChart = useMemo(() => {
    if (!data?.assets.length) return [];
    const byDate = new Map<string, Record<string, string | number>>();
    for (const asset of data.assets) {
      for (const pt of asset.normalizedSeries) {
        const row = byDate.get(pt.dateLabel) ?? {
          dateLabel: pt.dateLabel,
          ts: pt.timestamp,
        };
        row[asset.symbol] = Number(pt.indexed.toFixed(2));
        byDate.set(pt.dateLabel, row);
      }
    }
    return Array.from(byDate.values()).sort((a, b) => Number(a.ts) - Number(b.ts));
  }, [data]);

  const indexAxis = useMemo(() => {
    if (!data?.assets.length) return { domain: [40, 120] as [number, number], ticks: [40, 60, 80, 100, 120] };
    const vals = data.assets.flatMap((a) => a.normalizedSeries.map((p) => p.indexed));
    return computeNiceTicks(Math.min(...vals), Math.max(...vals), 5);
  }, [data]);

  return (
    <div className="divide-y divide-[var(--rule-subtle)]">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 sm:px-6">
        <h1 className="font-serif-display text-2xl font-semibold text-[var(--ink-primary)] sm:text-3xl">
          Crypto vs Tokenized Stocks &amp; Gold on Solana
        </h1>

        <WindowSelector value={days} onChange={setDays} options={RWA_WINDOWS} />
      </div>

      {loading && !data ? (
        <div className="flex h-80 items-center justify-center p-8">
          <div className="flex items-center gap-2.5 text-sm text-[var(--ink-secondary)]">
            <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-signal)]" />
            Loading cross-asset pools and return correlations...
          </div>
        </div>
      ) : error ? (
        <div className="p-6 text-sm text-[var(--semantic-loss)]">{error}</div>
      ) : data ? (
        <>
          <div className="grid grid-cols-1 divide-y divide-[var(--rule-subtle)] xl:grid-cols-12 xl:divide-x xl:divide-y-0">
            <div className="p-5 sm:p-6 xl:col-span-7">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-serif-display text-lg font-semibold text-[var(--ink-primary)]">
                  Indexed performance (Start = 100)
                </h2>
                <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--ink-secondary)]">
                  {data.assets.map((a, idx) => (
                    <span key={a.symbol} className="inline-flex items-center gap-1.5">
                      <span
                        className="h-[2.5px] w-3.5"
                        style={{ backgroundColor: LINE_COLORS[idx % LINE_COLORS.length] }}
                        aria-hidden="true"
                      />
                      {a.symbol}
                    </span>
                  ))}
                </div>
              </div>

              <div className="h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={mergedChart} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="2 3" stroke="#dce2ea" vertical={false} />
                    <XAxis
                      dataKey="dateLabel"
                      tick={{ fill: "#4e5866", fontSize: 12 }}
                      axisLine={{ stroke: "#cfd6df" }}
                      tickLine={false}
                      minTickGap={24}
                    />
                    <YAxis
                      tick={{ fill: "#4e5866", fontSize: 12 }}
                      axisLine={false}
                      tickLine={false}
                      domain={indexAxis.domain}
                      ticks={indexAxis.ticks}
                      width={44}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#ffffff",
                        borderColor: "#11161d",
                        borderRadius: "8px",
                        fontSize: "12px",
                        color: "#11161d",
                      }}
                    />
                    {data.assets.map((a, idx) => (
                      <Line
                        key={a.symbol}
                        type="monotone"
                        dataKey={a.symbol}
                        stroke={LINE_COLORS[idx % LINE_COLORS.length]}
                        strokeWidth={2}
                        dot={false}
                        connectNulls
                      />
                    ))}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="p-5 sm:p-6 xl:col-span-5">
              <div className="flex items-baseline justify-between">
                <h2 className="font-serif-display text-lg font-semibold text-[var(--ink-primary)]">
                  Daily return correlation ({data.days}D)
                </h2>
                {loading && (
                  <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-signal)]" />
                )}
              </div>

              <div className="mt-4 overflow-x-auto">
                <table className="w-full border-separate border-spacing-1 text-center text-xs">
                  <thead>
                    <tr>
                      <th className="p-1 text-left text-xs font-medium text-[var(--ink-muted)]">
                        Asset
                      </th>
                      {data.correlationMatrix.symbols.map((s) => (
                        <th
                          key={s}
                          className="font-mono-num p-1 text-xs font-semibold text-[var(--ink-primary)]"
                        >
                          {s}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.correlationMatrix.symbols.map((rowSym, rIdx) => (
                      <tr key={rowSym}>
                        <td className="font-mono-num pr-2 text-left text-xs font-semibold text-[var(--ink-primary)]">
                          {rowSym}
                        </td>
                        {data.correlationMatrix.values[rIdx].map((val, cIdx) => (
                          <td
                            key={`${rowSym}-${cIdx}`}
                            className={`font-mono-num rounded-md py-2.5 text-xs font-semibold ${corrCellStyle(
                              val
                            )}`}
                          >
                            {val.toFixed(2)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Tightly Spaced Risk & Turnover Table */}
          <div className="p-5 sm:p-6">
            <h2 className="font-serif-display pb-3 text-lg font-semibold text-[var(--ink-primary)]">
              Risk, volatility &amp; pool turnover
            </h2>

            <div className="overflow-x-auto">
              <table className="w-full border-t border-[var(--rule-subtle)] text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--rule-subtle)] bg-[var(--bg-rail)] text-[var(--ink-secondary)]">
                    <th className="w-[17%] px-2.5 py-2 font-semibold">Asset &amp; venue</th>
                    <th className="w-[14%] px-2.5 py-2 font-semibold">Class</th>
                    <th className="px-2.5 py-2 text-right font-semibold">Spot price</th>
                    <th className="px-2.5 py-2 text-right font-semibold">Pool TVL</th>
                    <th className="px-2.5 py-2 text-right font-semibold">24h Vol / TVL</th>
                    <th className="px-2.5 py-2 text-right font-semibold">{data.days}D return</th>
                    <th className="px-2.5 py-2 text-right font-semibold">Ann. vol</th>
                    <th className="px-2.5 py-2 text-right font-semibold">Max DD</th>
                    <th className="px-2.5 py-2 text-right font-semibold">Sharpe</th>
                    <th className="px-2.5 py-2 text-right font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--rule-subtle)]">
                  {data.assets.map((a) => (
                    <tr key={a.poolAddress} className="hover:bg-[var(--bg-inset)]">
                      <td className="px-2.5 py-2.5">
                        <div className="font-semibold text-[var(--ink-primary)]">{a.symbol}</div>
                        <div className="text-xs text-[var(--ink-muted)]">{a.dexName}</div>
                      </td>
                      <td className="px-2.5 py-2.5">
                        <span className="rounded-md border border-[var(--rule-subtle)] bg-[var(--bg-canvas)] px-2 py-0.5 text-xs font-medium text-[var(--ink-secondary)]">
                          {a.assetClass}
                        </span>
                      </td>
                      <td className="font-mono-num px-2.5 py-2.5 text-right text-[var(--ink-primary)]">
                        {formatPrice(a.currentPriceUsd)}
                      </td>
                      <td className="font-mono-num px-2.5 py-2.5 text-right text-[var(--ink-secondary)]">
                        {formatUsd(a.reserveUsd, true)}
                      </td>
                      <td className="font-mono-num px-2.5 py-2.5 text-right font-medium text-[var(--ink-primary)]">
                        {(a.volToTvlRatio * 100).toFixed(1)}%
                      </td>
                      <td
                        className={`font-mono-num px-2.5 py-2.5 text-right font-semibold ${
                          a.periodReturnPct >= 0
                            ? "text-[var(--semantic-profit)]"
                            : "text-[var(--semantic-loss)]"
                        }`}
                      >
                        {formatPct(a.periodReturnPct)}
                      </td>
                      <td className="font-mono-num px-2.5 py-2.5 text-right text-[var(--ink-primary)]">
                        {a.annualizedVolPct.toFixed(1)}%
                      </td>
                      <td className="font-mono-num px-2.5 py-2.5 text-right text-[var(--semantic-loss)]">
                        {a.maxDrawdownPct.toFixed(1)}%
                      </td>
                      <td className="font-mono-num px-2.5 py-2.5 text-right text-[var(--ink-secondary)]">
                        {a.sharpeRatio.toFixed(2)}
                      </td>
                      <td className="px-2.5 py-2.5 text-right">
                        <button
                          onClick={() => onJumpToLpPool(a.poolAddress)}
                          className="btn-tactile rounded-md border border-[var(--rule-medium)] bg-[var(--bg-surface)] px-3 py-1 text-xs font-semibold text-[var(--ink-primary)] hover:border-[var(--ink-primary)] hover:bg-[var(--ink-primary)] hover:text-[var(--bg-surface)]"
                        >
                          Simulate
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
