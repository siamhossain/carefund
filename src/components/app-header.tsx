import { LogoutButton } from "@/components/logout-button";

export function AppHeader({ title, userName }: { title: string; userName: string }) {
  return (
    <header className="border-b">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-3">
        <div className="font-semibold">CareFund · {title}</div>
        <div className="flex items-center gap-3 text-sm">
          <span className="text-muted-foreground">{userName}</span>
          <LogoutButton />
        </div>
      </div>
    </header>
  );
}
