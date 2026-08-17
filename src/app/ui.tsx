import type { ReactNode, SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement>;

function base(props: IconProps) {
  return {
    viewBox: "0 0 24 24",
    fill: "none" as const,
    stroke: "currentColor",
    strokeWidth: 1.6,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    ...props,
  };
}

export function LeafIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M5 19c7-1 11-6 12-13-8 0-13 4-13 12 0 .5.02 1 .06 1.5" />
      <path d="M6.5 17.5c2-4 4.5-7.5 10-10.5" />
    </svg>
  );
}

export function DropletIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M12 3.5s6 6.7 6 11a6 6 0 1 1-12 0c0-4.3 6-11 6-11Z" />
    </svg>
  );
}

export function BowlIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M4 12h16a8 7 0 0 1-16 0Z" />
      <path d="M9 12c0-2.5 1-4.5 3-6 2 1.5 3 3.5 3 6" />
    </svg>
  );
}

export function CalendarIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <rect x="4" y="5.5" width="16" height="14.5" rx="2.5" />
      <path d="M4 10h16M8 3.5v3M16 3.5v3" />
    </svg>
  );
}

export function BellIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M6 10a6 6 0 0 1 12 0c0 4 1.5 5.5 2 6H4c.5-.5 2-2 2-6Z" />
      <path d="M9.5 19a2.5 2.5 0 0 0 5 0" />
    </svg>
  );
}

export function ChatIcon(props: IconProps) {
  return (
    <svg {...base(props)}>
      <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-4.5 4v-4H6.5A2.5 2.5 0 0 1 4 13.5v-8Z" />
    </svg>
  );
}

export function FormIcon({ form }: { form: string | null }) {
  if (form === "drink") {
    return (
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-green-soft text-green">
        <DropletIcon className="h-4 w-4" />
      </span>
    );
  }
  if (form === "food") {
    return (
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gold-soft text-gold">
        <BowlIcon className="h-4 w-4" />
      </span>
    );
  }
  return (
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-sunken text-ink-muted">
      <LeafIcon className="h-4 w-4" />
    </span>
  );
}

const pillTones = {
  neutral: "bg-surface-sunken text-ink-secondary",
  gold: "bg-gold-soft text-gold",
  green: "bg-green-soft text-green",
  terracotta: "bg-terracotta-soft text-terracotta",
} as const;

export function Pill({ children, tone = "neutral" }: { children: ReactNode; tone?: keyof typeof pillTones }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-medium whitespace-nowrap ${pillTones[tone]}`}>
      {children}
    </span>
  );
}

/** Trend view: unbounded z-score, shown as a signed sigma badge, not a bar. */
export function ZScoreBadge({ value }: { value: number | null }) {
  if (value === null) return <span className="text-[13px] text-ink-muted">belum cukup data</span>;
  const positive = value >= 0;
  return (
    <span className={`tabular inline-flex items-center gap-1 text-[13px] font-medium ${positive ? "text-green" : "text-terracotta"}`}>
      {positive ? "▲" : "▼"} {positive ? "+" : ""}
      {value.toFixed(1)}σ
    </span>
  );
}

/** Opportunity view: min-max normalized to 0-1, shown as a 0-100 meter — a different shape on purpose, so the two scores can never be mistaken for each other. */
export function ScoreMeter({ value }: { value: number | null }) {
  if (value === null) return <span className="text-[13px] text-ink-muted">belum cukup data</span>;
  const pct = Math.round(value * 100);
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-16 overflow-hidden rounded-full bg-surface-sunken">
        <div className="h-full rounded-full bg-green" style={{ width: `${pct}%` }} />
      </div>
      <span className="tabular text-[13px] font-medium text-ink">{pct}</span>
    </div>
  );
}
