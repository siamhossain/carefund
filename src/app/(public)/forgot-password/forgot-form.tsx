"use client";

import { MailCheck } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authClient } from "@/lib/auth-client";

/** Ask for a reset link. The reply is the same whether or not the email is registered. */
export function ForgotForm() {
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = String(new FormData(event.currentTarget).get("email") ?? "").trim();
    setError(null);
    startTransition(async () => {
      const { error } = await authClient.requestPasswordReset({ email, redirectTo: "/reset-password" });
      if (error?.status === 429) return setError("Too many requests. Please wait a few minutes and try again.");
      if (error && error.status >= 500) return setError("Sending failed. Please try again later.");
      setSentTo(email);
    });
  }

  if (sentTo) {
    return (
      <>
        <p className="flex items-start gap-2 text-sm">
          <MailCheck className="mt-0.5 size-4 shrink-0 text-teal-300" />
          <span>
            If <b>{sentTo}</b> is registered, a reset link is on its way. It works for 1 hour.
            Not there in a minute? Check your <b>spam</b> folder.
          </span>
        </p>
        <Link href="/login" className="text-sm font-semibold text-teal-300 hover:text-teal-200">Back to sign in</Link>
      </>
    );
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      <div className="grid gap-2">
        <Label htmlFor="email">Email</Label>
        <Input id="email" name="email" type="email" autoComplete="email" required autoFocus />
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="submit" disabled={pending}>{pending ? "Sending…" : "Send reset link"}</Button>
      <Link href="/login" className="text-sm text-muted-foreground hover:text-foreground">Back to sign in</Link>
    </form>
  );
}
