"use client";

import { Moon, Sun } from "lucide-react";

export const THEME_KEY = "carefund-theme";

/**
 * Sun/moon button that flips between the light (Clinic Calm) and dark (Soft Night) themes and
 * remembers the choice in this browser. The icon is picked by CSS from the `.dark` class, so the
 * server render never disagrees with the client.
 */
export function ThemeToggle({ className = "" }: { className?: string }) {
  function toggle() {
    const dark = !document.documentElement.classList.contains("dark");
    document.documentElement.classList.toggle("dark", dark);
    try { localStorage.setItem(THEME_KEY, dark ? "dark" : "light"); } catch { /* private mode: still switches */ }
  }
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label="Switch between light and dark theme"
      title="Switch theme"
      className={`grid size-9 shrink-0 place-items-center rounded-full border border-border bg-card text-muted-foreground transition hover:text-foreground active:scale-95 ${className}`}
    >
      <Moon className="size-4 dark:hidden" />
      <Sun className="hidden size-4 dark:block" />
    </button>
  );
}
