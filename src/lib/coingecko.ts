import type { OhlcvCandle, PoolSummary, PoolTrade } from "./types";

const BASE_URL = "https://pro-api.coingecko.com/api/v3";

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}

const memoryCache = new Map<string, CacheEntry<unknown>>();

function getApiKey(): string {
  const key = process.env.COINGECKO_API_KEY;
  if (!key || key === "your_coingecko_pro_api_key_here") {
    throw new Error(
      "COINGECKO_API_KEY is not configured in environment variables (.env.local)."
    );
  }
  return key;
}

async function cgFetch<T>(path: string, ttlMs = 60_000): Promise<T> {
  const now = Date.now();
  const cached = memoryCache.get(path);
  if (cached && cached.expiresAt > now) {
    return cached.data as T;
  }

  const key = getApiKey();
  const res = await fetch(`${BASE_URL}${path}`, {
    headers: {
      "x-cg-pro-api-key": key,
      accept: "application/json",
    },
    cache: "no-store",
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`CoinGecko API ${res.status} on ${path}: ${errText.slice(0, 180)}`);
  }

  const json = (await res.json()) as T;
  memoryCache.set(path, { data: json, expiresAt: now + ttlMs });
  return json;
}

function guessFeeTierPct(name: string, dexId: string): number {
  const pctMatch = name.match(/(\d+(?:\.\d+)?)\s*%/);
  if (pctMatch) {
    const parsed = Number(pctMatch[1]);
    if (Number.isFinite(parsed) && parsed > 0 && parsed <= 5) {
      return parsed;
    }
  }
  if (dexId === "orca") return 0.04;
  if (dexId === "raydium-clmm") return 0.05;
  if (dexId === "meteora" || dexId === "meteora-damm-v2") return 0.04;
  if (dexId === "pumpswap") return 0.25;
  return 0.25;
}

function formatDexName(dexId: string): string {
  const map: Record<string, string> = {
    orca: "Orca Whirlpool",
    "raydium-clmm": "Raydium CLMM",
    raydium: "Raydium AMM",
    meteora: "Meteora DLMM",
    "meteora-damm-v2": "Meteora DAMM v2",
    "meteora-dlmm-pro": "Meteora DLMM Pro",
    pumpswap: "PumpSwap",
    lifinity: "Lifinity",
    zerofi: "ZeroFi",
  };
  return map[dexId] ?? dexId;
}

interface RawPoolItem {
  id: string;
  attributes: {
    address: string;
    name: string;
    base_token_price_usd?: string | null;
    quote_token_price_usd?: string | null;
    base_token_price_quote_token?: string | null;
    reserve_in_usd?: string | null;
    volume_usd?: { h24?: string | null };
    price_change_percentage?: { h24?: string | null };
    transactions?: { h24?: { buys?: number; sells?: number } };
    pool_created_at?: string | null;
  };
  relationships?: {
    dex?: { data?: { id?: string } };
    base_token?: { data?: { id?: string } };
    quote_token?: { data?: { id?: string } };
  };
}

function parsePool(
  raw: RawPoolItem,
  category: PoolSummary["category"] = "bluechip"
): PoolSummary {
  const a = raw.attributes;
  const dexId = raw.relationships?.dex?.data?.id ?? "solana-dex";
  const baseTokenId = raw.relationships?.base_token?.data?.id ?? "";
  const quoteTokenId = raw.relationships?.quote_token?.data?.id ?? "";
  const baseTokenAddress = baseTokenId.replace(/^solana_/, "");
  const quoteTokenAddress = quoteTokenId.replace(/^solana_/, "");

  const cleanName = a.name || "Unknown Pool";
  const parts = cleanName.split("/").map((s) => s.trim());
  const baseSymbol = (parts[0] || "TOKEN").split(" ")[0];
  const quoteSymbol = (parts[1] || "USDC").split(" ")[0];

  const basePriceUsd = Number(a.base_token_price_usd ?? 0) || 0;
  const quotePriceUsd = Number(a.quote_token_price_usd ?? 1) || 1;
  const priceBaseInQuote =
    Number(a.base_token_price_quote_token ?? 0) ||
    (quotePriceUsd > 0 ? basePriceUsd / quotePriceUsd : basePriceUsd);
  const reserveUsd = Number(a.reserve_in_usd ?? 0) || 0;
  const volume24hUsd = Number(a.volume_usd?.h24 ?? 0) || 0;
  const priceChange24hPct = Number(a.price_change_percentage?.h24 ?? 0) || 0;
  const buys = a.transactions?.h24?.buys ?? 0;
  const sells = a.transactions?.h24?.sells ?? 0;

  let survivalTag: PoolSummary["survivalTag"] = "healthy";
  if (reserveUsd < 20_000 || priceChange24hPct < -35) {
    survivalTag = "collapsed";
  } else if (reserveUsd < 250_000 || Math.abs(priceChange24hPct) > 15) {
    survivalTag = "volatile";
  }

  return {
    id: raw.id,
    address: a.address,
    name: cleanName,
    dexId,
    dexName: formatDexName(dexId),
    baseTokenAddress,
    baseSymbol,
    quoteTokenAddress,
    quoteSymbol,
    basePriceUsd,
    quotePriceUsd,
    priceBaseInQuote,
    reserveUsd,
    volume24hUsd,
    priceChange24hPct,
    txCount24h: buys + sells,
    poolCreatedAt: a.pool_created_at ?? null,
    estimatedFeeTierPct: guessFeeTierPct(cleanName, dexId),
    category,
    survivalTag,
  };
}

