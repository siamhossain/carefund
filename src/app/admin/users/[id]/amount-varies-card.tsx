"use client";

import { useActionState } from "react";

import { setAmountVariesAction } from "@/server/actions/users";

/** The admin's on/off switch for a donor with no fixed monthly amount. */
export function AmountVariesCard({ userId, on }: { userId: string; on: boolean }) {
  const [state, action, pending] = useActionState(setAmountVariesAction, null);
  const error = state && !state.ok ? state.message ?? Object.values(state.errors ?? {})[0] : null;
  return (
    <form action={action} className="glass mb-4 flex items-center justify-between gap-4 p-4">
      <input type="hidden" name="userId" value={userId} />
      <input type="hidden" name="amountVaries" value={String(!on)} />
      <div>
        <p id="amount-varies" className="font-semibold">Amount varies</p>
        <p className="mt-0.5 text-sm text-muted-foreground">
          Any amount they send counts as fully paid. Applies from this month; earlier months don&apos;t change.
        </p>
        {error && <p role="alert" className="mt-1 text-sm text-destructive">{error}</p>}
      </div>
      <button
        type="submit" role="switch" aria-checked={on} aria-labelledby="amount-varies" disabled={pending}
        className={`relative h-7 w-12 shrink-0 rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-60 ${on ? "bg-[#0F766E]" : "bg-ink/25"}`}
      >
        <span className={`absolute top-1 left-1 size-5 rounded-full bg-white shadow-sm transition-transform ${on ? "translate-x-5" : ""}`} />
      </button>
    </form>
  );
}
