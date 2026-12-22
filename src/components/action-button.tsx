"use client";

import { useActionState } from "react";

import { Button } from "@/components/ui/button";
import type { ActionState } from "@/server/actions/shared";

/** A one-tap button bound to a Server Action that takes no input. */
export function ActionButton({
  action, label, pendingLabel, size = "default",
}: { action: () => Promise<ActionState>; label: string; pendingLabel: string; size?: "default" | "lg" | "sm" }) {
  const [state, run, pending] = useActionState(action, null);
  return (
    <form action={run} className="grid gap-2">
      <Button type="submit" size={size} disabled={pending}>{pending ? pendingLabel : label}</Button>
      {state?.message && (
        <p role={state.ok ? "status" : "alert"} className={`text-sm ${state.ok ? "text-muted-foreground" : "text-destructive"}`}>
          {state.message}
        </p>
      )}
    </form>
  );
}
