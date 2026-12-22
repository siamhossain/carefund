import { ChevronLeft } from "lucide-react";
import Link from "next/link";

/** App-style screen title with a round back button, used by the donor sub-screens. */
export function ScreenHeader({ title, subtitle, back = "/donor", children }: {
  title: string; subtitle?: string; back?: string; children?: React.ReactNode;
}) {
  return (
    <div className="mb-5 flex items-center gap-3">
      <Link href={back} aria-label="Back"
        className="glass grid size-10 shrink-0 place-items-center rounded-full! transition hover:bg-white/[0.08] active:scale-95">
        <ChevronLeft className="size-5" />
      </Link>
      <div className="min-w-0 flex-1">
        <h1 className="truncate text-xl font-bold sm:text-2xl">{title}</h1>
        {subtitle && <p className="truncate text-xs text-muted-foreground sm:text-sm">{subtitle}</p>}
      </div>
      {children && <div className="flex shrink-0 items-center gap-2">{children}</div>}
    </div>
  );
}
