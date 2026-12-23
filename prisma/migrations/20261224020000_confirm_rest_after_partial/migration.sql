-- A donor whose part payment was verified may confirm again for the rest of the month.
-- Only one confirmation per donor per month may be WAITING (PENDING) at a time; verified and
-- rejected ones stay as history. (Before: one PENDING-or-VERIFIED per month.)
DROP INDEX "DonationConfirmation_live_per_period";

CREATE UNIQUE INDEX "DonationConfirmation_one_pending_per_period"
  ON "DonationConfirmation" ("userId", "period")
  WHERE "status" = 'PENDING';
