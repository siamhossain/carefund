"use client";

import { CircleCheck, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";

import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authClient } from "@/lib/auth-client";
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from "@/lib/auth-rules";

export function LinkProblem() {
  return (
    <>
      <p className="flex items-start gap-2 text-sm text-muted-foreground">
        <TriangleAlert className="mt-0.5 size-4 shrink-0 text-amber-300" />
        Reset links work for 1 hour and only once. Ask for a new one below.
      </p>
      <Link href="/forgot-password" className={buttonVariants({ className: "w-full" })}>Get a new link</Link>
      <Link href="/login" className="text-sm text-muted-foreground hover:text-foreground">Back to sign in</Link>
    </>
  );
}

/** Set a new password with the token from the emailed link. */
export function ResetForm({ token }: { token: string }) {
  const [state, setState] = useState<"form" | "done" | "expired">("form");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const password = String(form.get("password") ?? "");
    const confirm = String(form.get("confirm") ?? "");
    setError(null);
    if (password.length < MIN_PASSWORD_LENGTH) return setError(`Use at least ${MIN_PASSWORD_LENGTH} characters.`);
    if (password !== confirm) return setError("The two passwords don't match.");
    startTransition(async () => {
      const { error } = await authClient.resetPassword({ newPassword: password, token });
      if (!error) return setState("done");
      if (error.status === 429) return setError("Too many attempts. Please wait a few minutes and try again.");
      if (error.code === "INVALID_TOKEN" || error.code === "USER_NOT_FOUND") return setState("expired");
      if (error.code === "PASSWORD_TOO_SHORT" || error.code === "PASSWORD_TOO_LONG") {
        return setError(`Use ${MIN_PASSWORD_LENGTH} to ${MAX_PASSWORD_LENGTH} characters.`);
      }
      setError("Couldn't change the password. Please try again.");
    });
  }

  if (state === "expired") return <LinkProblem />;

  if (state === "done") {
    return (
      <>
        <p className="flex items-start gap-2 text-sm">
          <CircleCheck className="mt-0.5 size-4 shrink-0 text-green-300" />
          Password changed. You were signed out on all devices; sign in with your new password.
        </p>
        <Link href="/login" className={buttonVariants({ className: "w-full" })}>Sign in</Link>
      </>
    );
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      <div className="grid gap-2">
        <Label htmlFor="password">New password</Label>
        <Input id="password" name="password" type="password" autoComplete="new-password" minLength={MIN_PASSWORD_LENGTH} maxLength={MAX_PASSWORD_LENGTH} required autoFocus />
        <p className="text-xs text-muted-foreground">At least {MIN_PASSWORD_LENGTH} characters.</p>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="confirm">Type it again</Label>
        <Input id="confirm" name="confirm" type="password" autoComplete="new-password" required />
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save new password"}</Button>
    </form>
  );
}