/**
 * Verified live Solana production pools for instant 1-click exploration across:
 * 1) Multi-DEX SOL/USDC comparison (Orca vs Raydium CLMM vs Meteora)
 * 2) Tokenized Stocks & Gold RWA pools on Solana (NVDAx, TSLAx, SPYx, PAXG)
 * 3) Blue-chip cbBTC/USDC
 */
export const CURATED_SOL_USDC_ADDRESSES = [
  "Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE", // Orca SOL/USDC
  "3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv", // Raydium CLMM SOL/USDC
  "5rCf1DM8LjKTw4YqhnoLcngyZYeNnQqztScTogYHAS6", // Meteora SOL/USDC
];

export const CURATED_RWA_POOLS: {
  address: string;
  symbol: string;
  name: string;
  assetClass: "Crypto" | "Tokenized Stock" | "Tokenized Index" | "Tokenized Gold";
}[] = [
  {
    address: "Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE",
    symbol: "SOL",
    name: "Solana (Orca SOL/USDC)",
    assetClass: "Crypto",
  },
  {
    address: "HxA6SKW5qA4o12fjVgTpXdq2YnZ5Zv1s7SB4FFomsyLM",
    symbol: "cbBTC",
    name: "Coinbase Wrapped BTC (Orca)",
    assetClass: "Crypto",
  },
  {
    address: "49iMatQtoyabsYAQc8GafVq6aeBFVDxSRH44oiatyyw6",
    symbol: "NVDAx",
    name: "NVIDIA xStock (Raydium CLMM)",
    assetClass: "Tokenized Stock",
  },
  {
    address: "8aDaBQkTrS6HVMjyc6EZebgdiaXhLYGriDWKWWp1NpFF",
    symbol: "TSLAx",
    name: "Tesla xStock (Raydium CLMM)",
    assetClass: "Tokenized Stock",
  },
  {
    address: "6truu3rZuiB9rKQg4VYC3Dt3QwV7DgwGqXrYUcrvnDDE",
    symbol: "SPYx",
    name: "S&P 500 xStock (Raydium CLMM)",
    assetClass: "Tokenized Index",
  },
  {
    address: "Gs8Vyw7UtsoD1yU8jQ36z7QF7rdme15zdXHPthnS17ss",
    symbol: "PAXG",
    name: "PAX Gold (Raydium CLMM)",
    assetClass: "Tokenized Gold",
  },
];

export async function fetchMultiPools(
  addresses: string[],
  category: PoolSummary["category"] = "bluechip"
): Promise<PoolSummary[]> {
  if (!addresses.length) return [];
  const joined = addresses.join(",");
  const resp = await cgFetch<{ data: RawPoolItem[] }>(
    `/onchain/networks/solana/pools/multi/${joined}`,
    60_000
  );
  return (resp.data ?? []).map((item) => parsePool(item, category));
}

export async function fetchSinglePool(address: string): Promise<PoolSummary> {
  const resp = await cgFetch<{ data: RawPoolItem }>(
    `/onchain/networks/solana/pools/${encodeURIComponent(address)}`,
    60_000
  );
  return parsePool(resp.data, "search");
}

export async function fetchTopSolanaDexPools(): Promise<PoolSummary[]> {
  const resp = await cgFetch<{ data: RawPoolItem[] }>(
    `/onchain/pools/megafilter?networks=solana&dexes=orca,raydium-clmm,meteora,raydium&reserve_in_usd_min=250000&reserve_in_usd_max=200000000&pool_created_hour_min=168&sort=h24_volume_usd_desc&page=1`,
    90_000
  );
  return (resp.data ?? [])
    .map((p) => parsePool(p, "bluechip"))
    // Filter out extreme micro-cap anomalies and spam pools with unrealistic TVL/volume ratios
    .filter(
      (p) =>
        Math.abs(p.priceChange24hPct) < 250 &&
        p.reserveUsd >= 250_000 &&
        p.reserveUsd <= 200_000_000 &&
        p.volume24hUsd >= 50_000
    )
    .slice(0, 14);
}

