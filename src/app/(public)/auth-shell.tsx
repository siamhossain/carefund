import { Brand } from "@/components/brand";
import { ThemeToggle } from "@/components/theme-toggle";

/** Centered card, for sign-in, register and status pages. */
export function AuthShell({ title, description, children }: { title: string; description?: React.ReactNode; children: React.ReactNode }) {
  return (
    <main className="relative flex flex-1 items-center justify-center p-4">
      <ThemeToggle className="absolute top-4 right-4" />
      <div className="relative w-full max-w-sm">
        <div className="mb-6 flex justify-center"><Brand /></div>
        <div className="glass p-6 shadow-xl">
          <h1 className="text-xl font-bold">{title}</h1>
          {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
          <div className="mt-5 grid gap-4">{children}</div>
        </div>
      </div>
    </main>
  );
}
