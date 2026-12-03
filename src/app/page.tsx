"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, RefreshCw } from "lucide-react";
import { Header, type ActiveTab } from "@/components/Header";
import { MarketRail } from "@/components/MarketRail";
import { LpPlannerTab } from "@/components/LpPlannerTab";
import { BacktesterTab } from "@/components/BacktesterTab";
import { RwaMatrixTab } from "@/components/RwaMatrixTab";
import { WalletModal } from "@/components/WalletModal";
import { MethodologyModal } from "@/components/MethodologyModal";
import { Footer } from "@/components/Footer";
import type { OhlcvCandle, PoolSummary, PoolTrade, WalletSummary } from "@/lib/types";

export default function HomePage() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("lp");
  const [featuredPools, setFeaturedPools] = useState<PoolSummary[]>([]);
  const [longTailPools, setLongTailPools] = useState<PoolSummary[]>([]);
  const [selectedPool, setSelectedPool] = useState<PoolSummary | null>(null);
  const [candles, setCandles] = useState<OhlcvCandle[]>([]);
  const [trades, setTrades] = useState<PoolTrade[]>([]);
  const [timeframeDays, setTimeframeDays] = useState<number>(30);
  const [depositUsd, setDepositUsd] = useState<number>(10000);

  const [bootLoading, setBootLoading] = useState(true);
  const [poolLoading, setPoolLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [wallet, setWallet] = useState<WalletSummary | null>(null);
  const [walletOpen, setWalletOpen] = useState(false);
  const [methodologyOpen, setMethodologyOpen] = useState(false);

  const loadPoolData = useCallback(async (address: string, days: number) => {
    setPoolLoading(true);
    setError(null);
    const timeframe = days <= 7 ? "hour" : days <= 30 ? "hour" : "day";
    const aggregate = days <= 7 ? 1 : days <= 30 ? 4 : 1;
    const limit = days <= 7 ? 168 : days <= 30 ? 180 : days;

    try {
      const res = await fetch(
        `/api/pools/${encodeURIComponent(
          address
        )}?timeframe=${timeframe}&aggregate=${aggregate}&limit=${limit}&includeTrades=1`
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to fetch pool history");
      if (data.pool) setSelectedPool(data.pool);
      setCandles(data.candles ?? []);
      setTrades(data.trades ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error loading pool data");
    } finally {
      setPoolLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    setBootLoading(true);
    fetch("/api/pools?mode=featured")
      .then(async (r) => {
        const j = await r.json();
        if (!r.ok) throw new Error(j.error || "Failed to load Solana pools");
        return j;
      })
      .then((data) => {
        if (cancelled) return;
        const feat: PoolSummary[] = data.featured ?? [];
        const lt: PoolSummary[] = data.longTail ?? [];
        setFeaturedPools(feat);
        setLongTailPools(lt);
        if (feat.length > 0) {
          setSelectedPool(feat[0]);
          loadPoolData(feat[0].address, 30);
        }
      })
      .catch((e) => {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : "Unable to connect to API");
        }
      })
      .finally(() => {
        if (!cancelled) setBootLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [loadPoolData]);

  function handleSelectPool(pool: PoolSummary) {
    setSelectedPool(pool);
    loadPoolData(pool.address, timeframeDays);
  }

  function handleTimeframeChange(days: number) {
    setTimeframeDays(days);
    if (selectedPool) {
      loadPoolData(selectedPool.address, days);
    }
  }

  function handleJumpToLpPool(poolAddress: string) {
    setActiveTab("lp");
    loadPoolData(poolAddress, timeframeDays);
  }

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)]">
      <Header
        activeTab={activeTab}
        onTabChange={setActiveTab}
        wallet={wallet}
        onOpenWallet={() => setWalletOpen(true)}
        onOpenMethodology={() => setMethodologyOpen(true)}
      />

      <main className="mx-auto flex w-full max-w-[1640px] flex-1 flex-col border-x border-[var(--rule-subtle)] bg-[var(--bg-surface)]">
        {error && (
          <div className="flex items-center justify-between border-b border-[var(--semantic-loss)] bg-[var(--semantic-loss-soft)] px-5 py-3 text-xs text-[var(--semantic-loss)]">
            <span>{error}</span>
            {selectedPool && (
              <button
                onClick={() => loadPoolData(selectedPool.address, timeframeDays)}
                className="btn-tactile inline-flex items-center gap-1 border border-[var(--semantic-loss)] px-2.5 py-1 font-semibold"
              >
                <RefreshCw className="h-3 w-3" /> Retry
              </button>
            )}
          </div>
        )}

        {bootLoading ? (
          <div className="flex flex-1 items-center justify-center py-28">
            <div className="text-center">
              <Loader2 className="mx-auto h-6 w-6 animate-spin text-[var(--accent-signal)]" />
              <div className="font-serif-display mt-3 text-lg font-semibold text-[var(--ink-primary)]">
                Loading live Solana liquidity data...
              </div>
              <p className="mt-1 text-xs text-[var(--ink-secondary)]">
                Syncing Orca, Raydium CLMM, Meteora, tokenized RWA pools and long-tail history via
                CoinGecko API.
              </p>
            </div>
          </div>
        ) : activeTab === "rwa" ? (
          <RwaMatrixTab onJumpToLpPool={handleJumpToLpPool} />
        ) : (
          <div className="flex flex-1 flex-col lg:flex-row">
            <MarketRail
              featuredPools={featuredPools}
              longTailPools={longTailPools}
              selectedPool={selectedPool}
              onSelectPool={handleSelectPool}
              defaultGroup={activeTab === "backtester" ? "longtail" : "bluechip"}
            />

            <div className="min-w-0 flex-1">
              {activeTab === "lp" ? (
                <LpPlannerTab
                  pool={selectedPool}
                  candles={candles}
                  trades={trades}
                  loadingPool={poolLoading}
                  timeframeDays={timeframeDays}
                  onTimeframeChange={handleTimeframeChange}
                  depositUsd={depositUsd}
                  onDepositChange={setDepositUsd}
                  wallet={wallet}
                  onSelectPoolAddress={handleSelectPool}
                />
              ) : (
                <BacktesterTab
                  pool={selectedPool}
                  candles={candles}
                  loadingPool={poolLoading}
                  timeframeDays={timeframeDays}
                  onTimeframeChange={handleTimeframeChange}
                  longTailPools={longTailPools}
                  onSelectPool={handleSelectPool}
                />
              )}
            </div>
          </div>
        )}
      </main>

      <Footer />

      <WalletModal
        open={walletOpen}
        onClose={() => setWalletOpen(false)}
        wallet={wallet}
        onWalletLoaded={setWallet}
        onApplyDeposit={setDepositUsd}
      />
      <MethodologyModal
        open={methodologyOpen}
        onClose={() => setMethodologyOpen(false)}
      />
    </div>
  );
}
