"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { PasswordInput } from "@/components/password-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authClient } from "@/lib/auth-client";

function messageFor(error: { status: number; code?: string; message?: string }): string {
  if (error.status === 429) return "Too many sign-in attempts. Wait a minute and try again.";
  if (error.code === "EMAIL_NOT_VERIFIED") {
    return "Please confirm your email first. We just sent you a new link (check your spam folder too).";
  }
  if (error.status === 403) return error.message || "This account cannot sign in.";
  if (error.status === 401 || error.status === 400) return "Invalid email, mobile number or password.";
  return "Sign-in failed. Please try again.";
}

export function LoginForm() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError(null);
    startTransition(async () => {
      const { error } = await authClient.signIn.email({
        email: String(form.get("email") ?? ""),
        password: String(form.get("password") ?? ""),
        // No callbackURL: with one, a successful sign-in redirects there instead of to the dashboard.
        // The confirm link re-sent on an unverified attempt still leads to /email-verified (auth.ts).
      });
      if (error) {
        setError(messageFor(error));
        return;
      }
      router.replace("/"); // the home page sends each user to the right place
      router.refresh();
    });
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      <div className="grid gap-2">
        <Label htmlFor="email">Email or Mobile number</Label>
        <Input id="email" name="email" type="text" autoComplete="username" autoCapitalize="none" spellCheck={false} className="placeholder:text-sm" placeholder={"you@example.com\u00A0\u00A0or\u00A0\u00A001XXXXXXXXX"} required />
      </div>
      <div className="grid gap-2">
        <div className="flex items-center justify-between">
          <Label htmlFor="password">Password</Label>
          <Link href="/forgot-password" className="text-xs font-medium text-teal-300 hover:text-teal-200">Forgot password?</Link>
        </div>
        <PasswordInput id="password" name="password" autoComplete="current-password" required />
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" disabled={pending}>
        {pending ? "Signing in…" : "Sign in"}
      </Button>
    </form>
  );
}
