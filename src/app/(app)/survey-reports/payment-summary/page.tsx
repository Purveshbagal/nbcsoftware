import { CircleCheckBig, Hourglass, IndianRupee, Users } from "lucide-react";

import { AutoRefresh } from "@/components/auto-refresh";
import { LedgerStat, UserFilter } from "@/components/payment-ledger";
import { PageHeader } from "@/components/sfa/page-header";
import { SelectFilter } from "@/components/select-filter";
import { connectToDatabase } from "@/lib/mongodb";
import { formatRupees, isPaid, loadLedger, summarizeByUser, type LedgerPayment } from "@/lib/payment-ledger";
import { inPeriod, monthKey, monthLabel, PERIOD_OPTIONS, periodLabel, periodRange } from "@/lib/report-period";

const BASE = "/survey-reports/payment-summary";

type SummaryRow = {
  key: string;
  label: string;
  detail?: string;
  count: number;
  total: number;
  given: number;
  givenCount: number;
  pending: number;
  pendingCount: number;
};

/** Totals per group; "given" = handed over to the doctor, everything else is pending. */
function summarize(
  payments: LedgerPayment[],
  keyOf: (p: LedgerPayment) => { key: string; label: string; detail?: string }
): SummaryRow[] {
  const rows = new Map<string, SummaryRow>();
  for (const p of payments) {
    const { key, label, detail } = keyOf(p);
    const row =
      rows.get(key) ?? { key, label, detail, count: 0, total: 0, given: 0, givenCount: 0, pending: 0, pendingCount: 0 };
    row.count += 1;
    row.total += p.amount;
    if (isPaid(p)) {
      row.given += p.amount;
      row.givenCount += 1;
    } else {
      row.pending += p.amount;
      row.pendingCount += 1;
    }
    rows.set(key, row);
  }
  return [...rows.values()];
}

