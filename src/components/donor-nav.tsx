"use client";

import { Landmark, LayoutDashboard, Users } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const ITEMS = [
  { href: "/donor", label: "Dashboard", icon: LayoutDashboard },
  { href: "/donor/fund", label: "Fund", icon: Landmark },
  { href: "/donor/donors", label: "Donors", icon: Users },
] as const;

const isActive = (path: string, href: string) => (href === "/donor" ? path === href : path.startsWith(href));

/** Segmented tabs for the header (tablet and up). */
export function DonorNav() {
  const path = usePathname();
  return (
      <nav aria-label="Donor sections" className="hidden rounded-full bg-white/5 p-1 ring-1 ring-white/10 sm:flex">
        {ITEMS.map(({ href, label, icon: Icon }) => {
          const active = isActive(path, href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={`flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-medium transition ${
                active ? "bg-brand text-white shadow-[0_0_20px_-6px] shadow-teal-400/60" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Icon className="size-4" /> {label}
            </Link>
          );
        })}
      </nav>
  );
}

/**
 * App-style bottom tab bar for phones. Render it outside the header: a backdrop-filter on an
 * ancestor would pin "fixed" to that ancestor instead of the screen.
 */
export function DonorBottomBar() {
  const path = usePathname();
  return (
      <nav
        aria-label="Donor sections"
        className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-3 border-t border-white/10 bg-[#071A1F]/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl sm:hidden"
      >
        {ITEMS.map(({ href, label, icon: Icon }) => {
          const active = isActive(path, href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={`flex flex-col items-center gap-1 py-2.5 text-xs font-medium ${active ? "text-teal-300" : "text-muted-foreground"}`}
            >
              <Icon className={`size-5 ${active ? "drop-shadow-[0_0_8px_rgb(45_212_191/0.7)]" : ""}`} />
              {label}
            </Link>
          );
        })}
      </nav>
  );
}
