-- A voided receipt (already ignored by every total) may now be deleted, together with its old
-- allocations, to tidy the Receipts list. Live receipts and their allocations stay void-only /
-- append-only exactly as before. The deleteVoidedReceipt service writes an audit entry each time.

CREATE OR REPLACE FUNCTION carefund_void_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('carefund.erase_donor', true) = 'on' THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;
  IF TG_OP = 'DELETE' THEN
    IF TG_TABLE_NAME = 'Receipt' THEN
      IF OLD."voidedAt" IS NOT NULL THEN
        RETURN OLD;
      END IF;
    END IF;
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

CREATE OR REPLACE FUNCTION carefund_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('carefund.erase_donor', true) = 'on' THEN
    -- AuditLog rows are never deleted, even then: only the actor link may be cleared.
    -- (Nested IFs: NEW."actorId" must not be evaluated for other tables.)
    IF TG_TABLE_NAME = 'AuditLog' THEN
      IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'AuditLog rows are kept; only actorId may be cleared'
          USING ERRCODE = 'integrity_constraint_violation';
      END IF;
      IF NEW."actorId" IS NOT NULL OR (to_jsonb(NEW) - 'actorId') IS DISTINCT FROM (to_jsonb(OLD) - 'actorId') THEN
        RAISE EXCEPTION 'AuditLog rows are kept; only actorId may be cleared'
          USING ERRCODE = 'integrity_constraint_violation';
      END IF;
    END IF;
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;
  -- Allocations of a voided receipt may be deleted along with that receipt.
  IF TG_TABLE_NAME = 'ReceiptAllocation' THEN
    IF TG_OP = 'DELETE' THEN
      IF EXISTS (SELECT 1 FROM "Receipt" WHERE id = OLD."receiptId" AND "voidedAt" IS NOT NULL) THEN
        RETURN OLD;
      END IF;
    END IF;
  END IF;
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME
    USING ERRCODE = 'integrity_constraint_violation';
END $$;
