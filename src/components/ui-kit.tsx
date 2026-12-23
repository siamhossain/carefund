import { ChevronLeft, ChevronRight, Download, type LucideIcon } from "lucide-react";
import Link from "next/link";

import { cn } from "cn";

import { buttonVariants } from "@/components/ui/button";

/** Page title with optional gradient eyebrow and right-side actions. */
export function PageHeader({ eyebrow, title, description, children }: {
  eyebrow?: string; title: string; description?: string; children?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        {eyebrow && <div className="text-teal-300 text-xs font-semibold tracking-widest uppercase">{eyebrow}</div>}
        <h1 className="mt-1 text-2xl font-bold sm:text-3xl">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      </div>
      {children && <div className="flex flex-wrap items-end gap-2">{children}</div>}
    </div>
  );
}

const tones = {
  teal: "bg-teal-400/12 text-teal-300 ring-teal-300/30 shadow-teal-500/20",
  sky: "bg-sky-400/12 text-sky-300 ring-sky-300/30 shadow-sky-500/20",
  blue: "bg-blue-500/15 text-blue-300 ring-blue-300/30 shadow-blue-500/20",
  green: "bg-green-400/12 text-green-300 ring-green-300/30 shadow-green-500/20",
} as const;
export type Tone = keyof typeof tones;

export function IconBadge({ icon: Icon, tone = "teal" }: { icon: LucideIcon; tone?: Tone }) {
  return (
    <span className={`grid size-10 shrink-0 place-items-center rounded-xl ring-1 shadow-lg ${tones[tone]}`}>
      <Icon className="size-5" />
    </span>
  );
}

/** `detail`: smaller number, larger and bolder text, for tiles whose explanation matters as much as the figure. */
export function StatTile({ icon, tone, label, value, hint, detail = false, valueClass = "" }: {
  icon: LucideIcon; tone?: Tone; label: string; value: string; hint?: string; detail?: boolean; valueClass?: string;
}) {
  return (
    <div className="glass flex flex-col items-start gap-2 p-3 sm:flex-row sm:gap-4 sm:p-4">
      <IconBadge icon={icon} tone={tone} />
      <div className="min-w-0">
        <div className={detail ? "text-sm font-semibold" : "text-xs text-muted-foreground"}>{label}</div>
        <div className={`font-display mt-0.5 truncate font-semibold tabular-nums ${detail ? "text-base sm:text-lg" : "text-lg sm:text-xl"} ${valueClass}`}>{value}</div>
        {hint && <div className={`mt-0.5 whitespace-pre-line ${detail ? "text-[13px] leading-snug font-medium text-foreground/70" : "text-xs text-muted-foreground"}`}>{hint}</div>}
      </div>
    </div>
  );
}

export function Panel({ title, action, children, className = "" }: {
  title?: string; action?: React.ReactNode; children: React.ReactNode; className?: string;
}) {
  return (
    <section className={`glass p-5 ${className}`}>
      {(title || action) && (
        <div className="mb-4 flex items-center justify-between gap-3">
          {title && <h2 className="text-base font-semibold">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

/** Circular progress (0–1) drawn with a gradient stroke. */
export function ProgressRing({ value, size = 148, label, sublabel }: { value: number; size?: number; label: string; sublabel?: string }) {
  const stroke = 12;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value));
  return (
    <div className="relative grid place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <defs>
          <linearGradient id="ring" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" style={{ stopColor: "var(--chart-4)" }} />
            <stop offset="55%" style={{ stopColor: "var(--primary)" }} />
            <stop offset="100%" style={{ stopColor: "var(--chart-2)" }} />
          </linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" style={{ stroke: "var(--muted)" }} strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="url(#ring)" strokeWidth={stroke}
          strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - v)} />
      </svg>
      <div className="absolute text-center">
        <div className="font-display text-2xl font-bold tabular-nums">{label}</div>
        {sublabel && <div className="text-xs text-muted-foreground">{sublabel}</div>}
      </div>
    </div>
  );
}

/** Thin horizontal gradient bar (0–1). */
export function ProgressBar({ value }: { value: number }) {
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-ink/10">
      <div className="h-full rounded-full bg-gradient-to-r from-teal-400 to-sky-400" style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%` }} />
    </div>
  );
}

/** "Download CSV" as an outline button, so it lines up with the inputs and buttons beside it. */
export function CsvLink({ href, label = "Download CSV" }: { href: string; label?: string }) {
  return (
    <a href={href} download className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>
      <Download /> {label}
    </a>
  );
}

/** Reads `?page=` (1-based) and clamps it to the pages that exist. */
export function pageFrom(q: Record<string, string | string[] | undefined>, total: number, perPage: number) {
  const pages = Math.max(1, Math.ceil(total / perPage));
  const n = Number(typeof q.page === "string" ? q.page : 1);
  const page = Number.isInteger(n) ? Math.min(Math.max(n, 1), pages) : 1;
  return { page, pages, skip: (page - 1) * perPage };
}

/** Previous / Next links with "Page X of Y"; hidden when everything fits on one page. */
export function Pagination({ base, page, pages }: { base: string; page: number; pages: number }) {
  if (pages <= 1) return null;
  // `base` may already carry a query (e.g. "?month=2026-12"); keep it and add the page.
  const href = (p: number) => (p === 1 ? base : `${base}${base.includes("?") ? "&" : "?"}page=${p}`);
  const btn = cn(buttonVariants({ variant: "outline", size: "sm" }));
  const off = `${btn} pointer-events-none opacity-40`;
  return (
    <nav aria-label="Pages" className="flex items-center justify-between gap-3 text-sm">
      {page > 1 ? <Link href={href(page - 1)} className={btn}><ChevronLeft /> Previous</Link> : <span aria-hidden className={off}><ChevronLeft /> Previous</span>}
      <span className="text-muted-foreground tabular-nums">Page {page} of {pages}</span>
      {page < pages ? <Link href={href(page + 1)} className={btn}>Next <ChevronRight /></Link> : <span aria-hidden className={off}>Next <ChevronRight /></span>}
    </nav>
  );
}
