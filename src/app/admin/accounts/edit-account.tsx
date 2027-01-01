"use client";

import { Dialog } from "@base-ui/react/dialog";
import { Pencil } from "lucide-react";
import { startTransition, useActionState, useState } from "react";

import { Field, Select, TextInput } from "@/components/action-form";
import { Button } from "@/components/ui/button";
import { updateAccountAction } from "@/server/actions/ledger";
import type { ActionState } from "@/server/actions/shared";

type Account = { id: string; name: string; type: string; used: boolean };
type Types = { value: string; label: string }[];

/** "Edit" beside a fund account: change its name and type in a dialog. */
export function EditAccount({ account, types }: { account: Account; types: Types }) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger render={<Button type="button" size="sm" variant="outline" aria-label={`Edit ${account.name}`} />}>
        <Pencil /> Edit
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm transition-opacity data-[ending-style]:opacity-0 data-[starting-style]:opacity-0" />
        <Dialog.Popup className="glass fixed top-1/2 left-1/2 z-50 w-[min(24rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 rounded-2xl p-6 shadow-xl transition-all data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0">
          <Dialog.Title className="text-lg font-semibold">Edit account</Dialog.Title>
          <EditForm account={account} types={types} onSaved={() => setOpen(false)} />
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** Mounted only while the dialog is open, so old errors and unsaved typing never come back. */
function EditForm({ account, types, onSaved }: { account: Account; types: Types; onSaved: () => void }) {
  const [state, run, pending] = useActionState(async (prev: ActionState, form: FormData) => {
    const result = await updateAccountAction(prev, form);
    if (result?.ok) onSaved();
    return result;
  }, null);
  const error = state && !state.ok ? state.message ?? Object.values(state.errors ?? {})[0] : null;

  return (
    <form
      className="mt-4 grid gap-4"
      onSubmit={(e) => {
        e.preventDefault(); // submit by hand: a form `action` would clear what was typed when there's an error
        const form = new FormData(e.currentTarget);
        startTransition(() => run(form));
      }}
    >
      <input type="hidden" name="accountId" value={account.id} />
      <Field label="Account name"><TextInput name="name" defaultValue={account.name} maxLength={50} required /></Field>
      <Field label="Type"><Select name="type" defaultValue={account.type} options={types} /></Field>
      {account.used && (
        <p className="text-xs text-muted-foreground">
          This account already has payments. They stay as they are, but all reports will show them under the new name and type.
        </p>
      )}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex justify-end gap-2">
        <Dialog.Close render={<Button type="button" variant="outline" size="sm" />}>Cancel</Dialog.Close>
        <Button type="submit" size="sm" disabled={pending}>{pending ? "Saving…" : "Save"}</Button>
      </div>
    </form>
  );
}