/**
 * Discover older, thin-liquidity / high-drawdown Solana pools for Survivorship-Bias-Free Backtesting.
 * Uses CoinGecko's exclusive Onchain Megafilter endpoint.
 */
export async function fetchLongTailCollapsedPools(): Promise<PoolSummary[]> {
  const resp = await cgFetch<{ data: RawPoolItem[] }>(
    `/onchain/pools/megafilter?networks=solana&reserve_in_usd_min=300&reserve_in_usd_max=30000&pool_created_hour_min=720&sort=h24_volume_usd_desc&page=1`,
    120_000
  );
  const pools = (resp.data ?? [])
    .map((p) => parsePool(p, "longtail"))
    // Filter out stable-stable pairs so backtester shows real volatile/dying token dynamics
    .filter((p) => {
      const upper = p.name.toUpperCase();
      return !(upper.includes("USDT") && upper.includes("USDC"));
    });
  return pools.slice(0, 10);
}

export async function searchSolanaPools(query: string): Promise<PoolSummary[]> {
  const q = query.trim();
  if (!q) return [];
  // If user pasted a 32-44 char Solana base58 address, try direct pool fetch first
  if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(q)) {
    try {
      const direct = await fetchSinglePool(q);
      return [direct];
    } catch {
      // Fallback to token/pool search
    }
  }
  const resp = await cgFetch<{ data: RawPoolItem[] }>(
    `/onchain/search/pools?query=${encodeURIComponent(q)}&network=solana&page=1`,
    60_000
  );
  return (resp.data ?? []).slice(0, 12).map((p) => parsePool(p, "search"));
}

export async function fetchPoolOhlcv(
  poolAddress: string,
  timeframe: "minute" | "hour" | "day" = "hour",
  aggregate = 4,
  limit = 180
): Promise<OhlcvCandle[]> {
  const safeLimit = Math.min(1000, Math.max(10, limit));
  const path = `/onchain/networks/solana/pools/${encodeURIComponent(
    poolAddress
  )}/ohlcv/${timeframe}?aggregate=${aggregate}&limit=${safeLimit}&currency=usd`;

  const resp = await cgFetch<{
    data?: { attributes?: { ohlcv_list?: number[][] } };
  }>(path, 90_000);

  const list = resp.data?.attributes?.ohlcv_list ?? [];
  return list
    .map((row) => ({
      timestamp: Number(row[0]),
      open: Number(row[1]),
      high: Number(row[2]),
      low: Number(row[3]),
      close: Number(row[4]),
      volumeUsd: Number(row[5] ?? 0),
    }))
    .filter((c) => Number.isFinite(c.close) && c.close > 0)
    .sort((a, b) => a.timestamp - b.timestamp);
}

export async function fetchPoolTrades(poolAddress: string): Promise<PoolTrade[]> {
  const resp = await cgFetch<{
    data?: {
      id: string;
      attributes: {
        block_timestamp: string;
        kind: "buy" | "sell";
        volume_in_usd: string;
        price_to_in_usd?: string;
        price_from_in_usd?: string;
        tx_hash: string;
      };
    }[];
  }>(`/onchain/networks/solana/pools/${encodeURIComponent(poolAddress)}/trades`, 30_000);

  return (resp.data ?? []).slice(0, 20).map((t) => ({
    id: t.id,
    timestamp: Math.floor(new Date(t.attributes.block_timestamp).getTime() / 1000),
    kind: t.attributes.kind === "sell" ? "sell" : "buy",
    volumeUsd: Number(t.attributes.volume_in_usd ?? 0) || 0,
    priceUsd:
      Number(t.attributes.price_to_in_usd ?? t.attributes.price_from_in_usd ?? 0) || 0,
    txHash: t.attributes.tx_hash,
  }));
}

export async function fetchSolanaTokenPricesUsd(
  mintAddresses: string[]
): Promise<Record<string, number>> {
  if (!mintAddresses.length) return {};
  const unique = Array.from(new Set(mintAddresses)).slice(0, 30);
  const resp = await cgFetch<{
    data?: { attributes?: { token_prices?: Record<string, string | null> } };
  }>(
    `/onchain/simple/networks/solana/token_price/${unique.join(",")}`,
    60_000
  );
  const raw = resp.data?.attributes?.token_prices ?? {};
  const out: Record<string, number> = {};
  for (const [mint, priceStr] of Object.entries(raw)) {
    const val = Number(priceStr);
    if (Number.isFinite(val) && val > 0) {
      out[mint] = val;
    }
  }
  return out;
}
