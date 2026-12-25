"use client";

import { type ReactNode, useActionState } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { ActionState } from "@/server/actions/shared";

/** A one-tap button bound to a Server Action that takes no input. */
export function ActionButton({
  action, label, pendingLabel, size = "default", icon, trailingIcon, className, messageClassName,
}: {
  action: () => Promise<ActionState>; label: string; pendingLabel: string; size?: "default" | "lg" | "sm";
  icon?: ReactNode; trailingIcon?: ReactNode; className?: string; messageClassName?: string;
}) {
  const [state, run, pending] = useActionState(action, null);
  return (
    <form action={run} className="grid gap-2">
      <Button type="submit" size={size} disabled={pending} className={className}>
        {icon}
        {trailingIcon ? <span className="flex-1">{pending ? pendingLabel : label}</span> : pending ? pendingLabel : label}
        {!pending && trailingIcon}
      </Button>
      {state?.message && (
        <p role={state.ok ? "status" : "alert"} className={cn("text-sm", state.ok ? "text-muted-foreground" : "text-destructive", messageClassName)}>
          {state.message}
        </p>
      )}
    </form>
  );
}
