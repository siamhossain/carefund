"use client";

import Link from "next/link";
import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authClient } from "@/lib/auth-client";
import { MIN_PASSWORD_LENGTH } from "@/lib/auth-rules";
import { fieldErrors, registrationSchema } from "@/lib/validation/users";

const fields = [
  { name: "name", label: "Full name", type: "text", autoComplete: "name" },
  { name: "email", label: "Email", type: "email", autoComplete: "email" },
  { name: "phone", label: "Mobile number", type: "tel", autoComplete: "tel", placeholder: "01712345678" },
  { name: "proposedAmount", label: "Monthly amount you plan to give (৳)", type: "text", inputMode: "decimal", placeholder: "1000" },
  { name: "password", label: `Password (at least ${MIN_PASSWORD_LENGTH} characters)`, type: "password", autoComplete: "new-password" },
] as const;

export function RegisterForm() {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [done, setDone] = useState(false);
  const [pending, startTransition] = useTransition();

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = registrationSchema.safeParse(Object.fromEntries(new FormData(event.currentTarget)));
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setErrors({});
    startTransition(async () => {
      const { error } = await authClient.signUp.email(parsed.data);
      if (!error) return setDone(true);
      setErrors({
        form:
          error.status === 429
            ? "Too many registrations from this network. Try again later."
            : error.code === "USER_ALREADY_EXISTS" || error.code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL"
              ? "An account with this email already exists. Try signing in."
              : error.message || "Registration failed. Please try again.",
      });
    });
  }

  if (done) {
    return (
      <p role="status" className="text-sm">
        Registration received. An admin will review it; you can{" "}
        <Link href="/login" className="underline">sign in</Link> any time to check your status.
      </p>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      {fields.map(({ name, label, ...input }) => (
        <div key={name} className="grid gap-2">
          <Label htmlFor={name}>{label}</Label>
          <Input id={name} name={name} required aria-invalid={!!errors[name]} {...input} />
          {errors[name] && <p className="text-sm text-destructive">{errors[name]}</p>}
        </div>
      ))}
      {errors.form && (
        <p role="alert" className="text-sm text-destructive">
          {errors.form}
        </p>
      )}
      <Button type="submit" disabled={pending}>
        {pending ? "Registering…" : "Register"}
      </Button>
    </form>
  );
}
