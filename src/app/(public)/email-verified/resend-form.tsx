"use client";

import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authClient } from "@/lib/auth-client";

/** Ask for a new confirmation link. The reply never says whether the email is registered. */
export function ResendForm() {
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = String(new FormData(event.currentTarget).get("email") ?? "").trim();
    setMessage(null);
    startTransition(async () => {
      const { error } = await authClient.sendVerificationEmail({ email, callbackURL: "/email-verified" });
      setMessage(
        error?.status === 429
          ? { ok: false, text: "Too many requests. Please wait a few minutes and try again." }
          : error && error.status >= 500
            ? { ok: false, text: "Sending failed. Please try again later." }
            : { ok: true, text: "If that email is registered and not yet confirmed, a new link is on its way." },
      );
    });
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-3">
      <div className="grid gap-2">
        <Label htmlFor="email">Email</Label>
        <Input id="email" name="email" type="email" autoComplete="email" required />
      </div>
      {message && (
        <p role={message.ok ? "status" : "alert"} className={`text-sm ${message.ok ? "text-muted-foreground" : "text-destructive"}`}>
          {message.text}
        </p>
      )}
      <Button type="submit" disabled={pending}>{pending ? "Sending…" : "Send a new link"}</Button>
    </form>
  );
}
