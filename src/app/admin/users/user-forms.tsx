"use client";

import { AlertDialog } from "@base-ui/react/alert-dialog";
import { TriangleAlert } from "lucide-react";
import { useActionState, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ActionState } from "@/server/actions/shared";
import {
  approveUserAction,
  deactivateUserAction,
  deleteDonorAction,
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

export function ApproveForm({ userId, proposedAmount, amountVaries }: { userId: string; proposedAmount: string; amountVaries: boolean }) {
  const [state, action, pending] = useActionState(approveUserAction, null);
  return (
    <form action={action} className="grid gap-1">
      <input type="hidden" name="userId" value={userId} />
      <div className="flex gap-2">
        <Input name="defaultAmount" defaultValue={proposedAmount} inputMode="decimal" aria-label="Monthly amount (৳)" className="w-28" />
        <Button type="submit" size="sm" disabled={pending}>Approve</Button>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="amountVaries" defaultChecked={amountVaries} className="size-4 accent-[#0F766E]" />
        Amount varies <span className="text-xs text-muted-foreground">(e.g. sends from abroad)</span>
      </label>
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
/**
 * Delete with a styled confirmation: the reason is typed first, then a dialog spells out
 * what will be erased. Only "Delete permanently" submits the form to the Server Action.
 */
export function DeleteForm({ userId, name, receipts, confirmations }: {
  userId: string; name: string; receipts: number; confirmations: number;
}) {
  const [state, action, pending] = useActionState(deleteDonorAction, null);
  const [open, setOpen] = useState(false);
  const [missing, setMissing] = useState(false);
  const [reason, setReason] = useState("");
  const formRef = useRef<HTMLFormElement>(null);
  const reasonRef = useRef<HTMLInputElement>(null);
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

  const ask = () => {
    const typed = reasonRef.current?.value.trim() ?? "";
    if (typed.length < 3) { // same rule as the server
      setMissing(true);
      reasonRef.current?.focus();
      return;
    }
    setMissing(false);
    setReason(typed);
    setOpen(true);
  };

  return (
    <form ref={formRef} action={action} className="grid gap-1">
      <input type="hidden" name="userId" value={userId} />
      <div className="flex gap-2">
        <Input ref={reasonRef} name="reason" placeholder="Reason" aria-label="Delete reason" className="w-44" onChange={() => setMissing(false)} />
        <Button type="button" size="sm" variant="destructive" disabled={pending} onClick={ask}>
          {pending ? "Deleting…" : "Delete"}
        </Button>
      </div>
      {missing ? <p role="alert" className="text-xs text-destructive">Write a short reason first.</p> : <Feedback state={state} />}

      <AlertDialog.Root open={open} onOpenChange={setOpen}>
        <AlertDialog.Portal>
          <AlertDialog.Backdrop className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm transition-opacity data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
          <AlertDialog.Popup className="glass fixed top-1/2 left-1/2 z-50 w-[min(28rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 rounded-2xl p-6 shadow-xl transition-all data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
            <div className="flex items-start gap-4">
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-rose-500/15 text-rose-300 ring-1 ring-rose-400/30">
                <TriangleAlert className="size-5" />
              </span>
              <div className="min-w-0">
                <AlertDialog.Title className="text-lg font-semibold">Delete {name}?</AlertDialog.Title>
                <AlertDialog.Description className="mt-1 text-sm text-muted-foreground">
                  This permanently removes the donor and cannot be undone.
                </AlertDialog.Description>
              </div>
            </div>

            {receipts + confirmations > 0 ? (
              <div className="mt-4 rounded-xl bg-rose-500/10 p-3 text-sm ring-1 ring-rose-400/25">
                <p className="font-medium text-rose-200">Their payment history will be erased too:</p>
                <ul className="mt-1 list-inside list-disc text-rose-100/90">
                  <li>{plural(receipts, "receipt")}</li>
                  <li>{plural(confirmations, "confirmation")}</li>
                </ul>
                <p className="mt-2 text-rose-100/90">Fund totals and reports will go down by what they paid.</p>
              </div>
            ) : (
              <p className="mt-4 rounded-xl bg-ink/5 p-3 text-sm text-muted-foreground ring-1 ring-ink/10">
                They have no payment history, so fund totals will not change.
              </p>
            )}

            <p className="mt-3 text-xs text-muted-foreground">
              Reason: <span className="text-foreground">{reason}</span> · kept in the audit log.
            </p>

            <div className="mt-6 flex justify-end gap-2">
              <AlertDialog.Close render={<Button type="button" variant="outline" size="sm" />}>Cancel</AlertDialog.Close>
              <Button
                type="button" size="sm"
                className="bg-rose-600 text-white shadow-lg shadow-rose-600/30 hover:bg-rose-500 hover:brightness-100"
                onClick={() => { setOpen(false); formRef.current?.requestSubmit(); }}
              >
                Delete permanently
              </Button>
            </div>
          </AlertDialog.Popup>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </form>
  );
}
