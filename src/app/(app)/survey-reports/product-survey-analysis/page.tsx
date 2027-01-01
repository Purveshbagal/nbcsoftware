import { ClipboardCheck, Hourglass, IndianRupee, Package } from "lucide-react";

import { AutoRefresh } from "@/components/auto-refresh";
import { LedgerStat, UserFilter } from "@/components/payment-ledger";
import { PageHeader } from "@/components/sfa/page-header";
import { SelectFilter } from "@/components/select-filter";
import { connectToDatabase } from "@/lib/mongodb";
import { formatRupees, loadLedger, summarizeByUser, type LedgerPayment } from "@/lib/payment-ledger";
import { inPeriod, PERIOD_OPTIONS, periodLabel, periodRange } from "@/lib/report-period";

const BASE = "/survey-reports/product-survey-analysis";

type ProductRow = {
  product: string;
  payments: number;
  completed: number;
  pending: number;
  doctors: number;
  amount: number;
  given: number;
  givenCount: number;
};

function byProduct(payments: LedgerPayment[]): ProductRow[] {
  const rows = new Map<string, ProductRow & { doctorSet: Set<string> }>();
  for (const p of payments) {
    const product = p.productName?.trim() || "No product";
    const row =
      rows.get(product) ??
      { product, payments: 0, completed: 0, pending: 0, doctors: 0, amount: 0, given: 0, givenCount: 0, doctorSet: new Set<string>() };
    row.payments += 1;
    // A survey is complete once it has been uploaded (every stage after "awaiting survey").
    if (p.stage === "awaiting-survey") row.pending += 1;
    else row.completed += 1;
    row.amount += p.amount;
    if (p.stage === "given") {
      row.given += p.amount;
      row.givenCount += 1;
    }
    row.doctorSet.add(p.doctorId);
    rows.set(product, row);
  }
  return [...rows.values()]
    .map(({ doctorSet, ...row }) => ({ ...row, doctors: doctorSet.size }))
    .sort((a, b) => b.amount - a.amount);
}

const pct = (part: number, whole: number) => (whole ? Math.round((part / whole) * 100) : 0);

export default async function ProductSurveyAnalysisPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { user, period } = await searchParams;
  const selectedUser = typeof user === "string" ? user : undefined;
  const selectedPeriod = typeof period === "string" ? period : undefined;
  const range = periodRange(selectedPeriod);

  await connectToDatabase();
  const ledger = await loadLedger();
  const users = await summarizeByUser(ledger);

  const filtered = ledger.filter(
    (p) => (!selectedUser || p.user.username === selectedUser) && inPeriod(p.createdAt, range)
  );
  const rows = byProduct(filtered);

  const total = filtered.length;
  const completed = filtered.filter((p) => p.stage !== "awaiting-survey").length;
  const amount = filtered.reduce((sum, p) => sum + p.amount, 0);
  const selectedName = users.find((u) => u.username === selectedUser)?.name;
  const params = { user: selectedUser, period: selectedPeriod };

  return (
    <div className="flex flex-1 flex-col gap-5">
      <AutoRefresh />
      <PageHeader
        title="Product Survey Analysis"
        description={`Product-wise survey responses, completion rates and payments — ${periodLabel(selectedPeriod)}${
          selectedName ? `, ${selectedName}` : ", all users"
        }.`}
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <LedgerStat label="Products" value={rows.length.toLocaleString("en-IN")} icon={Package} tone="bg-blue-50 text-blue-700" />
        <LedgerStat
          label="Surveys completed"
          value={completed.toLocaleString("en-IN")}
          detail={`${pct(completed, total)}% of ${total.toLocaleString("en-IN")} requests`}
          icon={ClipboardCheck}
          tone="bg-green-50 text-green-700"
        />
        <LedgerStat
          label="Surveys pending"
          value={(total - completed).toLocaleString("en-IN")}
          icon={Hourglass}
          tone="bg-amber-50 text-amber-700"
        />
        <LedgerStat label="Payment amount" value={formatRupees(amount)} icon={IndianRupee} tone="bg-violet-50 text-violet-700" />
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
      </div>
      <UserFilter basePath={BASE} users={users} selected={selectedUser} currentParams={{ period: selectedPeriod }} />

      <div className="bg-card rounded-lg border">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b">
              <tr className="bg-muted/50">
                <th className="p-3 text-left font-medium">Product</th>
                <th className="p-3 text-right font-medium">Requests</th>
                <th className="p-3 text-right font-medium">Completed</th>
                <th className="p-3 text-right font-medium">Pending</th>
                <th className="p-3 text-left font-medium">Completion</th>
                <th className="p-3 text-right font-medium">Doctors</th>
                <th className="p-3 text-right font-medium">Total amount</th>
                <th className="p-3 text-right font-medium">Given</th>
                <th className="p-3 text-right font-medium">Avg / request</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="text-muted-foreground p-8 text-center">
                    No survey payments in this period.
                  </td>
                </tr>
              ) : (
                rows.map((row) => {
                  const rate = pct(row.completed, row.payments);
                  return (
                    <tr key={row.product} className="hover:bg-muted/30 border-b last:border-0">
                      <td className="p-3 font-medium">{row.product}</td>
                      <td className="p-3 text-right tabular-nums">{row.payments}</td>
                      <td className="p-3 text-right text-green-600 tabular-nums">{row.completed}</td>
                      <td className="p-3 text-right text-amber-600 tabular-nums">{row.pending}</td>
                      <td className="p-3">
                        <div className="flex items-center gap-2">
                          <div className="bg-muted h-2 w-24 overflow-hidden rounded-full">
                            <div className="h-full rounded-full bg-green-500" style={{ width: `${rate}%` }} />
                          </div>
                          <span className="text-muted-foreground text-xs tabular-nums">{rate}%</span>
                        </div>
                      </td>
                      <td className="p-3 text-right tabular-nums">{row.doctors}</td>
                      <td className="p-3 text-right font-medium tabular-nums">{formatRupees(row.amount)}</td>
                      <td className="p-3 text-right tabular-nums">
                        {formatRupees(row.given)}
                        <span className="text-muted-foreground ml-1 text-xs">({row.givenCount})</span>
                      </td>
                      <td className="p-3 text-right tabular-nums">{formatRupees(Math.round(row.amount / row.payments))}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
