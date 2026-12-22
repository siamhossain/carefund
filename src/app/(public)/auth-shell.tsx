import { Brand } from "@/components/brand";

/** Centered glass card on the aurora background, for sign-in, register and status pages. */
export function AuthShell({ title, description, children }: { title: string; description?: React.ReactNode; children: React.ReactNode }) {
  return (
    <main className="relative flex flex-1 items-center justify-center p-4">
      <div className="pointer-events-none absolute top-1/2 left-1/2 size-[32rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-teal-500/15 blur-3xl" />
      <div className="relative w-full max-w-sm">
        <div className="mb-6 flex justify-center"><Brand /></div>
        <div className="glass p-6 shadow-2xl shadow-black/40">
          <h1 className="text-xl font-bold">{title}</h1>
          {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
          <div className="mt-5 grid gap-4">{children}</div>
        </div>
      </div>
    </main>
  );
}
