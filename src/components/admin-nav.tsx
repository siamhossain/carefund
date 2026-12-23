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
            className={`flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
              active ? "bg-accent text-primary" : "text-muted-foreground hover:bg-muted hover:text-foreground"
            }`}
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
