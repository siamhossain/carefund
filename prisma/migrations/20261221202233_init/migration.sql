-- CreateEnum
CREATE TYPE "Role" AS ENUM ('ADMIN', 'DONOR');

-- CreateEnum
CREATE TYPE "UserStatus" AS ENUM ('PENDING_APPROVAL', 'ACTIVE', 'REJECTED', 'INACTIVE');

-- CreateEnum
CREATE TYPE "ConfirmationStatus" AS ENUM ('PENDING', 'VERIFIED', 'REJECTED');

-- CreateEnum
CREATE TYPE "AccountType" AS ENUM ('BANK', 'BKASH', 'OTHER');

-- CreateEnum
CREATE TYPE "PaymentChannel" AS ENUM ('BKASH', 'BANK');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "emailVerified" BOOLEAN NOT NULL DEFAULT false,
    "image" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "role" "Role" NOT NULL DEFAULT 'DONOR',
    "status" "UserStatus" NOT NULL DEFAULT 'PENDING_APPROVAL',
    "phone" TEXT,
    "proposedAmount" DECIMAL(12,2),
    "defaultAmount" DECIMAL(12,2),
    "approvedAt" TIMESTAMP(3),

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Session" (
    "id" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "token" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "userId" TEXT NOT NULL,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Account" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "providerId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "accessToken" TEXT,
    "refreshToken" TEXT,
    "idToken" TEXT,
    "accessTokenExpiresAt" TIMESTAMP(3),
    "refreshTokenExpiresAt" TIMESTAMP(3),
    "scope" TEXT,
    "password" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Account_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Verification" (
    "id" TEXT NOT NULL,
    "identifier" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Verification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MonthlyContribution" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "period" DATE NOT NULL,
    "expectedAmount" DECIMAL(12,2) NOT NULL,
    "overrideReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MonthlyContribution_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DonationConfirmation" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "period" DATE NOT NULL,
    "status" "ConfirmationStatus" NOT NULL DEFAULT 'PENDING',
    "rejectReason" TEXT,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedAt" TIMESTAMP(3),
    "reviewedById" TEXT,

    CONSTRAINT "DonationConfirmation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FundAccount" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "AccountType" NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FundAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Receipt" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL,
    "channel" "PaymentChannel" NOT NULL,
    "reference" TEXT,
    "confirmationId" TEXT,
    "recordedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "voidedAt" TIMESTAMP(3),
    "voidedById" TEXT,
    "voidReason" TEXT,

    CONSTRAINT "Receipt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReceiptAllocation" (
    "id" TEXT NOT NULL,
    "receiptId" TEXT NOT NULL,
    "contributionId" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReceiptAllocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Expense" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "date" DATE NOT NULL,
    "description" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "reference" TEXT,
    "recordedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "voidedAt" TIMESTAMP(3),
    "voidedById" TEXT,
    "voidReason" TEXT,

    CONSTRAINT "Expense_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Transfer" (
    "id" TEXT NOT NULL,
    "fromAccountId" TEXT NOT NULL,
    "toAccountId" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "date" DATE NOT NULL,
    "note" TEXT,
    "recordedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "voidedAt" TIMESTAMP(3),
    "voidedById" TEXT,
    "voidReason" TEXT,

    CONSTRAINT "Transfer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "actorId" TEXT,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "before" JSONB,
    "after" JSONB,
    "reason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "User_status_idx" ON "User"("status");

-- CreateIndex
CREATE UNIQUE INDEX "Session_token_key" ON "Session"("token");

-- CreateIndex
CREATE INDEX "Session_userId_idx" ON "Session"("userId");

-- CreateIndex
CREATE INDEX "Account_userId_idx" ON "Account"("userId");

-- CreateIndex
CREATE INDEX "Verification_identifier_idx" ON "Verification"("identifier");

-- CreateIndex
CREATE INDEX "MonthlyContribution_period_idx" ON "MonthlyContribution"("period");

-- CreateIndex
CREATE UNIQUE INDEX "MonthlyContribution_userId_period_key" ON "MonthlyContribution"("userId", "period");

-- CreateIndex
CREATE INDEX "DonationConfirmation_userId_period_idx" ON "DonationConfirmation"("userId", "period");

-- CreateIndex
CREATE INDEX "DonationConfirmation_status_idx" ON "DonationConfirmation"("status");

-- CreateIndex
CREATE UNIQUE INDEX "FundAccount_name_key" ON "FundAccount"("name");

-- CreateIndex
CREATE INDEX "Receipt_userId_idx" ON "Receipt"("userId");

-- CreateIndex
CREATE INDEX "Receipt_accountId_idx" ON "Receipt"("accountId");

-- CreateIndex
CREATE INDEX "Receipt_receivedAt_idx" ON "Receipt"("receivedAt");

-- CreateIndex
CREATE INDEX "Receipt_confirmationId_idx" ON "Receipt"("confirmationId");

-- CreateIndex
CREATE INDEX "ReceiptAllocation_contributionId_idx" ON "ReceiptAllocation"("contributionId");

-- CreateIndex
CREATE UNIQUE INDEX "ReceiptAllocation_receiptId_contributionId_key" ON "ReceiptAllocation"("receiptId", "contributionId");

-- CreateIndex
CREATE INDEX "Expense_accountId_idx" ON "Expense"("accountId");

-- CreateIndex
CREATE INDEX "Expense_date_idx" ON "Expense"("date");

-- CreateIndex
CREATE INDEX "Transfer_fromAccountId_idx" ON "Transfer"("fromAccountId");

-- CreateIndex
CREATE INDEX "Transfer_toAccountId_idx" ON "Transfer"("toAccountId");

-- CreateIndex
CREATE INDEX "Transfer_date_idx" ON "Transfer"("date");

-- CreateIndex
CREATE INDEX "AuditLog_entityType_entityId_idx" ON "AuditLog"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Account" ADD CONSTRAINT "Account_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MonthlyContribution" ADD CONSTRAINT "MonthlyContribution_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DonationConfirmation" ADD CONSTRAINT "DonationConfirmation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DonationConfirmation" ADD CONSTRAINT "DonationConfirmation_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Receipt" ADD CONSTRAINT "Receipt_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Receipt" ADD CONSTRAINT "Receipt_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "FundAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Receipt" ADD CONSTRAINT "Receipt_confirmationId_fkey" FOREIGN KEY ("confirmationId") REFERENCES "DonationConfirmation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Receipt" ADD CONSTRAINT "Receipt_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Receipt" ADD CONSTRAINT "Receipt_voidedById_fkey" FOREIGN KEY ("voidedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReceiptAllocation" ADD CONSTRAINT "ReceiptAllocation_receiptId_fkey" FOREIGN KEY ("receiptId") REFERENCES "Receipt"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReceiptAllocation" ADD CONSTRAINT "ReceiptAllocation_contributionId_fkey" FOREIGN KEY ("contributionId") REFERENCES "MonthlyContribution"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "FundAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_voidedById_fkey" FOREIGN KEY ("voidedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transfer" ADD CONSTRAINT "Transfer_fromAccountId_fkey" FOREIGN KEY ("fromAccountId") REFERENCES "FundAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transfer" ADD CONSTRAINT "Transfer_toAccountId_fkey" FOREIGN KEY ("toAccountId") REFERENCES "FundAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transfer" ADD CONSTRAINT "Transfer_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transfer" ADD CONSTRAINT "Transfer_voidedById_fkey" FOREIGN KEY ("voidedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ═════════════════════════════════════════════════════════════════════════════
-- Custom SQL: rules Prisma's schema language cannot express.
-- Note: a CHECK passes when its expression is NULL, so text checks test IS NOT NULL explicitly.
-- Final safety net only; services enforce the same rules with friendly errors.
-- ═════════════════════════════════════════════════════════════════════════════

-- ─── Users ───────────────────────────────────────────────────────────────────
ALTER TABLE "User"
  ADD CONSTRAINT "User_proposedAmount_positive" CHECK ("proposedAmount" IS NULL OR "proposedAmount" > 0),
  ADD CONSTRAINT "User_defaultAmount_positive"  CHECK ("defaultAmount"  IS NULL OR "defaultAmount"  > 0);

-- ─── Periods are always the first day of a month ─────────────────────────────
ALTER TABLE "MonthlyContribution"
  ADD CONSTRAINT "MonthlyContribution_period_first_of_month" CHECK (EXTRACT(DAY FROM "period") = 1),
  ADD CONSTRAINT "MonthlyContribution_expectedAmount_nonneg" CHECK ("expectedAmount" >= 0);

ALTER TABLE "DonationConfirmation"
  ADD CONSTRAINT "DonationConfirmation_period_first_of_month" CHECK (EXTRACT(DAY FROM "period") = 1),
  -- A rejection must say why.
  ADD CONSTRAINT "DonationConfirmation_reject_reason" CHECK (
    "status" <> 'REJECTED' OR ("rejectReason" IS NOT NULL AND length(btrim("rejectReason")) > 0)),
  -- Reviewed exactly when no longer pending.
  ADD CONSTRAINT "DonationConfirmation_review_fields" CHECK (
    ("status" = 'PENDING') = ("reviewedAt" IS NULL AND "reviewedById" IS NULL));

-- At most one live (PENDING or VERIFIED) confirmation per donor per month.
-- Rejected rows stay as history, so the donor can resubmit.
CREATE UNIQUE INDEX "DonationConfirmation_live_per_period"
  ON "DonationConfirmation" ("userId", "period")
  WHERE "status" <> 'REJECTED';

-- ─── Money: positive amounts, consistent void fields ─────────────────────────
ALTER TABLE "Receipt"
  ADD CONSTRAINT "Receipt_amount_positive" CHECK ("amount" > 0),
  ADD CONSTRAINT "Receipt_void_fields" CHECK (
    ("voidedAt" IS NULL AND "voidedById" IS NULL AND "voidReason" IS NULL) OR
    ("voidedAt" IS NOT NULL AND "voidedById" IS NOT NULL AND "voidReason" IS NOT NULL AND length(btrim("voidReason")) > 0));

-- A confirmation backs at most one non-voided receipt (re-recording after a void is allowed).
CREATE UNIQUE INDEX "Receipt_live_per_confirmation"
  ON "Receipt" ("confirmationId")
  WHERE "confirmationId" IS NOT NULL AND "voidedAt" IS NULL;

ALTER TABLE "ReceiptAllocation"
  ADD CONSTRAINT "ReceiptAllocation_amount_positive" CHECK ("amount" > 0);

ALTER TABLE "Expense"
  ADD CONSTRAINT "Expense_amount_positive" CHECK ("amount" > 0),
  ADD CONSTRAINT "Expense_description_present" CHECK (length(btrim("description")) > 0),
  ADD CONSTRAINT "Expense_void_fields" CHECK (
    ("voidedAt" IS NULL AND "voidedById" IS NULL AND "voidReason" IS NULL) OR
    ("voidedAt" IS NOT NULL AND "voidedById" IS NOT NULL AND "voidReason" IS NOT NULL AND length(btrim("voidReason")) > 0));

ALTER TABLE "Transfer"
  ADD CONSTRAINT "Transfer_amount_positive" CHECK ("amount" > 0),
  ADD CONSTRAINT "Transfer_accounts_differ" CHECK ("fromAccountId" <> "toAccountId"),
  ADD CONSTRAINT "Transfer_void_fields" CHECK (
    ("voidedAt" IS NULL AND "voidedById" IS NULL AND "voidReason" IS NULL) OR
    ("voidedAt" IS NOT NULL AND "voidedById" IS NOT NULL AND "voidReason" IS NOT NULL AND length(btrim("voidReason")) > 0));

-- ─── Void-only financial rows ────────────────────────────────────────────────
-- Receipt, Expense, Transfer: no DELETE; UPDATE may only set the void fields, once.
CREATE FUNCTION carefund_void_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION '% rows cannot be deleted; void them instead', TG_TABLE_NAME
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF OLD."voidedAt" IS NOT NULL THEN
    RAISE EXCEPTION '% % is already voided and cannot change', TG_TABLE_NAME, OLD.id
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF (to_jsonb(NEW) - 'voidedAt' - 'voidedById' - 'voidReason')
     IS DISTINCT FROM (to_jsonb(OLD) - 'voidedAt' - 'voidedById' - 'voidReason') THEN
    RAISE EXCEPTION '% rows are immutable; only the void fields may be set', TG_TABLE_NAME
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER "Receipt_void_only"  BEFORE UPDATE OR DELETE ON "Receipt"
  FOR EACH ROW EXECUTE FUNCTION carefund_void_only();
CREATE TRIGGER "Expense_void_only"  BEFORE UPDATE OR DELETE ON "Expense"
  FOR EACH ROW EXECUTE FUNCTION carefund_void_only();
CREATE TRIGGER "Transfer_void_only" BEFORE UPDATE OR DELETE ON "Transfer"
  FOR EACH ROW EXECUTE FUNCTION carefund_void_only();

-- ─── Append-only rows ────────────────────────────────────────────────────────
-- AuditLog and ReceiptAllocation are never changed. (Voiding a receipt leaves its
-- allocations in place; reports ignore allocations of voided receipts.)
CREATE FUNCTION carefund_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME
    USING ERRCODE = 'integrity_constraint_violation';
END $$;

CREATE TRIGGER "AuditLog_append_only" BEFORE UPDATE OR DELETE ON "AuditLog"
  FOR EACH ROW EXECUTE FUNCTION carefund_append_only();
CREATE TRIGGER "ReceiptAllocation_append_only" BEFORE UPDATE OR DELETE ON "ReceiptAllocation"
  FOR EACH ROW EXECUTE FUNCTION carefund_append_only();

-- ─── Allocations never exceed their receipt ──────────────────────────────────
-- Locks the receipt row so concurrent allocations to the same receipt serialize.
-- (allocation ≤ month outstanding is enforced in the receipt service, Phase 5.)
CREATE FUNCTION carefund_check_allocation() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  receipt_amount numeric(12,2);
  receipt_voided timestamp(3);
  already        numeric(12,2);
BEGIN
  SELECT "amount", "voidedAt" INTO receipt_amount, receipt_voided
    FROM "Receipt" WHERE id = NEW."receiptId" FOR UPDATE;
  IF receipt_voided IS NOT NULL THEN
    RAISE EXCEPTION 'cannot allocate from voided receipt %', NEW."receiptId"
      USING ERRCODE = 'check_violation';
  END IF;
  SELECT COALESCE(SUM("amount"), 0) INTO already
    FROM "ReceiptAllocation" WHERE "receiptId" = NEW."receiptId";
  IF already + NEW."amount" > receipt_amount THEN
    RAISE EXCEPTION 'allocations (%) would exceed receipt % amount (%)',
      already + NEW."amount", NEW."receiptId", receipt_amount
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER "ReceiptAllocation_within_receipt" BEFORE INSERT ON "ReceiptAllocation"
  FOR EACH ROW EXECUTE FUNCTION carefund_check_allocation();
