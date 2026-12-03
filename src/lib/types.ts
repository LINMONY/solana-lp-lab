export type DexId =
  | "orca"
  | "raydium-clmm"
  | "raydium"
  | "meteora"
  | "meteora-damm-v2"
  | "pumpswap"
  | string;

export interface PoolSummary {
  id: string;
  address: string;
  name: string;
  dexId: DexId;
  dexName: string;
  baseTokenAddress: string;
  baseSymbol: string;
  quoteTokenAddress: string;
  quoteSymbol: string;
  basePriceUsd: number;
  quotePriceUsd: number;
  priceBaseInQuote: number;
  reserveUsd: number;
  volume24hUsd: number;
  priceChange24hPct: number;
  txCount24h: number;
  poolCreatedAt: string | null;
  estimatedFeeTierPct: number;
  category?: "bluechip" | "rwa" | "longtail" | "search";
  survivalTag?: "healthy" | "volatile" | "collapsed";
}

export interface OhlcvCandle {
  timestamp: number; // unix seconds
  open: number;
  high: number;
  low: number;
  close: number;
  volumeUsd: number;
}

export interface PoolTrade {
  id: string;
  timestamp: number;
  kind: "buy" | "sell";
  volumeUsd: number;
  priceUsd: number;
  txHash: string;
}

export interface LpSimulationInput {
  depositUsd: number;
  lowerPrice: number;
  upperPrice: number;
  feeTierPct: number; // e.g. 0.04 for 0.04%
  poolTvlUsd: number;
  activeTvlShare?: number; // fraction of TVL concentrated around active price, default 0.35
}

export interface LpSimulationPoint {
  timestamp: number;
  dateLabel: string;
  price: number;
  lowerPrice: number;
  upperPrice: number;
  inRange: boolean;
  inRangeRatio: number;
  lpValueWithoutFees: number;
  cumulativeFeesUsd: number;
  lpTotalValue: number;
  hodlValue: number;
  baseOnlyHodlValue: number;
  impermanentLossUsd: number;
  impermanentLossPct: number;
  candleFeeUsd: number;
  volumeUsd: number;
}

export interface LpSimulationResult {
  initialPrice: number;
  finalPrice: number;
  initialBaseAmount: number;
  initialQuoteAmount: number;
  initialBaseRatioPct: number;
  capitalEfficiencyMultiplier: number;
  effectiveFeeMultiplier: number;
  timeInRangePct: number;
  daysAnalyzed: number;
  finalLpValueWithoutFees: number;
  totalFeesEarnedUsd: number;
  finalLpTotalValue: number;
  finalHodlValue: number;
  finalBaseOnlyHodlValue: number;
  netPnlUsd: number;
  netPnlPct: number;
  impermanentLossUsd: number;
  impermanentLossPct: number;
  alphaVsHodlUsd: number;
  alphaVsHodlPct: number;
  estimatedFeeAprPct: number;
  netAnnualizedAprPct: number;
  maxDrawdownPct: number;
  breakEvenDays: number | null;
  series: LpSimulationPoint[];
}

export type BacktestStrategyType =
  | "rsi_mean_reversion"
  | "ema_crossover"
  | "donchian_breakout"
  | "dca";

export interface BacktestStrategyConfig {
  strategy: BacktestStrategyType;
  initialCapitalUsd: number;
  poolFeeBps: number;
  baseSlippageBps: number;
  priorityFeeUsd: number;
  poolTvlUsd: number;
  // Strategy-specific params
  rsiPeriod?: number;
  rsiOversold?: number;
  rsiOverbought?: number;
  emaFast?: number;
  emaSlow?: number;
  breakoutWindow?: number;
  dcaIntervalBars?: number;
}

export interface BacktestTrade {
  index: number;
  timestamp: number;
  dateLabel: string;
  side: "BUY" | "SELL";
  marketPrice: number;
  executedPrice: number;
  tradeUsd: number;
  feeUsd: number;
  slippageBps: number;
  slippageUsd: number;
  priorityFeeUsd: number;
  reason: string;
  pnlUsd?: number;
  pnlPct?: number;
}

export interface BacktestEquityPoint {
  timestamp: number;
  dateLabel: string;
  price: number;
  netEquityUsd: number;
  grossEquityUsd: number;
  hodlEquityUsd: number;
  drawdownPct: number;
  signal?: "BUY" | "SELL" | null;
}

export interface BacktestResult {
  initialCapitalUsd: number;
  finalNetEquityUsd: number;
  finalGrossEquityUsd: number;
  finalHodlEquityUsd: number;
  netReturnPct: number;
  grossReturnPct: number;
  hodlReturnPct: number;
  frictionDragUsd: number;
  frictionDragPct: number;
  totalFeesUsd: number;
  totalSlippageUsd: number;
  totalPriorityFeesUsd: number;
  avgSlippageBps: number;
  maxDrawdownPct: number;
  hodlMaxDrawdownPct: number;
  sharpeRatio: number;
  tradeCount: number;
  closedRoundTrips: number;
  winRatePct: number;
  profitFactor: number | null;
  poolPeakToTroughDropPct: number;
  survivalWarning: string | null;
  trades: BacktestTrade[];
  series: BacktestEquityPoint[];
}

export interface RwaAssetMetrics {
  symbol: string;
  name: string;
  assetClass: "Crypto" | "Tokenized Stock" | "Tokenized Index" | "Tokenized Gold";
  poolAddress: string;
  dexName: string;
  currentPriceUsd: number;
  reserveUsd: number;
  volume24hUsd: number;
  periodReturnPct: number;
  annualizedVolPct: number;
  maxDrawdownPct: number;
  sharpeRatio: number;
  volToTvlRatio: number;
  lpEfficiencyScore: number; // Volume/TVL adjusted for volatility
  normalizedSeries: { dateLabel: string; timestamp: number; indexed: number }[];
}

export interface RwaComparisonResult {
  days: number;
  assets: RwaAssetMetrics[];
  correlationMatrix: {
    symbols: string[];
    values: number[][];
  };
}

export interface WalletTokenHolding {
  mint: string;
  symbol: string;
  name: string;
  amount: number;
  priceUsd: number;
  valueUsd: number;
}

export interface WalletSummary {
  address: string;
  solBalance: number;
  solPriceUsd: number;
  solValueUsd: number;
  totalUsd: number;
  holdings: WalletTokenHolding[];
  slot: number;
}
