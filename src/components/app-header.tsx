import Link from "next/link";

import { LogoutButton } from "@/components/logout-button";

type NavLink = { href: string; label: string };

export function AppHeader({ title, userName, links = [] }: { title: string; userName: string; links?: NavLink[] }) {
  return (
    <header className="border-b">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-4 py-3">
        <nav className="flex items-center gap-4">
          <span className="font-semibold">CareFund · {title}</span>
          {links.map((l) => (
            <Link key={l.href} href={l.href} className="text-sm text-muted-foreground hover:text-foreground">
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-3 text-sm">
          <span className="text-muted-foreground">{userName}</span>
          <LogoutButton />
        </div>
      </div>
    </header>
  );
}
