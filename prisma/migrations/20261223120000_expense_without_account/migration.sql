-- Expenses are paid from the fund as a whole; fund accounts only track where donations came in.
ALTER TABLE "Expense" ALTER COLUMN "accountId" DROP NOT NULL;
