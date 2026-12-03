import { NextRequest, NextResponse } from "next/server";
import {
  CURATED_RWA_POOLS,
  fetchMultiPools,
  fetchPoolOhlcv,
} from "@/lib/coingecko";
import { computeRwaComparison } from "@/lib/rwa-metrics";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const days = Math.min(180, Math.max(14, Number(req.nextUrl.searchParams.get("days") ?? 60)));

    const poolMetas = await fetchMultiPools(
      CURATED_RWA_POOLS.map((r) => r.address),
      "rwa"
    );
    const byAddr = new Map(poolMetas.map((p) => [p.address, p]));

    const rawAssets = await Promise.all(
      CURATED_RWA_POOLS.map(async (item) => {
        const meta = byAddr.get(item.address);
        const candles = await fetchPoolOhlcv(item.address, "day", 1, days).catch(() => []);
        return {
          symbol: item.symbol,
          name: item.name,
          assetClass: item.assetClass,
          poolAddress: item.address,
          dexName: meta?.dexName ?? "Solana DEX",
          reserveUsd: meta?.reserveUsd ?? 0,
          volume24hUsd: meta?.volume24hUsd ?? 0,
          candles,
        };
      })
    );

    const comparison = computeRwaComparison(rawAssets, days);
    return NextResponse.json(comparison);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to compute RWA comparison";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
