"use client";

import {
  BadgeCheck, CalendarRange, ChartColumn, Landmark, LayoutDashboard, ReceiptText, Users, Wallet,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const items = [
  { href: "/admin", label: "Dashboard", icon: LayoutDashboard },
  { href: "/admin/months", label: "Month view", icon: CalendarRange },
  { href: "/admin/confirmations", label: "Confirmations", icon: BadgeCheck, badge: "confirmations" },
  { href: "/admin/receipts", label: "Receipts", icon: ReceiptText },
  { href: "/admin/expenses", label: "Expenses", icon: Wallet },
  { href: "/admin/accounts", label: "Accounts", icon: Landmark },
  { href: "/admin/reports", label: "Reports", icon: ChartColumn },
  { href: "/admin/users", label: "Donors", icon: Users, badge: "users" },
] as const;

export type NavCounts = { confirmations: number; users: number };

/**
 * The admin menu, top to bottom. Used in the desktop sidebar and in the mobile drawer; in the drawer
 * `open` staggers the items in as it slides open, and `onNavigate` closes it.
 */
export function AdminNav({ counts, open, onNavigate }: { counts: NavCounts; open?: boolean; onNavigate?: () => void }) {
  const path = usePathname();
  const drawer = open !== undefined;
  return (
    <nav aria-label="Admin menu" className="flex flex-col gap-1">
      {items.map(({ href, label, icon: Icon, ...rest }, i) => {
        const active = href === "/admin" ? path === href : path.startsWith(href);
        const count = "badge" in rest ? counts[rest.badge] : 0;
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            onClick={onNavigate}
            style={drawer ? { transitionDelay: open ? `${80 + i * 30}ms` : "0ms" } : undefined}
            className={`flex shrink-0 items-center gap-2.5 rounded-lg px-3 text-sm font-medium ${
              drawer
                ? `py-2.5 transition-[background-color,color,opacity,translate] duration-300 ease-out motion-reduce:transition-none ${open ? "translate-x-0 opacity-100" : "-translate-x-3 opacity-0"}`
                : "py-2 transition-colors"
            } ${active ? "bg-accent text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}
          >
            <Icon className="size-4 shrink-0" />
            <span className="whitespace-nowrap">{label}</span>
            {count > 0 && (
              <span className="ml-auto rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary">{count}</span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
