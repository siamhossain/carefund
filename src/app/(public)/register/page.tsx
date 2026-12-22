import Link from "next/link";
import { redirect } from "next/navigation";

import { getSession, homeFor } from "@/server/auth/guards";

import { AuthShell } from "../auth-shell";
import { RegisterForm } from "./register-form";

// Auth-gated: needs the session before anything renders, so no static shell.
export const instant = false;

export default async function RegisterPage() {
  const session = await getSession();
  if (session && session.user.status !== "INACTIVE") redirect(homeFor(session.user));

  return (
    <AuthShell title="Join CareFund" description="An admin approves every new donor before they can use the dashboard.">
      <RegisterForm />
      <p className="text-sm text-muted-foreground">
        Already registered? <Link href="/login" className="font-semibold text-teal-300 hover:text-teal-200">Sign in</Link>
      </p>
    </AuthShell>
  );
}
