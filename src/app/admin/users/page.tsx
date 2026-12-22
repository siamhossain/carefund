import { ChevronRight } from "lucide-react";
import Link from "next/link";

import { formatTaka } from "@/lib/money";
import { requireAdmin } from "@/server/auth/guards";
import { db } from "@/server/db";

import { ApproveForm, DeactivateForm, DeleteForm, RejectForm } from "./user-forms";
import { formatDate } from "@/lib/date";

// Auth-gated: needs the session before anything renders, so no static shell.
export const instant = false;

const date = (d: Date | null) => (d ? formatDate(d) : "—");

export default async function UsersPage() {
  await requireAdmin();
  const users = await db.user.findMany({
    where: { role: "DONOR" },
    orderBy: [{ createdAt: "asc" }],
    select: {
      id: true, name: true, email: true, phone: true, status: true,
      proposedAmount: true, defaultAmount: true, createdAt: true, approvedAt: true,
      _count: { select: { receipts: true, confirmations: true } },
    },
  });
  const by = (s: (typeof users)[number]["status"]) => users.filter((u) => u.status === s);
  const pending = by("PENDING_APPROVAL");
  const active = by("ACTIVE");
  const closed = [...by("INACTIVE"), ...by("REJECTED")];

  return (
    <div className="grid gap-8">
      <Section title={`Waiting for approval (${pending.length})`} empty="No pending registrations.">
        {pending.map((u) => (
          <Row key={u.id} user={u} detail={`Offered ${u.proposedAmount ? formatTaka(u.proposedAmount) : "—"} · registered ${date(u.createdAt)}`}>
            <ApproveForm userId={u.id} proposedAmount={u.proposedAmount?.toString() ?? ""} />
            <RejectForm userId={u.id} />
          </Row>
        ))}
      </Section>

      <Section title={`Active donors (${active.length})`} empty="No active donors yet.">
        {active.map((u) => (
          <Row key={u.id} user={u} detail={`${u.defaultAmount ? formatTaka(u.defaultAmount) : "—"}/month · since ${date(u.approvedAt)}`}>
            <DeactivateForm userId={u.id} />
          </Row>
        ))}
      </Section>

      <Section title={`Rejected and deactivated (${closed.length})`} empty="None.">
        {closed.map((u) => (
          <Row key={u.id} user={u} detail={u.status === "INACTIVE" ? "Deactivated" : "Rejected"}>
            <DeleteForm userId={u.id} name={u.name} receipts={u._count.receipts} confirmations={u._count.confirmations} />
          </Row>
        ))}
      </Section>
      <p className="text-xs text-muted-foreground">
        Reasons for every change are kept in the audit log. To delete an active donor, deactivate them first.
        Deleting erases their payments too, so fund totals and reports go down by what they paid.
      </p>
    </div>
  );
}

function Section({ title, empty, children }: { title: string; empty: string; children: React.ReactNode[] }) {
  return (
    <section className="grid gap-3">
      <h2 className="text-lg font-semibold">{title}</h2>
      {children.length ? <ul className="glass divide-y divide-white/10 overflow-hidden">{children}</ul> : <p className="text-sm text-muted-foreground">{empty}</p>}
    </section>
  );
}

function Row({
  user, detail, children,
}: { user: { id: string; name: string; email: string; phone: string | null }; detail: string; children?: React.ReactNode }) {
  return (
    <li className="flex flex-wrap items-start justify-between gap-4 p-3">
      <div className="min-w-0">
        <Link href={`/admin/users/${user.id}`} className="group inline-flex items-center gap-1 font-medium hover:text-teal-300">
          {user.name}<ChevronRight className="size-4 text-muted-foreground transition group-hover:translate-x-0.5 group-hover:text-teal-300" />
        </Link>
        <div className="text-sm text-muted-foreground break-all">{user.email} · {user.phone ?? "no phone"}</div>
        <div className="text-sm text-muted-foreground">{detail}</div>
      </div>
      {children && <div className="flex flex-wrap gap-3">{children}</div>}
    </li>
  );
}

