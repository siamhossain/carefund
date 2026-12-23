"use client";

import { AlertDialog } from "@base-ui/react/alert-dialog";
import { Trash2, TriangleAlert } from "lucide-react";
import { useActionState, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { deleteExpenseAction } from "@/server/actions/ledger";

/** Delete button for a wrong expense, with a confirmation that names what will be removed. */
export function DeleteExpense({ id, summary }: { id: string; summary: string }) {
  const [state, action, pending] = useActionState(deleteExpenseAction, null);
  const [open, setOpen] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const error = state && !state.ok ? state.message ?? Object.values(state.errors ?? {})[0] : null;

  return (
    <form ref={formRef} action={action} className="grid justify-items-end gap-1">
      <input type="hidden" name="id" value={id} />
      <Button type="button" size="sm" variant="destructive" disabled={pending} onClick={() => setOpen(true)}>
        <Trash2 /> {pending ? "Deleting…" : "Delete"}
      </Button>
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}

      <AlertDialog.Root open={open} onOpenChange={setOpen}>
        <AlertDialog.Portal>
          <AlertDialog.Backdrop className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm transition-opacity data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
          <AlertDialog.Popup className="glass fixed top-1/2 left-1/2 z-50 w-[min(26rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 rounded-2xl p-6 shadow-xl transition-all data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
            <div className="flex items-start gap-4">
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-rose-500/15 text-rose-300 ring-1 ring-rose-400/30">
                <TriangleAlert className="size-5" />
              </span>
              <div className="min-w-0">
                <AlertDialog.Title className="text-lg font-semibold">Delete this expense?</AlertDialog.Title>
                <AlertDialog.Description className="mt-1 text-sm text-muted-foreground">
                  <span className="font-medium text-foreground">{summary}</span> will be removed from the list and from every total.
                  This cannot be undone; the audit log keeps a record of it.
                </AlertDialog.Description>
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <AlertDialog.Close render={<Button type="button" variant="outline" size="sm" />}>Cancel</AlertDialog.Close>
              <Button
                type="button" size="sm"
                className="bg-rose-600 text-white hover:bg-rose-500 hover:brightness-100"
                onClick={() => { setOpen(false); formRef.current?.requestSubmit(); }}
              >
                Delete expense
              </Button>
            </div>
          </AlertDialog.Popup>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </form>
  );
}
