"use client";

interface WindowOption {
  days: number;
  label: string;
}

interface WindowSelectorProps {
  value: number;
  onChange: (days: number) => void;
  options?: WindowOption[];
  ariaLabel?: string;
}

const DEFAULT_OPTIONS: WindowOption[] = [
  { days: 7, label: "7D" },
  { days: 30, label: "30D" },
  { days: 90, label: "90D" },
  { days: 180, label: "180D" },
];

export function WindowSelector({
  value,
  onChange,
  options = DEFAULT_OPTIONS,
  ariaLabel = "History window",
}: WindowSelectorProps) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className="inline-flex items-center rounded-lg border border-[var(--rule-subtle)] bg-[var(--bg-canvas)] p-0.5"
    >
      {options.map((opt) => {
        const active = value === opt.days;
        return (
          <button
            key={opt.days}
            type="button"
            onClick={() => onChange(opt.days)}
            className={`btn-tactile font-mono-num rounded-md px-2.5 py-1 text-xs font-medium ${
              active
                ? "bg-[var(--bg-surface)] font-semibold text-[var(--ink-primary)] shadow-[0_1px_2px_rgba(17,22,29,0.08)]"
                : "text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
