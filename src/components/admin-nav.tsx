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

export function AdminNav({ counts }: { counts: { confirmations: number; users: number } }) {
  const path = usePathname();
  return (
    <nav className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 lg:mx-0 lg:flex-col lg:overflow-visible lg:px-0">
      {items.map(({ href, label, icon: Icon, ...rest }) => {
        const active = href === "/admin" ? path === href : path.startsWith(href);
        const count = "badge" in rest ? counts[rest.badge] : 0;
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={`group flex shrink-0 items-center gap-3 rounded-xl px-3 py-2 text-sm transition ${
              active
                ? "bg-gradient-to-r from-teal-400/15 to-teal-500/10 text-foreground ring-1 ring-teal-300/25 shadow-[0_0_24px_-6px] shadow-teal-400/50"
                : "text-muted-foreground hover:bg-white/5 hover:text-foreground"
            }`}
          >
            <span className={`grid size-7 place-items-center rounded-lg ${active ? "bg-brand glow text-white" : "bg-white/5"}`}>
              <Icon className="size-4" />
            </span>
            <span className="whitespace-nowrap">{label}</span>
            {count > 0 && (
              <span className="ml-auto rounded-full bg-teal-500/20 px-2 py-0.5 text-xs font-semibold text-teal-200">{count}</span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
