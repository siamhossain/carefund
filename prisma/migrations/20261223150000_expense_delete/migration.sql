-- A wrong expense is now deleted (and re-entered) instead of voided. Expenses stay immutable:
-- they can be deleted, never edited. Receipts and transfers keep the void-only rule.
-- Every deletion is recorded in the AuditLog by the deleteExpense service.
DROP TRIGGER "Expense_void_only" ON "Expense";

CREATE FUNCTION carefund_expense_no_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Expense rows cannot be changed; delete the expense and record it again'
    USING ERRCODE = 'integrity_constraint_violation';
END $$;

CREATE TRIGGER "Expense_no_update" BEFORE UPDATE ON "Expense"
  FOR EACH ROW EXECUTE FUNCTION carefund_expense_no_update();
