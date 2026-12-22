import { inferAdditionalFields } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

import type { auth } from "@/server/auth/auth";

/** Browser-side Better Auth client. Sign-in/up/out go through /api/auth so rate limiting applies. */
export const authClient = createAuthClient({ plugins: [inferAdditionalFields<typeof auth>()] });
