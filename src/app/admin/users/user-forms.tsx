"use client";

import { useActionState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ActionState } from "@/server/actions/shared";
import {
  approveUserAction,
  deactivateUserAction,
  rejectUserAction,
} from "@/server/actions/users";

function Feedback({ state }: { state: ActionState }) {
  if (!state) return null;
  const text = state.message ?? Object.values(state.errors ?? {})[0];
  return text ? (
    <p role={state.ok ? "status" : "alert"} className={`text-xs ${state.ok ? "text-muted-foreground" : "text-destructive"}`}>
      {text}
    </p>
  ) : null;
}

export function ApproveForm({ userId, proposedAmount }: { userId: string; proposedAmount: string }) {
  const [state, action, pending] = useActionState(approveUserAction, null);
  return (
    <form action={action} className="grid gap-1">
      <input type="hidden" name="userId" value={userId} />
      <div className="flex gap-2">
        <Input name="defaultAmount" defaultValue={proposedAmount} inputMode="decimal" aria-label="Monthly amount (৳)" className="w-28" />
        <Button type="submit" size="sm" disabled={pending}>Approve</Button>
      </div>
      <Feedback state={state} />
    </form>
  );
}

function ReasonForm({
  userId, label, action: serverAction, destructive,
}: { userId: string; label: string; action: typeof rejectUserAction; destructive?: boolean }) {
  const [state, action, pending] = useActionState(serverAction, null);
  return (
    <form action={action} className="grid gap-1">
      <input type="hidden" name="userId" value={userId} />
      <div className="flex gap-2">
        <Input name="reason" placeholder="Reason" aria-label={`${label} reason`} className="w-44" />
        <Button type="submit" size="sm" variant={destructive ? "destructive" : "outline"} disabled={pending}>{label}</Button>
      </div>
      <Feedback state={state} />
    </form>
  );
}

export const RejectForm = ({ userId }: { userId: string }) => <ReasonForm userId={userId} label="Reject" action={rejectUserAction} />;
export const DeactivateForm = ({ userId }: { userId: string }) => (
  <ReasonForm userId={userId} label="Deactivate" action={deactivateUserAction} destructive />
);
