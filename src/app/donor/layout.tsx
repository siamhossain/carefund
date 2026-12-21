import { AppHeader } from "@/components/app-header";
import { requireActiveDonor } from "@/server/auth/guards";

// Auth-gated: needs the session before anything renders, so no static shell.
export const instant = false;

export default async function DonorLayout({ children }: LayoutProps<"/donor">) {
  const { user } = await requireActiveDonor();
  return (
    <>
      <AppHeader title="Donor" userName={user.name} />
      <div className="mx-auto w-full max-w-5xl flex-1 p-4">{children}</div>
    </>
  );
}
