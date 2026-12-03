"use client";

import { BookOpen, Wallet } from "lucide-react";
import { formatUsd, shortAddress } from "@/lib/format";
import type { WalletSummary } from "@/lib/types";

export type ActiveTab = "lp" | "backtester" | "rwa";

interface HeaderProps {
  activeTab: ActiveTab;
  onTabChange: (tab: ActiveTab) => void;
  wallet: WalletSummary | null;
  onOpenWallet: () => void;
  onOpenMethodology: () => void;
}

export function Header({
  activeTab,
  onTabChange,
  wallet,
  onOpenWallet,
  onOpenMethodology,
}: HeaderProps) {
  const tabs: { id: ActiveTab; label: string }[] = [
    { id: "lp", label: "CLMM Planner" },
    { id: "backtester", label: "Backtester" },
    { id: "rwa", label: "Crypto & RWA" },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--rule-subtle)] bg-[var(--bg-surface)]/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1640px] flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6 lg:flex-nowrap">
        {/* Bespoke Geometric Brand Mark */}
        <div className="flex shrink-0 items-center gap-2.5">
          <svg
            width="30"
            height="30"
            viewBox="0 0 32 32"
            fill="none"
            aria-hidden="true"
            className="shrink-0"
          >
            <rect width="32" height="32" rx="8" fill="#11161D" />
            {/* Interlocking Concentrated Liquidity Range Bars + Curve */}
            <rect x="7" y="12" width="3.5" height="12" rx="1.75" fill="#475569" />
            <rect x="21.5" y="12" width="3.5" height="12" rx="1.75" fill="#475569" />
            <rect x="12.5" y="8" width="7" height="16" rx="2" fill="#0F6248" />
            <path
              d="M8.75 20.5 C12 19.5, 13.5 11.5, 16 11.5 C18.5 11.5, 20 19.5, 23.25 20.5"
              stroke="#FFFFFF"
              strokeWidth="2.1"
              strokeLinecap="round"
              fill="none"
            />
          </svg>
          <div className="flex items-baseline gap-2">
            <span className="font-serif-display text-[19px] font-semibold tracking-tight text-[var(--ink-primary)]">
              Solana LP Lab
            </span>
          </div>
        </div>

        {/* Modern Pill-in-Track Segmented Navigation */}
        <nav
          aria-label="Workbench sections"
          className="inline-flex items-center rounded-lg border border-[var(--rule-subtle)] bg-[var(--bg-canvas)] p-1"
        >
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => onTabChange(tab.id)}
                className={`btn-tactile rounded-md px-3.5 py-1.5 text-[13px] font-medium ${
                  active
                    ? "bg-[var(--bg-surface)] font-semibold text-[var(--ink-primary)] shadow-[0_1px_2px_rgba(17,22,29,0.08)]"
                    : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>

        {/* Refined Action Controls */}
        <div className="flex shrink-0 items-center gap-2">
          <button
            onClick={onOpenMethodology}
            className="btn-tactile flex items-center gap-1.5 rounded-lg border border-[var(--rule-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--ink-secondary)] hover:border-[var(--rule-medium)] hover:bg-[var(--bg-inset)] hover:text-[var(--ink-primary)]"
          >
            <BookOpen className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Formulas</span>
          </button>

          <button
            onClick={onOpenWallet}
            className={`btn-tactile flex items-center gap-2 rounded-lg border px-3.5 py-1.5 text-xs font-semibold ${
              wallet
                ? "border-[var(--semantic-profit)]/40 bg-[var(--semantic-profit-soft)] text-[var(--semantic-profit)] hover:bg-[#d5ece3]"
                : "border-[#11161d] bg-[#11161d] text-[var(--bg-surface)] shadow-[0_1px_2px_rgba(17,22,29,0.16)] hover:bg-[#222b37]"
            }`}
          >
            <Wallet className="h-3.5 w-3.5" />
            {wallet ? (
              <span className="font-mono-num">
                {shortAddress(wallet.address)} · {formatUsd(wallet.totalUsd, true)}
              </span>
            ) : (
              <span>Connect Wallet</span>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
