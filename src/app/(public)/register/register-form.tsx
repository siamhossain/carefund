"use client";

import { MailCheck } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";

import { PasswordInput } from "@/components/password-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authClient } from "@/lib/auth-client";
import { MIN_PASSWORD_LENGTH } from "@/lib/auth-rules";
import { fieldErrors, registrationSchema } from "@/lib/validation/users";

const fields = [
  {
    name: "name",
    label: "Full name",
    type: "text",
    autoComplete: "name",
    placeholder: "Your full name",
  },
  {
    name: "email",
    label: "Email",
    type: "email",
    autoComplete: "email",
    placeholder: "you@example.com",
  },
  {
    name: "phone",
    label: "Mobile number",
    type: "tel",
    autoComplete: "tel",
    placeholder: "01XXXXXXXXX",
  },
  {
    name: "proposedAmount",
    label: "Monthly amount you plan to give (৳)",
    type: "text",
    inputMode: "decimal",
    placeholder: "e.g. 1000",
  },
  {
    name: "password",
    label: `Password (at least ${MIN_PASSWORD_LENGTH} characters)`,
    type: "password",
    autoComplete: "new-password",
  },
] as const;

export function RegisterForm() {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = registrationSchema.safeParse(
      Object.fromEntries(new FormData(event.currentTarget)),
    );
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setErrors({});
    startTransition(async () => {
      const { error } = await authClient.signUp.email({
        ...parsed.data,
        callbackURL: "/email-verified",
      });
      if (!error) return setSentTo(parsed.data.email);
      setErrors({
        form:
          error.status === 429
            ? "Too many registrations from this network. Try again later."
            : error.code === "USER_ALREADY_EXISTS" ||
                error.code === "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL"
              ? "An account with this email already exists. Try signing in."
              : error.message || "Registration failed. Please try again.",
      });
    });
  }

  if (sentTo) {
    return (
      <div role="status" className="grid gap-3 text-sm">
        <p className="flex items-center gap-2 text-base font-semibold">
          <MailCheck className="size-5 text-teal-300" /> Check your email
        </p>
        <p>
          We sent a link to <b className="break-all">{sentTo}</b>. Open it to
          confirm your email; after that an admin will review your registration.
        </p>
        <p className="text-muted-foreground">
          Not there after a few minutes? Check your spam folder. Signing in also
          sends a new link.
        </p>
        <Link
          href="/login"
          className="font-semibold text-teal-300 hover:text-teal-200"
        >
          Go to sign in
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      {fields.map(({ name, label, ...input }) => (
        <div key={name} className="grid gap-2">
          <Label htmlFor={name}>{label}</Label>
          {input.type === "password" ? (
            <PasswordInput
              id={name}
              name={name}
              required
              aria-invalid={!!errors[name]}
              autoComplete={input.autoComplete}
            />
          ) : (
            <Input
              id={name}
              name={name}
              required
              aria-invalid={!!errors[name]}
              {...input}
            />
          )}
          {errors[name] && (
            <p className="text-sm text-destructive">{errors[name]}</p>
          )}
          {name === "proposedAmount" && (
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                name="amountVaries"
                className="mt-0.5 size-4 shrink-0 accent-[#0F766E]"
              />
              <span>My amount may change each month</span>
            </label>
          )}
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
