-- Donors whose amount changes every month (e.g. sent from abroad): any payment settles the month.
-- Additive only: existing donors and months keep the fixed-amount behaviour.
ALTER TABLE "User" ADD COLUMN "amountVaries" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "MonthlyContribution" ADD COLUMN "amountVaries" BOOLEAN NOT NULL DEFAULT false;
