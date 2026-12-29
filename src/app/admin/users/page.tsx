import { ChevronRight, Eye, MailCheck, MailQuestion } from "lucide-react";
import Link from "next/link";

import { VariesBadge } from "@/components/varies-badge";
import { formatTaka } from "@/lib/money";
import { Button } from "@/components/ui/button";
import { viewAsDonorAction } from "@/server/actions/view-as";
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
      id: true, name: true, email: true, emailVerified: true, phone: true, status: true,
      proposedAmount: true, defaultAmount: true, amountVaries: true, createdAt: true, approvedAt: true,
      _count: { select: { receipts: true, confirmations: true } },
    },
  });
  const by = (s: (typeof users)[number]["status"]) => users.filter((u) => u.status === s);
  const pending = by("PENDING_APPROVAL");
  const active = by("ACTIVE");
  const closed = [...by("INACTIVE"), ...by("REJECTED")];

  return (
    <div className="grid gap-8">
      <Section title={`Waiting for approval (${pending.length})`} dot={STATUS.PENDING_APPROVAL.dot} empty="No pending registrations.">
        {pending.map((u) => (
          <Row key={u.id} user={u} showEmailCheck detail={`Offered ${u.amountVaries ? "about " : ""}${u.proposedAmount ? formatTaka(u.proposedAmount) : "—"}${u.amountVaries ? " · says the amount may change" : ""} · registered ${date(u.createdAt)}`}>
            {u.emailVerified ? (
              <ApproveForm userId={u.id} proposedAmount={u.proposedAmount?.toString() ?? ""} amountVaries={u.amountVaries} />
            ) : (
              <p className="max-w-56 self-center text-xs text-muted-foreground">
                Approve after they confirm their email (we sent them a link).
              </p>
            )}
            <RejectForm userId={u.id} />
          </Row>
        ))}
      </Section>

      <Section title={`Active donors (${active.length})`} dot={STATUS.ACTIVE.dot} empty="No active donors yet.">
        {active.map((u) => (
          <Row key={u.id} user={u} detail={`${u.amountVaries ? "about " : ""}${u.defaultAmount ? formatTaka(u.defaultAmount) : "—"}/month · since ${date(u.approvedAt)}`}>
            <form action={viewAsDonorAction}>
              <input type="hidden" name="userId" value={u.id} />
              <Button type="submit" size="sm" variant="outline" aria-label={`View as ${u.name}`}><Eye /> View as donor</Button>
            </form>
            <DeactivateForm userId={u.id} />
          </Row>
        ))}
      </Section>

      <Section title={`Rejected and deactivated (${closed.length})`} dot={STATUS.REJECTED.dot} empty="None.">
        {closed.map((u) => (
          <Row key={u.id} user={u} detail={`Registered ${date(u.createdAt)}`}>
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

type Status = "PENDING_APPROVAL" | "ACTIVE" | "REJECTED" | "INACTIVE";

/** One colour per donor status: name, badge and section dot all use it. */
const STATUS: Record<Status, { label: string; name: string; badge: string; dot: string }> = {
  PENDING_APPROVAL: { label: "Waiting", name: "text-amber-300", badge: "bg-amber-400/15 text-amber-300 ring-amber-400/30", dot: "bg-amber-400" },
  ACTIVE: { label: "Active", name: "text-green-300", badge: "bg-green-400/15 text-green-300 ring-green-400/30", dot: "bg-green-400" },
  REJECTED: { label: "Rejected", name: "text-rose-300", badge: "bg-rose-400/15 text-rose-300 ring-rose-400/30", dot: "bg-rose-400" },
  INACTIVE: { label: "Deactivated", name: "text-muted-foreground", badge: "bg-ink/5 text-muted-foreground ring-ink/15", dot: "bg-ink/30" },
};

function Section({ title, dot, empty, children }: { title: string; dot: string; empty: string; children: React.ReactNode[] }) {
  return (
    <section className="grid gap-3">
      <h2 className="flex items-center gap-2 text-lg font-semibold"><span className={`size-2.5 rounded-full ${dot}`} />{title}</h2>
      {children.length ? <ul className="glass divide-y divide-ink/10 overflow-hidden">{children}</ul> : <p className="text-sm text-muted-foreground">{empty}</p>}
    </section>
  );
}

function Row({
  user, detail, showEmailCheck = false, children,
}: {
  user: { id: string; name: string; email: string; emailVerified: boolean; phone: string | null; status: Status; amountVaries: boolean };
  detail: string; showEmailCheck?: boolean; children?: React.ReactNode;
}) {
  const st = STATUS[user.status];
  return (
    <li className="flex flex-wrap items-start justify-between gap-4 p-3">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <Link href={`/admin/users/${user.id}`} className={`group inline-flex items-center gap-1 font-semibold hover:underline ${st.name}`}>
            {user.name}<ChevronRight className="size-4 text-muted-foreground transition group-hover:translate-x-0.5" />
          </Link>
          <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ${st.badge}`}>
            <span className="size-1.5 rounded-full bg-current" />
            {st.label}
          </span>
          {user.amountVaries && user.status === "ACTIVE" && <VariesBadge />}
          {showEmailCheck && (
            user.emailVerified ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-green-400/15 px-2.5 py-0.5 text-xs font-medium text-green-300 ring-1 ring-green-400/30">
                <MailCheck className="size-3.5" /> Email confirmed
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-ink/5 px-2.5 py-0.5 text-xs font-medium text-muted-foreground ring-1 ring-ink/15">
                <MailQuestion className="size-3.5" /> Email not confirmed
              </span>
            )
          )}
        </div>
        <div className="text-sm text-muted-foreground break-all">{user.email} · {user.phone ?? "no phone"}</div>
        <div className="text-sm text-muted-foreground">{detail}</div>
      </div>
      {children && <div className="flex flex-wrap gap-3">{children}</div>}
    </li>
  );
}

