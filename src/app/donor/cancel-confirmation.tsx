"use client";

import { AlertDialog } from "@base-ui/react/alert-dialog";
import { Undo2 } from "lucide-react";
import { useActionState, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { cancelConfirmationAction } from "@/server/actions/contributions";

/** "Sent by mistake? Cancel it" under a PENDING confirmation. Asks first, then removes it. */
export function CancelConfirmation({ month }: { month: string }) {
  const [state, run, pending] = useActionState(cancelConfirmationAction, null);
  const [open, setOpen] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  return (
    <form ref={formRef} action={run} className="mt-2 grid gap-1">
      <p className="text-sm text-muted-foreground">
        Sent by mistake?{" "}
        <button
          type="button" disabled={pending} onClick={() => setOpen(true)}
          className="inline-flex items-center gap-1 font-medium text-primary underline-offset-4 hover:underline disabled:opacity-50"
        >
          <Undo2 className="size-3.5" /> {pending ? "Cancelling…" : "Cancel it"}
        </button>
      </p>
      {state && !state.ok && <p role="alert" className="text-sm text-destructive">{state.message}</p>}

      <AlertDialog.Root open={open} onOpenChange={setOpen}>
        <AlertDialog.Portal>
          <AlertDialog.Backdrop className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm transition-opacity data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
          <AlertDialog.Popup className="glass fixed top-1/2 left-1/2 z-50 w-[min(26rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 rounded-2xl p-6 shadow-xl transition-all data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
            <div className="flex items-start gap-4">
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-amber-400/15 text-amber-300 ring-1 ring-amber-400/30">
                <Undo2 className="size-5" />
              </span>
              <div className="min-w-0">
                <AlertDialog.Title className="text-lg font-semibold">Cancel this confirmation?</AlertDialog.Title>
                <AlertDialog.Description className="mt-1 text-sm text-muted-foreground">
                  The admin will no longer be asked to check your {month} payment. You can confirm again after you pay.
                </AlertDialog.Description>
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <AlertDialog.Close render={<Button type="button" variant="outline" size="sm" />}>No, keep it</AlertDialog.Close>
              <Button type="button" size="sm" onClick={() => { setOpen(false); formRef.current?.requestSubmit(); }}>
                Yes, cancel it
              </Button>
            </div>
          </AlertDialog.Popup>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </form>
  );
}
