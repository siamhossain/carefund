import { createAuthClient } from "better-auth/react";

/** Browser-side Better Auth client. Sign-in/out go through /api/auth so rate limiting applies. */
export const authClient = createAuthClient();
