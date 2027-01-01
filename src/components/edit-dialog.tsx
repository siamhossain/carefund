"use client";

import { Dialog } from "@base-ui/react/dialog";
import { type ReactNode, startTransition, useActionState, useState } from "react";

import { Button } from "@/components/ui/button";
import type { ActionState } from "@/server/actions/shared";

type FormProps = {
  action: (state: ActionState, formData: FormData) => Promise<ActionState>;
  hidden: Record<string, string>;
  /** The fields, and any note below them. */
  children: ReactNode;
};

/** A small button that opens a dialog with a form; it closes once the action has saved. */
export function EditDialog({ label, ariaLabel, title, ...form }: FormProps & { label: ReactNode; ariaLabel: string; title: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger render={<Button type="button" size="sm" variant="outline" aria-label={ariaLabel} />}>
        {label}
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm transition-opacity data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
        <Dialog.Popup className="glass fixed top-1/2 left-1/2 z-50 w-[min(24rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 rounded-2xl p-6 shadow-xl transition-all data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
          <Dialog.Title className="text-lg font-semibold">{title}</Dialog.Title>
          <EditForm {...form} onSaved={() => setOpen(false)} />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** Mounted only while the dialog is open, so old errors and unsaved typing never come back. */
function EditForm({ action, hidden, children, onSaved }: FormProps & { onSaved: () => void }) {
  const [state, run, pending] = useActionState(async (prev: ActionState, form: FormData) => {
    const result = await action(prev, form);
    if (result?.ok) onSaved();
    return result;
  }, null);
  const error = state && !state.ok ? state.message ?? Object.values(state.errors ?? {})[0] : null;

  return (
    <form
      className="mt-4 grid gap-4"
      onSubmit={(e) => {
        e.stopPropagation(); // the dialog may sit inside another form
        e.preventDefault(); // submit by hand: a form `action` would clear what was typed when there's an error
        const form = new FormData(e.currentTarget);
        startTransition(() => run(form));
      }}
    >
      {Object.entries(hidden).map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />)}
      {children}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex justify-end gap-2">
        <Dialog.Close render={<Button type="button" variant="outline" size="sm" />}>Cancel</Dialog.Close>
        <Button type="submit" size="sm" disabled={pending}>{pending ? "Saving…" : "Save"}</Button>
      </div>
    </form>
  );
}
