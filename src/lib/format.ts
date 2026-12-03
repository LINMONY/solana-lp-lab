export function formatUsd(value: number, compact = false): string {
  if (!Number.isFinite(value)) return "$0.00";
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";

  if (compact) {
    if (abs >= 1e9) return `${sign}$${(abs / 1e9).toFixed(2)}B`;
    if (abs >= 1e6) return `${sign}$${(abs / 1e6).toFixed(2)}M`;
    if (abs >= 1e3) return `${sign}$${(abs / 1e3).toFixed(1)}K`;
  }

  return `${sign}$${abs.toLocaleString("en-US", {
    minimumFractionDigits: abs >= 1000 ? 0 : 2,
    maximumFractionDigits: abs >= 1000 ? 0 : 2,
  })}`;
}

export function formatExactUsd(value: number): string {
  if (!Number.isFinite(value)) return "$0.00";
  const sign = value < 0 ? "-" : "";
  return `${sign}$${Math.abs(value).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

/**
 * Standard financial terminal price precision:
 * >= $1: 2 decimals ($71.46, $59,341.94)
 * $0.01 - $0.9999: 4 decimals ($0.0438)
 * < $0.01: 6 decimals or compact scientific
 */
export function formatPrice(price: number): string {
  if (!Number.isFinite(price) || price <= 0) return "$0.00";
  if (price >= 1) {
    return `$${price.toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }
  if (price >= 0.01) return `$${price.toFixed(4)}`;
  if (price >= 0.0001) return `$${price.toFixed(6)}`;
  return `$${price.toExponential(2)}`;
}

/**
 * Compute clean human-readable round tick values for Recharts Y axes
 * instead of ugly decimals like $109.888 / $93.436 / $78.436.
 */
export function computeNiceTicks(
  minVal: number,
  maxVal: number,
  tickCount = 5
): { domain: [number, number]; ticks: number[] } {
  if (!Number.isFinite(minVal) || !Number.isFinite(maxVal)) {
    return { domain: [0, 100], ticks: [0, 25, 50, 75, 100] };
  }
  let lo = Math.min(minVal, maxVal);
  let hi = Math.max(minVal, maxVal);
  if (hi - lo < 1e-12) {
    const pad = Math.max(Math.abs(lo) * 0.1, 1);
    lo -= pad;
    hi += pad;
  }

  const rawRange = hi - lo;
  const roughStep = rawRange / Math.max(2, tickCount - 1);
  const mag = Math.pow(10, Math.floor(Math.log10(roughStep)));
  const norm = roughStep / mag;
  const niceNorm = norm <= 1.2 ? 1 : norm <= 2.2 ? 2 : norm <= 5.2 ? 5 : 10;
  const step = niceNorm * mag;

  const niceLo = Math.floor(lo / step) * step;
  const niceHi = Math.ceil(hi / step) * step;
  const ticks: number[] = [];
  for (let v = niceLo; v <= niceHi + step * 0.25; v += step) {
    // Avoid floating point noise like 90.00000000000001
    ticks.push(Number(v.toPrecision(10)));
    if (ticks.length > 10) break;
  }
  return {
    domain: [ticks[0] ?? niceLo, ticks[ticks.length - 1] ?? niceHi],
    ticks,
  };
}

export function formatPct(value: number, showSign = true): string {
  if (!Number.isFinite(value)) return "0.00%";
  const sign = showSign && value > 0 ? "+" : "";
  return `${sign}${value.toFixed(2)}%`;
}

export function shortAddress(addr: string): string {
  if (!addr || addr.length < 10) return addr;
  return `${addr.slice(0, 4)}...${addr.slice(-4)}`;
}

export function getDexAppUrl(dexId: string, poolAddress: string): string {
  if (dexId.includes("orca")) {
    return `https://www.orca.so/pools?tokens=${poolAddress}`;
  }
  if (dexId.includes("raydium")) {
    return `https://raydium.io/clmm/create-position/?pool_id=${poolAddress}`;
  }
  if (dexId.includes("meteora")) {
    return `https://app.meteora.ag/dlmm/${poolAddress}`;
  }
  return `https://www.geckoterminal.com/solana/pools/${poolAddress}`;
}

export function getSolscanUrl(address: string, kind: "account" | "tx" = "account"): string {
  return `https://solscan.io/${kind}/${address}`;
}
