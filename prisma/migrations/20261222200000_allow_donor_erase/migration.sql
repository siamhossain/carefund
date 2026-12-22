-- Allow an admin to erase a deactivated/rejected donor together with their money history.
-- The void-only and append-only protections stay in force everywhere else: they step aside
-- only inside a transaction that sets  carefund.erase_donor = 'on'  for itself
-- (set_config(..., true) is transaction-local), which only the deleteDonor service does.

CREATE OR REPLACE FUNCTION carefund_void_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('carefund.erase_donor', true) = 'on' THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;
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
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME
    USING ERRCODE = 'integrity_constraint_violation';
END $$;
