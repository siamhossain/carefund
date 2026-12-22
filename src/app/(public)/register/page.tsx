import Link from "next/link";
import { redirect } from "next/navigation";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getSession, homeFor } from "@/server/auth/guards";

import { RegisterForm } from "./register-form";

// Auth-gated: needs the session before anything renders, so no static shell.
export const instant = false;

export default async function RegisterPage() {
  const session = await getSession();
  if (session && session.user.status !== "INACTIVE") redirect(homeFor(session.user));

  return (
    <main className="flex flex-1 items-center justify-center p-4">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle>Join CareFund</CardTitle>
          <CardDescription>An admin approves every new donor before they can sign in to the dashboard.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <RegisterForm />
          <p className="text-sm text-muted-foreground">
            Already registered? <Link href="/login" className="underline">Sign in</Link>
          </p>
        </CardContent>
      </Card>
    </main>
  );
}
