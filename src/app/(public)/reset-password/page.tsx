import { AuthShell } from "../auth-shell";
import { LinkProblem, ResetForm } from "./reset-form";

export const instant = false;

/**
 * Public: where the emailed "Set a new password" link lands. Better Auth checks the token first and
 * redirects here with ?token=… (valid) or ?error=INVALID_TOKEN (expired, used or fake).
 */
export default async function ResetPasswordPage({ searchParams }: PageProps<"/reset-password">) {
  const { token, error } = await searchParams;
  const valid = typeof token === "string" && token.length > 0 && !error;
  return valid ? (
    <AuthShell title="Set a new password" description="Choose a password you don't use anywhere else.">
      <ResetForm token={token} />
    </AuthShell>
  ) : (
    <AuthShell title="This link doesn't work">
      <LinkProblem />
    </AuthShell>
  );
}
