import { fetchSolanaTokenPricesUsd } from "./coingecko";
import type { WalletSummary, WalletTokenHolding } from "./types";

const FALLBACK_RPCS = [
  "https://api.mainnet-beta.solana.com",
  "https://solana-rpc.publicnode.com",
];
const WSOL_MINT = "So11111111111111111111111111111111111111112";
const TOKEN_PROGRAM_ID = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const TOKEN_2022_PROGRAM_ID = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";

const KNOWN_MINTS: Record<string, { symbol: string; name: string }> = {
  [WSOL_MINT]: { symbol: "SOL", name: "Solana" },
  EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: { symbol: "USDC", name: "USD Coin" },
  Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: { symbol: "USDT", name: "Tether USD" },
  JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN: { symbol: "JUP", name: "Jupiter" },
  cbbtcf3aa214zXHbiAZQwf4122FBYbraNdFqgw4iMij: { symbol: "cbBTC", name: "Coinbase Wrapped BTC" },
  mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So: { symbol: "mSOL", name: "Marinade SOL" },
  J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn: { symbol: "JitoSOL", name: "Jito Staked SOL" },
  DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263: { symbol: "BONK", name: "Bonk" },
};

async function solanaRpc<T>(method: string, params: unknown[]): Promise<T> {
  const urls = Array.from(
    new Set([process.env.SOLANA_RPC_URL, ...FALLBACK_RPCS].filter(Boolean) as string[])
  );
  let lastErr = "Solana RPC unavailable";

  for (const rpcUrl of urls) {
    try {
      const res = await fetch(rpcUrl, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method,
          params,
        }),
        cache: "no-store",
      });
      if (!res.ok) {
        lastErr = `Solana RPC HTTP ${res.status}`;
        continue;
      }
      const json = (await res.json()) as { result?: T; error?: { message?: string } };
      if (json.error) {
        lastErr = json.error.message || "Solana RPC returned an error";
        continue;
      }
      return json.result as T;
    } catch (e) {
      lastErr = e instanceof Error ? e.message : "Network error";
    }
  }
  throw new Error(lastErr);
}

export function isValidSolanaAddress(address: string): boolean {
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address.trim());
}

interface ParsedAccountInfo {
  account: {
    data: {
      parsed?: {
        info?: {
          mint?: string;
          tokenAmount?: { uiAmount?: number | null };
        };
      };
    };
  };
}

export async function fetchSolanaWalletSummary(address: string): Promise<WalletSummary> {
  const cleanAddr = address.trim();
  if (!isValidSolanaAddress(cleanAddr)) {
    throw new Error("Invalid Solana base58 wallet address.");
  }

  const [balanceResp, splResp, token2022Resp] = await Promise.all([
    solanaRpc<{ context: { slot: number }; value: number }>("getBalance", [
      cleanAddr,
      { commitment: "confirmed" },
    ]),
    solanaRpc<{ value: ParsedAccountInfo[] }>("getTokenAccountsByOwner", [
      cleanAddr,
      { programId: TOKEN_PROGRAM_ID },
      { encoding: "jsonParsed", commitment: "confirmed" },
    ]).catch(() => ({ value: [] as ParsedAccountInfo[] })),
    solanaRpc<{ value: ParsedAccountInfo[] }>("getTokenAccountsByOwner", [
      cleanAddr,
      { programId: TOKEN_2022_PROGRAM_ID },
      { encoding: "jsonParsed", commitment: "confirmed" },
    ]).catch(() => ({ value: [] as ParsedAccountInfo[] })),
  ]);

  const solBalance = (balanceResp.value ?? 0) / 1e9;
  const slot = balanceResp.context?.slot ?? 0;

  const balancesByMint = new Map<string, number>();
  for (const item of [...(splResp.value ?? []), ...(token2022Resp.value ?? [])]) {
    const info = item.account?.data?.parsed?.info;
    const mint = info?.mint;
    const amt = info?.tokenAmount?.uiAmount ?? 0;
    if (mint && amt > 0) {
      balancesByMint.set(mint, (balancesByMint.get(mint) ?? 0) + amt);
    }
  }

  const allMints = [WSOL_MINT, ...Array.from(balancesByMint.keys())];
  const prices = await fetchSolanaTokenPricesUsd(allMints).catch(
    () => ({} as Record<string, number>)
  );

  const solPriceUsd = prices[WSOL_MINT] ?? 0;
  const solValueUsd = solBalance * solPriceUsd;

  const holdings: WalletTokenHolding[] = [];
  for (const [mint, amount] of balancesByMint.entries()) {
    const priceUsd = prices[mint] ?? 0;
    const valueUsd = amount * priceUsd;
    const meta = KNOWN_MINTS[mint];
    holdings.push({
      mint,
      symbol: meta?.symbol ?? `${mint.slice(0, 4)}..${mint.slice(-3)}`,
      name: meta?.name ?? "SPL Token",
      amount,
      priceUsd,
      valueUsd,
    });
  }

  holdings.sort((a, b) => b.valueUsd - a.valueUsd || b.amount - a.amount);
  const splTotalUsd = holdings.reduce((acc, h) => acc + h.valueUsd, 0);

  return {
    address: cleanAddr,
    solBalance,
    solPriceUsd,
    solValueUsd,
    totalUsd: solValueUsd + splTotalUsd,
    holdings: holdings.slice(0, 12),
    slot,
  };
}
