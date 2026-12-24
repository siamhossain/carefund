"use client";

import { AlertDialog } from "@base-ui/react/alert-dialog";
import { BellRing } from "lucide-react";
import { useActionState, useState } from "react";

import { Button } from "@/components/ui/button";
import type { ActionState } from "@/server/actions/shared";

/** "Send reminders now": asks first (it emails real people), then runs the action and shows the result. */
export function SendRemindersButton({ action, unpaid, month }: {
  action: () => Promise<ActionState>;
  unpaid: number;
  month: string;
}) {
  const [state, run, pending] = useActionState(action, null);
  const [open, setOpen] = useState(false);

  return (
    <div className="grid gap-2">
      <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => setOpen(true)}>
        <BellRing className="size-4" /> {pending ? "Sending…" : "Send reminders now"}
      </Button>
      {state?.message && (
        <p role={state.ok ? "status" : "alert"} className={`max-w-64 text-sm ${state.ok ? "text-muted-foreground" : "text-destructive"}`}>
          {state.message}
        </p>
      )}

      <AlertDialog.Root open={open} onOpenChange={setOpen}>
        <AlertDialog.Portal>
          <AlertDialog.Backdrop className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm transition-opacity data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
          <AlertDialog.Popup className="glass fixed top-1/2 left-1/2 z-50 w-[min(26rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 rounded-2xl p-6 shadow-xl transition-all data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
            <div className="flex items-start gap-4">
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-teal-400/15 text-teal-300 ring-1 ring-teal-300/30">
                <BellRing className="size-5" />
              </span>
              <div className="min-w-0">
                <AlertDialog.Title className="text-lg font-semibold">Send reminders now?</AlertDialog.Title>
                <AlertDialog.Description className="mt-1 text-sm text-muted-foreground">
                  {unpaid === 0
                    ? `Everyone has paid or confirmed ${month}, so nobody will get a reminder.`
                    : `${unpaid} donor${unpaid === 1 ? " hasn't" : "s haven't"} paid ${month} yet. Each gets a reminder email and, if they turned them on, a phone notification with the amount still due. Donors waiting for your verification are skipped.`}
                </AlertDialog.Description>
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <AlertDialog.Close render={<Button type="button" variant="outline" size="sm" />}>Cancel</AlertDialog.Close>
              <form action={run} onSubmit={() => setOpen(false)}>
                <Button type="submit" size="sm" disabled={unpaid === 0}>Send reminders</Button>
              </form>
            </div>
          </AlertDialog.Popup>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </div>
  );
}
