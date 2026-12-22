import Link from "next/link";
import { redirect } from "next/navigation";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getSession, homeFor } from "@/server/auth/guards";

import { LoginForm } from "./login-form";

// Auth-gated: needs the session before anything renders, so no static shell.
export const instant = false;

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const session = await getSession();
  if (session && session.user.status !== "INACTIVE") redirect(homeFor(session.user));
  const { deactivated } = await searchParams;

  return (
    <main className="flex flex-1 items-center justify-center p-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>Sign in to CareFund</CardTitle>
          <CardDescription>Private donor group. Accounts are approved by an admin.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          {deactivated && (
            <p role="status" className="text-sm text-destructive">
              Your account has been deactivated. Contact an admin.
            </p>
          )}
          <LoginForm />
          <p className="text-sm text-muted-foreground">
            New donor? <Link href="/register" className="underline">Register</Link>
          </p>
        </CardContent>
      </Card>
    </main>
  );
}
