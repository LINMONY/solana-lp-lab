"use client";

import { useState } from "react";
import { CheckCircle2, ExternalLink, Loader2, Wallet, X } from "lucide-react";
import { formatExactUsd, formatPrice, getSolscanUrl, shortAddress } from "@/lib/format";
import type { WalletSummary } from "@/lib/types";

interface SolanaProvider {
  isPhantom?: boolean;
  isSolflare?: boolean;
  connect: () => Promise<{ publicKey: { toString: () => string } }>;
}

declare global {
  interface Window {
    solana?: SolanaProvider;
    phantom?: { solana?: SolanaProvider };
    solflare?: SolanaProvider;
  }
}

interface WalletModalProps {
  open: boolean;
  onClose: () => void;
  wallet: WalletSummary | null;
  onWalletLoaded: (wallet: WalletSummary | null) => void;
  onApplyDeposit: (usd: number) => void;
}

const DEMO_PUBLIC_ADDRESS = "86xCnPeV69n6t3DnyGvkKobf9FdN2H9oiVDdaMpo2MMY";

export function WalletModal({
  open,
  onClose,
  wallet,
  onWalletLoaded,
  onApplyDeposit,
}: WalletModalProps) {
  const [addressInput, setAddressInput] = useState(wallet?.address ?? "");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  async function inspectAddress(addr: string) {
    const clean = addr.trim();
    if (!clean) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/wallet?address=${encodeURIComponent(clean)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to load Solana wallet");
      onWalletLoaded(data as WalletSummary);
      setAddressInput(clean);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to inspect wallet");
    } finally {
      setLoading(false);
    }
  }

  async function connectBrowserWallet() {
    setError(null);
    const provider = window.phantom?.solana ?? window.solana ?? window.solflare;
    if (!provider) {
      setError(
        "No Solana browser extension (Phantom or Solflare) detected. Paste any public Solana mainnet address below or load the public mainnet demo."
      );
      return;
    }
    try {
      setLoading(true);
      const resp = await provider.connect();
      await inspectAddress(resp.publicKey.toString());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Wallet connection cancelled");
      setLoading(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Solana Mainnet Wallet Inspector"
      className="fixed inset-0 z-50 flex justify-end bg-[#11161d]/40"
    >
      <div className="flex h-full w-full max-w-md flex-col border-l border-[var(--rule-subtle)] bg-[var(--bg-surface)] shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-[var(--rule-subtle)] px-6 py-5">
          <div>
            <h2 className="font-serif-display text-xl font-semibold text-[var(--ink-primary)]">
              Solana Mainnet Wallet
            </h2>
            <p className="mt-1 text-xs text-[var(--ink-secondary)]">
              Connect Phantom/Solflare or inspect any public Solana address via Mainnet RPC and
              CoinGecko Onchain Token Pricing.
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close wallet drawer"
            className="btn-tactile rounded-lg border border-[var(--rule-subtle)] p-1.5 text-[var(--ink-secondary)] hover:bg-[var(--bg-rail)] hover:text-[var(--ink-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              onClick={connectBrowserWallet}
              disabled={loading}
              className="btn-tactile flex items-center justify-center gap-2 rounded-lg border border-[var(--ink-primary)] bg-[var(--ink-primary)] px-3.5 py-2.5 text-xs font-semibold text-[var(--bg-surface)] hover:bg-[#2c2a26] disabled:opacity-50"
            >
              {loading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Wallet className="h-3.5 w-3.5" />
              )}
              Connect extension
            </button>
            <button
              onClick={() => inspectAddress(DEMO_PUBLIC_ADDRESS)}
              disabled={loading}
              className="btn-tactile rounded-lg border border-[var(--accent-signal)]/40 bg-[var(--accent-signal-soft)] px-3.5 py-2.5 text-xs font-semibold text-[var(--accent-signal)] hover:bg-[var(--accent-signal)] hover:text-[var(--bg-surface)] disabled:opacity-50"
            >
              Load Public Mainnet Demo
            </button>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              inspectAddress(addressInput);
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={addressInput}
              onChange={(e) => setAddressInput(e.target.value)}
              placeholder="Paste any Solana mainnet address..."
              className="font-mono-num flex-1 rounded-lg border border-[var(--rule-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)]"
            />
            <button
              type="submit"
              disabled={loading || !addressInput.trim()}
              className="btn-tactile rounded-lg border border-[var(--rule-medium)] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-semibold text-[var(--ink-primary)] hover:bg-[var(--bg-rail)] disabled:opacity-40"
            >
              Inspect
            </button>
          </form>

          {error && (
            <div className="border border-[var(--semantic-loss)] bg-[var(--semantic-loss-soft)] p-3 text-xs text-[var(--semantic-loss)]">
              {error}
            </div>
          )}

          {wallet && (
            <div className="border-t border-[var(--rule-subtle)] pt-4">
              <div className="flex items-baseline justify-between gap-2 pb-3">
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--semantic-profit)]">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span className="font-mono-num">{shortAddress(wallet.address)}</span>
                    <a
                      href={getSolscanUrl(wallet.address)}
                      target="_blank"
                      rel="noreferrer"
                      aria-label="View on Solscan"
                      className="text-[var(--ink-muted)] hover:text-[var(--ink-primary)]"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                  <div className="mt-0.5 font-mono-num text-xs text-[var(--ink-muted)]">
                    Solana Mainnet Slot #{wallet.slot.toLocaleString("en-US")}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xs text-[var(--ink-muted)]">Total priced value</div>
                  <div className="font-mono-num text-xl font-semibold text-[var(--ink-primary)]">
                    {formatExactUsd(wallet.totalUsd)}
                  </div>
                </div>
              </div>

              <div className="divide-y divide-[var(--rule-subtle)] border-y border-[var(--rule-subtle)]">
                <div className="flex items-center justify-between py-2.5 text-xs">
                  <div>
                    <span className="font-semibold text-[var(--ink-primary)]">SOL</span>
                    <span className="font-mono-num ml-2 text-[var(--ink-secondary)]">
                      {wallet.solBalance.toFixed(4)} @ {formatPrice(wallet.solPriceUsd)}
                    </span>
                  </div>
                  <span className="font-mono-num font-semibold text-[var(--semantic-profit)]">
                    {formatExactUsd(wallet.solValueUsd)}
                  </span>
                </div>

                {wallet.holdings.map((h) => (
                  <div key={h.mint} className="flex items-center justify-between py-2 text-xs">
                    <div>
                      <span className="font-medium text-[var(--ink-primary)]">{h.symbol}</span>
                      <span className="font-mono-num ml-2 text-xs text-[var(--ink-muted)]">
                        {h.amount.toLocaleString("en-US", { maximumFractionDigits: 4 })}
                      </span>
                    </div>
                    <span className="font-mono-num text-[var(--ink-secondary)]">
                      {h.valueUsd > 0 ? formatExactUsd(h.valueUsd) : "—"}
                    </span>
                  </div>
                ))}
              </div>

              <div className="mt-4 flex items-center justify-between gap-2">
                <button
                  onClick={() => onWalletLoaded(null)}
                  className="text-xs font-medium text-[var(--ink-secondary)] underline underline-offset-4 hover:text-[var(--semantic-loss)]"
                >
                  Disconnect
                </button>
                {wallet.totalUsd >= 100 && (
                  <button
                    onClick={() => {
                      onApplyDeposit(Math.min(100_000, Math.round(wallet.totalUsd * 0.25)));
                      onClose();
                    }}
                    className="btn-tactile rounded-lg border border-[var(--semantic-profit)] bg-[var(--semantic-profit)] px-3.5 py-2 text-xs font-semibold text-[var(--bg-surface)] hover:opacity-95"
                  >
                    Use 25% as deposit (
                    {formatExactUsd(Math.min(100_000, Math.round(wallet.totalUsd * 0.25)))})
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
