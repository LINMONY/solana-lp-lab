"use client";

import { useState } from "react";
import { AlertTriangle, ExternalLink, Loader2, Search, X } from "lucide-react";
import {
  formatPct,
  formatPrice,
  formatUsd,
  getDexAppUrl,
  getSolscanUrl,
  shortAddress,
} from "@/lib/format";
import type { PoolSummary } from "@/lib/types";

interface MarketRailProps {
  featuredPools: PoolSummary[];
  longTailPools: PoolSummary[];
  selectedPool: PoolSummary | null;
  onSelectPool: (pool: PoolSummary) => void;
  defaultGroup?: "bluechip" | "rwa" | "longtail";
}

export function MarketRail({
  featuredPools,
  longTailPools,
  selectedPool,
  onSelectPool,
  defaultGroup = "bluechip",
}: MarketRailProps) {
  const [group, setGroup] = useState<"bluechip" | "rwa" | "longtail">(defaultGroup);
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<PoolSummary[] | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);

  const visiblePools =
    searchResults !== null
      ? searchResults
      : group === "longtail"
      ? longTailPools
      : group === "rwa"
      ? featuredPools.filter(
          (p) => p.category === "rwa" || /NVDAx|TSLAx|SPYx|PAXG|BRK/i.test(p.name)
        )
      : featuredPools.filter((p) => p.category !== "rwa").slice(0, 10);

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    const q = query.trim();
    if (!q) {
      setSearchResults(null);
      return;
    }
    setSearching(true);
    setSearchError(null);
    try {
      const res = await fetch(`/api/pools?mode=search&q=${encodeURIComponent(q)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Search failed");
      setSearchResults(data.pools ?? []);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : "Search failed");
    } finally {
      setSearching(false);
    }
  }

  return (
    <aside className="flex flex-col border-b border-[var(--rule-subtle)] bg-[var(--bg-inset)] lg:w-[292px] lg:shrink-0 lg:border-b-0 lg:border-r">
      {/* Clean Search + Pill Segment Filter */}
      <div className="border-b border-[var(--rule-subtle)] p-3.5">
        <form onSubmit={handleSearch} className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-muted)]" />
          <input
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              if (!e.target.value.trim()) setSearchResults(null);
            }}
            placeholder="Search token or pool address..."
            className="w-full rounded-lg border border-[var(--rule-subtle)] bg-[var(--bg-surface)] py-2 pl-8 pr-8 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent-signal)]"
          />
          {searching ? (
            <Loader2 className="absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 animate-spin text-[var(--accent-signal)]" />
          ) : query ? (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => {
                setQuery("");
                setSearchResults(null);
              }}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-[var(--ink-muted)] hover:bg-[var(--bg-canvas)] hover:text-[var(--ink-primary)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </form>

        {searchError && (
          <p className="mt-1.5 text-xs text-[var(--semantic-loss)]">{searchError}</p>
        )}

        <div className="mt-2.5 grid grid-cols-3 rounded-lg border border-[var(--rule-subtle)] bg-[var(--bg-canvas)] p-0.5">
          {(
            [
              { id: "bluechip", label: "Blue-Chip" },
              { id: "rwa", label: "RWA" },
              { id: "longtail", label: "Long-Tail" },
            ] as const
          ).map((tab) => {
            const active = searchResults === null && group === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => {
                  setSearchResults(null);
                  setGroup(tab.id);
                }}
                className={`btn-tactile rounded-md py-1 text-xs font-medium ${
                  active
                    ? "bg-[var(--bg-surface)] font-semibold text-[var(--ink-primary)] shadow-[0_1px_2px_rgba(17,22,29,0.08)]"
                    : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Clean Watchlist Rows (no redundant empty checkboxes on every row) */}
      <div className="max-h-[300px] space-y-0.5 overflow-y-auto p-2 lg:max-h-[calc(100vh-225px)]">
        {visiblePools.length === 0 ? (
          <div className="p-3 text-xs text-[var(--ink-muted)]">
            No matching Solana pools found. Try JUP, BONK, or NVDAx.
          </div>
        ) : (
          visiblePools.map((pool) => {
            const selected = selectedPool?.address === pool.address;
            return (
              <button
                key={pool.address}
                onClick={() => onSelectPool(pool)}
                className={`btn-tactile flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-left ${
                  selected
                    ? "bg-[var(--bg-surface)] shadow-[0_1px_3px_rgba(17,22,29,0.08)] ring-1 ring-[var(--accent-signal)]/35"
                    : "hover:bg-[var(--bg-canvas)]"
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`truncate text-[13px] ${
                        selected
                          ? "font-semibold text-[var(--accent-signal)]"
                          : "font-semibold text-[var(--ink-primary)]"
                      }`}
                    >
                      {pool.name}
                    </span>
                    {pool.survivalTag === "collapsed" && (
                      <AlertTriangle
                        className="h-3.5 w-3.5 shrink-0 text-[var(--semantic-loss)]"
                        aria-label="Thin or collapsed pool"
                      />
                    )}
                  </div>
                  <div className="mt-0.5 flex items-center gap-2 text-xs text-[var(--ink-muted)]">
                    <span className="truncate">{pool.dexName}</span>
                    <span className="font-mono-num">{formatUsd(pool.reserveUsd, true)}</span>
                  </div>
                </div>

                <div className="shrink-0 text-right">
                  <div className="font-mono-num text-[13px] font-semibold text-[var(--ink-primary)]">
                    {formatPrice(pool.basePriceUsd)}
                  </div>
                  <div
                    className={`font-mono-num text-xs font-medium ${
                      pool.priceChange24hPct >= 0
                        ? "text-[var(--semantic-profit)]"
                        : "text-[var(--semantic-loss)]"
                    }`}
                  >
                    {formatPct(pool.priceChange24hPct)}
                  </div>
                </div>
              </button>
            );
          })
        )}
      </div>

      {/* Selected Pool Verification Footer */}
      {selectedPool && (
        <div className="mt-auto border-t border-[var(--rule-subtle)] bg-[var(--bg-canvas)]/70 px-3.5 py-3 text-xs">
          <div className="flex items-center justify-between text-[var(--ink-muted)]">
            <span>Pool address</span>
            <span className="font-mono-num text-[var(--ink-primary)]">
              {shortAddress(selectedPool.address)}
            </span>
          </div>
          <div className="mt-2 flex items-center justify-between gap-2">
            <a
              href={getSolscanUrl(selectedPool.address)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-medium text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            >
              Solscan
              <ExternalLink className="h-3 w-3" />
            </a>
            <a
              href={getDexAppUrl(selectedPool.dexId, selectedPool.address)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-[var(--accent-signal)] hover:text-[var(--accent-signal-hover)]"
            >
              Open {selectedPool.dexName}
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>
      )}
    </aside>
  );
}
