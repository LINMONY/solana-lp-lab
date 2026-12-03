import { NextRequest, NextResponse } from "next/server";
import {
  fetchPoolOhlcv,
  fetchPoolTrades,
  fetchSinglePool,
} from "@/lib/coingecko";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ address: string }> }
) {
  try {
    const { address } = await context.params;
    const timeframeParam = req.nextUrl.searchParams.get("timeframe") ?? "hour";
    const timeframe =
      timeframeParam === "day" || timeframeParam === "minute" ? timeframeParam : "hour";
    const aggregate = Number(req.nextUrl.searchParams.get("aggregate") ?? (timeframe === "hour" ? 4 : 1));
    const limit = Number(req.nextUrl.searchParams.get("limit") ?? 180);
    const includeTrades = req.nextUrl.searchParams.get("includeTrades") === "1";

    const [pool, candles, trades] = await Promise.all([
      fetchSinglePool(address),
      fetchPoolOhlcv(address, timeframe, aggregate, limit),
      includeTrades ? fetchPoolTrades(address).catch(() => []) : Promise.resolve([]),
    ]);

    return NextResponse.json({
      pool,
      candles,
      trades,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to fetch pool data";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
