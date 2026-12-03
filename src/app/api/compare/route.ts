import { NextRequest, NextResponse } from "next/server";
import {
  CURATED_SOL_USDC_ADDRESSES,
  fetchMultiPools,
  fetchPoolOhlcv,
} from "@/lib/coingecko";
import { simulateClmmPosition } from "@/lib/clmm-math";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const depositUsd = Math.max(100, Number(req.nextUrl.searchParams.get("depositUsd") ?? 10_000));
    const rangePct = Math.min(90, Math.max(2, Number(req.nextUrl.searchParams.get("rangePct") ?? 15)));
    const days = Math.min(180, Math.max(7, Number(req.nextUrl.searchParams.get("days") ?? 30)));

    const pools = await fetchMultiPools(CURATED_SOL_USDC_ADDRESSES, "bluechip");
    const timeframe = days <= 14 ? "hour" : "day";
    const aggregate = days <= 14 ? 4 : 1;
    const limit = days <= 14 ? Math.min(200, days * 6) : days;

    const comparisons = await Promise.all(
      pools.map(async (pool) => {
        const candles = await fetchPoolOhlcv(pool.address, timeframe, aggregate, limit).catch(
          () => []
        );
        if (candles.length < 3) {
          return { pool, sim: null };
        }
        const p0 = candles[0].close;
        const lowerPrice = p0 * (1 - rangePct / 100);
        const upperPrice = p0 * (1 + rangePct / 100);
        const sim = simulateClmmPosition(candles, {
          depositUsd,
          lowerPrice,
          upperPrice,
          feeTierPct: pool.estimatedFeeTierPct,
          poolTvlUsd: pool.reserveUsd,
        });
        return {
          pool,
          sim: {
            netPnlUsd: sim.netPnlUsd,
            netPnlPct: sim.netPnlPct,
            totalFeesEarnedUsd: sim.totalFeesEarnedUsd,
            impermanentLossUsd: sim.impermanentLossUsd,
            alphaVsHodlUsd: sim.alphaVsHodlUsd,
            estimatedFeeAprPct: sim.estimatedFeeAprPct,
            timeInRangePct: sim.timeInRangePct,
            maxDrawdownPct: sim.maxDrawdownPct,
            finalLpTotalValue: sim.finalLpTotalValue,
          },
        };
      })
    );

    comparisons.sort((a, b) => (b.sim?.netPnlUsd ?? -1e9) - (a.sim?.netPnlUsd ?? -1e9));
    return NextResponse.json({ depositUsd, rangePct, days, comparisons });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to compare DEX pools";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
