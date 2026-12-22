import { type Cell, toCsv } from "@/lib/csv";
import { formatPeriod } from "@/lib/period";
import { dayStringSchema, periodSchema } from "@/lib/validation/receipts";
import { auth } from "@/server/auth/auth";
import { db } from "@/server/db";
import { monthReport, rangeReport } from "@/server/services/reports";

const day = (d: Date, tz = "Asia/Dhaka") => d.toLocaleDateString("en-CA", { timeZone: tz }); // YYYY-MM-DD

/** GET /api/export/{receipts|expenses}?from=YYYY-MM-DD&to=YYYY-MM-DD  ·  /api/export/month?period=YYYY-MM */
export async function GET(request: Request, { params }: RouteContext<"/api/export/[report]">) {
  const session = await auth.api.getSession({ headers: request.headers });
  if (session?.user.role !== "ADMIN" || session.user.status !== "ACTIVE") {
    return new Response("Forbidden", { status: 403 });
  }
  const { report } = await params;
  const q = new URL(request.url).searchParams;

  let name: string;
  let header: string[];
  let rows: Cell[][];

  if (report === "month") {
    const period = periodSchema.safeParse(q.get("period") ?? "");
    if (!period.success) return new Response("Bad period", { status: 400 });
    const m = await monthReport(db, period.data);
    name = `carefund-month-${formatPeriod(period.data)}`;
    header = ["Donor", "Email", "Phone", "Expected", "Paid", "Outstanding", "Status", "Confirmation", "Override reason"];
    rows = m.rows.map((r) => [
      r.donor, r.email, r.phone, r.expected.toFixed(2), r.paid.toFixed(2), r.outstanding.toFixed(2), r.status, r.confirmation, r.overrideReason,
    ]);
  } else if (report === "receipts" || report === "expenses") {
    const from = dayStringSchema.safeParse(q.get("from") ?? "");
    const to = dayStringSchema.safeParse(q.get("to") ?? "");
    if (!from.success || !to.success || from.data > to.data) return new Response("Bad date range", { status: 400 });
    const r = await rangeReport(db, from.data, to.data);
    name = `carefund-${report}-${from.data}-to-${to.data}`;
    if (report === "receipts") {
      header = ["Date", "Donor", "Amount", "Channel", "Account", "Reference", "Allocated to"];
      rows = r.receipts.map((x) => [
        day(x.receivedAt), x.user.name, x.amount.toFixed(2), x.channel, x.account.name, x.reference,
        x.allocations.map((a) => `${formatPeriod(a.contribution.period)}: ${a.amount.toFixed(2)}`).join("; "),
      ]);
    } else {
      header = ["Date", "Category", "Description", "Amount", "Account", "Reference"];
      rows = r.expenses.map((x) => [day(x.date, "UTC"), x.category, x.description, x.amount.toFixed(2), x.account.name, x.reference]);
    }
  } else {
    return new Response("Unknown report", { status: 404 });
  }

  await db.auditLog.create({
    data: { actorId: session.user.id, action: "EXPORT", entityType: "Report", entityId: name, after: { rows: rows.length } },
  });

  return new Response(toCsv(header, rows), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${name}.csv"`,
      "cache-control": "no-store",
    },
  });
}
