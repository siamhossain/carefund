import { CircleCheck, TriangleAlert } from "lucide-react";
import Link from "next/link";

import { AuthShell } from "../auth-shell";
import { ResendForm } from "./resend-form";

export const instant = false;

/**
 * Where the "Confirm my email" link lands. Better Auth verifies the token first, then redirects
 * here; on failure it adds ?error=TOKEN_EXPIRED / INVALID_TOKEN / USER_NOT_FOUND.
 */
export default async function EmailVerifiedPage({ searchParams }: PageProps<"/email-verified">) {
  const { error } = await searchParams;

  if (error) {
    const expired = error === "TOKEN_EXPIRED";
    return (
      <AuthShell title={expired ? "This link has expired" : "This link doesn't work"}>
        <p className="flex items-start gap-2 text-sm text-muted-foreground">
          <TriangleAlert className="mt-0.5 size-4 shrink-0 text-amber-300" />
          {expired
            ? "Confirmation links work for 24 hours. Enter your email and we'll send a new one."
            : "The link may be incomplete or already replaced by a newer one. Enter your email and we'll send a new link."}
        </p>
        <ResendForm />
        <p className="text-sm text-muted-foreground">
          Already confirmed? <Link href="/login" className="font-semibold text-teal-300 hover:text-teal-200">Sign in</Link>
        </p>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Email confirmed">
      <p className="flex items-start gap-2 text-sm">
        <CircleCheck className="mt-0.5 size-4 shrink-0 text-green-300" />
        Thank you! Your email is confirmed. An admin will now review your registration; sign in any time to see your status.
      </p>
      <Link href="/login" className="font-semibold text-teal-300 hover:text-teal-200">Sign in</Link>
    </AuthShell>
  );
}
