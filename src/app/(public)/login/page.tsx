import Link from "next/link";
import { redirect } from "next/navigation";

import { getSession, homeFor } from "@/server/auth/guards";

import { AuthShell } from "../auth-shell";
import { LoginForm } from "./login-form";

// Auth-gated: needs the session before anything renders, so no static shell.
export const instant = false;

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const session = await getSession();
  if (session && session.user.status !== "INACTIVE") redirect(homeFor(session.user));
  const { deactivated } = await searchParams;

  return (
    <AuthShell title="Welcome back" description="Sign in to your CareFund account.">
      {deactivated && (
        <p role="status" className="text-sm text-destructive">
          Your account has been deactivated. Contact an admin.
        </p>
      )}
      <LoginForm />
      <p className="text-sm text-muted-foreground">
        New donor? <Link href="/register" className="font-semibold text-teal-300 hover:text-teal-200">Create an account</Link>
      </p>
    </AuthShell>
  );
}
