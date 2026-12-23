import { ConfirmDelete } from "@/components/confirm-delete";
import { deleteExpenseAction } from "@/server/actions/ledger";

/** Delete button for a wrong expense, with a confirmation that names what will be removed. */
export function DeleteExpense({ id, summary }: { id: string; summary: string }) {
  return (
    <ConfirmDelete action={deleteExpenseAction} id={id} title="Delete this expense?" confirmLabel="Delete expense">
      <span className="font-medium text-foreground">{summary}</span> will be removed from the list and from every total.
      This cannot be undone; the audit log keeps a record of it.
    </ConfirmDelete>
  );
}
