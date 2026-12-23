-- A ready-made "Cash" account so it shows in every account dropdown. Separate migration because a
-- new enum value can't be used in the transaction that adds it.
INSERT INTO "FundAccount" ("id", "name", "type", "active", "createdAt", "updatedAt")
SELECT 'cash_account', 'Cash', 'CASH', true, now(), now()
WHERE NOT EXISTS (SELECT 1 FROM "FundAccount" WHERE "type" = 'CASH');