function SummaryTable({
  title,
  firstColumn,
  rows,
  limit,
}: {
  title: string;
  firstColumn: string;
  rows: SummaryRow[];
  limit?: number;
}) {
  const shown = limit ? rows.slice(0, limit) : rows;
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold">
        {title}
        {limit && rows.length > limit ? (
          <span className="text-muted-foreground ml-2 text-xs font-normal">
            top {limit} of {rows.length}
          </span>
        ) : null}
      </h3>
      <div className="bg-card rounded-lg border">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b">
              <tr className="bg-muted/50">
                <th className="p-3 text-left font-medium">{firstColumn}</th>
                <th className="p-3 text-right font-medium">Payments</th>
                <th className="p-3 text-right font-medium">Total</th>
                <th className="p-3 text-right font-medium">Given</th>
                <th className="p-3 text-right font-medium">Pending</th>
              </tr>
            </thead>
            <tbody>
              {shown.length === 0 ? (
                <tr>
                  <td colSpan={5} className="text-muted-foreground p-6 text-center">
                    No payments in this period.
                  </td>
                </tr>
              ) : (
                shown.map((row) => (
                  <tr key={row.key} className="hover:bg-muted/30 border-b last:border-0">
                    <td className="p-3 font-medium">
                      {row.label}
                      {row.detail ? (
                        <span className="text-muted-foreground ml-2 font-mono text-xs">{row.detail}</span>
                      ) : null}
                    </td>
                    <td className="p-3 text-right tabular-nums">{row.count}</td>
                    <td className="p-3 text-right font-medium tabular-nums">{formatRupees(row.total)}</td>
                    <td className="p-3 text-right text-green-600 tabular-nums">
                      {formatRupees(row.given)}
                      <span className="text-muted-foreground ml-1 text-xs">({row.givenCount})</span>
                    </td>
                    <td className="p-3 text-right text-amber-600 tabular-nums">
                      {formatRupees(row.pending)}
                      <span className="text-muted-foreground ml-1 text-xs">({row.pendingCount})</span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

export default async function PaymentSummaryReportPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { user, period, status } = await searchParams;
  const selectedUser = typeof user === "string" ? user : undefined;
  const selectedPeriod = typeof period === "string" ? period : undefined;
  const selectedStatus = status === "given" || status === "pending" ? status : undefined;
  const range = periodRange(selectedPeriod);

  await connectToDatabase();
  const ledger = await loadLedger();
  const users = await summarizeByUser(ledger);

  const filtered = ledger.filter(
    (p) =>
      (!selectedUser || p.user.username === selectedUser) &&
      inPeriod(p.createdAt, range) &&
      (!selectedStatus || (selectedStatus === "given") === isPaid(p))
  );

  const [overall] = summarize(filtered, () => ({ key: "all", label: "All" }));
  const totals = overall ?? { count: 0, total: 0, given: 0, givenCount: 0, pending: 0, pendingCount: 0 };
  const byTotal = (a: SummaryRow, b: SummaryRow) => b.total - a.total;

  const byProduct = summarize(filtered, (p) => {
    const name = p.productName?.trim() || "No product";
    return { key: name, label: name };
  }).sort(byTotal);
  const byUser = summarize(filtered, (p) => ({ key: p.user.username, label: p.user.name || p.user.username })).sort(byTotal);
  const byDoctor = summarize(filtered, (p) => ({ key: p.doctorId, label: p.doctorName || "Unknown", detail: p.doctorId })).sort(
    byTotal
  );
  const byMonth = summarize(filtered, (p) => {
    const key = monthKey(p.createdAt);
    return { key, label: monthLabel(key) };
  }).sort((a, b) => b.key.localeCompare(a.key));

  const selectedName = users.find((u) => u.username === selectedUser)?.name;
  const params = { user: selectedUser, period: selectedPeriod, status: selectedStatus };

  return (
    <div className="flex flex-1 flex-col gap-5">
      <AutoRefresh />
      <PageHeader
        title="Payment Summary Report"
        description={`Payments by product, user, doctor and month, pending vs. given — ${periodLabel(selectedPeriod)}${
          selectedName ? `, ${selectedName}` : ", all users"
        }.`}
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <LedgerStat
          label="Total payments"
          value={formatRupees(totals.total)}
          detail={`${totals.count.toLocaleString("en-IN")} requests`}
          icon={IndianRupee}
          tone="bg-violet-50 text-violet-700"
        />
        <LedgerStat
          label="Given"
          value={formatRupees(totals.given)}
          detail={`${totals.givenCount.toLocaleString("en-IN")} handed over`}
          icon={CircleCheckBig}
          tone="bg-green-50 text-green-700"
        />
        <LedgerStat
          label="Pending"
          value={formatRupees(totals.pending)}
          detail={`${totals.pendingCount.toLocaleString("en-IN")} not yet given`}
          icon={Hourglass}
          tone="bg-amber-50 text-amber-700"
        />
        <LedgerStat
          label="Doctors paid"
          value={byDoctor.length.toLocaleString("en-IN")}
          detail={`${byUser.length} users`}
          icon={Users}
          tone="bg-blue-50 text-blue-700"
        />
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end sm:gap-4">
        <SelectFilter
          label="Period"
          value={selectedPeriod || "all"}
          options={PERIOD_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
          basePath={BASE}
          currentParams={params}
          paramName="period"
        />
        <SelectFilter
          label="Status"
          value={selectedStatus || "all"}
          options={[
            { value: "all", label: "Pending and given" },
            { value: "pending", label: "Pending only" },
            { value: "given", label: "Given only" },
          ]}
          basePath={BASE}
          currentParams={params}
          paramName="status"
        />
      </div>
      <UserFilter
        basePath={BASE}
        users={users}
        selected={selectedUser}
        currentParams={{ period: selectedPeriod, status: selectedStatus }}
      />

      <div className="grid gap-5 xl:grid-cols-2">
        <SummaryTable title="By product" firstColumn="Product" rows={byProduct} />
        <SummaryTable title="By month" firstColumn="Month" rows={byMonth} />
      </div>
      {!selectedUser && <SummaryTable title="By user" firstColumn="User" rows={byUser} />}
      <SummaryTable title="By doctor" firstColumn="Doctor" rows={byDoctor} limit={50} />
    </div>
  );
}
