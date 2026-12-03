"use client";

import { ExternalLink } from "lucide-react";

export function Footer() {
  return (
    <footer className="border-t border-[var(--rule-subtle)] bg-[var(--bg-surface)] py-4">
      <div className="mx-auto flex max-w-[1640px] flex-wrap items-center justify-between gap-3 px-4 text-xs text-[var(--ink-secondary)] sm:px-6">
        <div className="flex flex-wrap items-center gap-4">
          <span className="font-serif-display text-sm font-semibold text-[var(--ink-primary)]">
            Solana LP Lab
          </span>
          <a
            href="https://www.coingecko.com/en/api"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 font-semibold text-[var(--semantic-profit)] underline decoration-[var(--semantic-profit)]/35 underline-offset-4 hover:text-[var(--ink-primary)]"
          >
            Data powered by CoinGecko API
            <ExternalLink className="h-3 w-3" />
          </a>
          <a
            href="https://www.geckoterminal.com/solana/pools"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 text-[var(--ink-secondary)] underline decoration-[var(--rule-medium)] underline-offset-4 hover:text-[var(--ink-primary)]"
          >
            On-chain data via GeckoTerminal
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
        <p className="text-xs text-[var(--ink-muted)]">
          Quantitative simulation for research and risk visibility only; not financial advice.
        </p>
      </div>
    </footer>
  );
}
