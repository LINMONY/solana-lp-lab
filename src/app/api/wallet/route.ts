import { NextRequest, NextResponse } from "next/server";
import { fetchSolanaWalletSummary, isValidSolanaAddress } from "@/lib/solana";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const address = (req.nextUrl.searchParams.get("address") ?? "").trim();
    if (!address || !isValidSolanaAddress(address)) {
      return NextResponse.json(
        { error: "Please provide a valid Solana mainnet wallet address." },
        { status: 400 }
      );
    }
    const summary = await fetchSolanaWalletSummary(address);
    return NextResponse.json(summary);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to fetch Solana wallet balances";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
