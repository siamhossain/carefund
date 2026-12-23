import { HeartPulse } from "lucide-react";
import Link from "next/link";

/** Logo + name. With `href` it is a link home (the dashboard), like most apps. */
export function Brand({ subtitle, href }: { subtitle?: string; href?: string }) {
  const content = (
    <>
      <span className="bg-brand grid size-9 place-items-center rounded-xl shadow-sm">
        <HeartPulse className="size-5 text-white" />
      </span>
      <span className="leading-tight">
        <span className="font-display gradient-text block text-lg font-bold">CareFund</span>
        {subtitle && <span className="block text-xs text-muted-foreground">{subtitle}</span>}
      </span>
    </>
  );
  return href ? (
    <Link href={href} aria-label="CareFund home" className="flex items-center gap-3">
      {content}
    </Link>
  ) : (
    <div className="flex items-center gap-3">{content}</div>
  );
}
