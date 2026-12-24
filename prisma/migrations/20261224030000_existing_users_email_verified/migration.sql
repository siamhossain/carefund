-- Email verification is now required before sign-in. Everyone who already has an account
-- (admins and donors created before this feature) is treated as confirmed, so nobody is locked out.
UPDATE "User" SET "emailVerified" = true WHERE "emailVerified" = false;
