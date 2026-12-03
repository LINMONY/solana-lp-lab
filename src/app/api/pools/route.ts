import { NextRequest, NextResponse } from "next/server";
import {
  CURATED_RWA_POOLS,
  CURATED_SOL_USDC_ADDRESSES,
  fetchLongTailCollapsedPools,
  fetchMultiPools,
  fetchTopSolanaDexPools,
  searchSolanaPools,
} from "@/lib/coingecko";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const mode = req.nextUrl.searchParams.get("mode") ?? "featured";
    const q = req.nextUrl.searchParams.get("q") ?? "";

    if (mode === "search") {
      const pools = await searchSolanaPools(q);
      return NextResponse.json({ pools });
    }

    if (mode === "compare") {
      const pools = await fetchMultiPools(CURATED_SOL_USDC_ADDRESSES, "bluechip");
      return NextResponse.json({ pools });
    }

    if (mode === "longtail") {
      const pools = await fetchLongTailCollapsedPools();
      return NextResponse.json({ pools });
    }

    // Default "featured": combine verified multi-DEX SOL/USDC + RWA pools + live top Solana DEX pools
    const [solUsdc, rwaPools, topDex, longTail] = await Promise.all([
      fetchMultiPools(CURATED_SOL_USDC_ADDRESSES, "bluechip"),
      fetchMultiPools(
        CURATED_RWA_POOLS.map((r) => r.address),
        "rwa"
      ),
      fetchTopSolanaDexPools(),
      fetchLongTailCollapsedPools(),
    ]);

    const dedup = new Map<string, (typeof solUsdc)[number]>();
    for (const p of [...solUsdc, ...rwaPools, ...topDex]) {
      if (!dedup.has(p.address)) {
        dedup.set(p.address, p);
      }
    }

    return NextResponse.json({
      compareSolUsdc: solUsdc,
      rwaPools,
      featured: Array.from(dedup.values()),
      longTail,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load Solana pools";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
