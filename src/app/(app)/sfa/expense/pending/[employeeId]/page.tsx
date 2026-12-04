import { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import mongoose from "mongoose";
import { format } from "date-fns";
import { ArrowLeft, Navigation } from "lucide-react";

import { PageHeader } from "@/components/sfa/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { istDateKey } from "@/lib/labs-auth";
import { connectToDatabase } from "@/lib/mongodb";
import { PAYABLE_EXPENSE_FILTER, remainingOf, round2 } from "@/lib/expense-balance";
import ExpenseModel from "@/models/Expense";

export const metadata: Metadata = {
  title: "Pending Expenses",
};

const WORK_PLAN_LABELS: Record<string, string> = {
  headquarter: "Headquarter",
  "in-city": "Outstation",
  outstation: "Ex Station",
};

const MODE_LABELS: Record<string, string> = {
  bike: "Bike",
  car: "Car",
  "public-transport": "Public Transport",
};

const RANGES = [
  { key: "all", label: "All" },
  { key: "this-month", label: "This month" },
  { key: "previous-month", label: "Previous month" },
  { key: "last-30", label: "Last 30 days" },
  { key: "custom", label: "Custom" },
] as const;

const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;

/** `YYYY-MM-DD` moved by `days` (calendar arithmetic on the key itself). */
function shiftDay(key: string, days: number) {
  const d = new Date(`${key}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** The From–To days (India time, both inclusive) for a range; null = no limit. */
function rangeDays(range: string, from?: string, to?: string): { from?: string; to?: string } {
  const today = istDateKey();
  const monthStart = `${today.slice(0, 7)}-01`;
  switch (range) {
    case "this-month":
      return { from: monthStart, to: today };
    case "previous-month": {
      const lastOfPrevious = shiftDay(monthStart, -1);
      return { from: `${lastOfPrevious.slice(0, 7)}-01`, to: lastOfPrevious };
    }
    case "last-30":
      return { from: shiftDay(today, -29), to: today };
    case "custom":
      return {
        from: from && DAY_KEY.test(from) ? from : undefined,
        to: to && DAY_KEY.test(to) ? to : undefined,
      };
    default:
      return {};
  }
}

function inr(value: number) {
  return `₹${value.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

type ExpenseDoc = {
  _id: unknown;
  employeeName?: string;
  zone?: string;
  division?: string;
  designation?: string;
  expenseDate?: Date;
  workPlan?: string;
  fromTaluka?: string;
  toTaluka?: string;
  distanceKm?: number;
  travelMode?: string;
  travelAllowance?: number;
  workPlanAllowance?: number;
  requestedExpenses?: number;
  totalAmount?: number;
  paidAmount?: number;
};

/** One employee's pending expenses, date-wise (opened from Pending Expense). */
export default async function EmployeePendingExpensePage({
  params,
  searchParams,
}: {
  params: Promise<{ employeeId: string }>;
  searchParams: Promise<{ range?: string; from?: string; to?: string }>;
}) {
  const { employeeId } = await params;
  if (!mongoose.isValidObjectId(employeeId)) notFound();
  const query = await searchParams;
  const range = RANGES.some((r) => r.key === query.range) ? query.range! : "all";
  const days = rangeDays(range, query.from, query.to);

  // Expense dates are stored as midnight India time.
  const dateFilter: Record<string, Date> = {};
  if (days.from) dateFilter.$gte = new Date(`${days.from}T00:00:00+05:30`);
  if (days.to) dateFilter.$lt = new Date(`${shiftDay(days.to, 1)}T00:00:00+05:30`);

  await connectToDatabase();
  const [docs, anyExpense] = await Promise.all([
    ExpenseModel.find({
      ...PAYABLE_EXPENSE_FILTER,
      employeeId,
      ...(Object.keys(dateFilter).length ? { expenseDate: dateFilter } : {}),
    })
      .sort({ expenseDate: -1 })
      .lean<ExpenseDoc[]>(),
    // The header (name, designation…) comes from any expense of this employee,
    // so a range with nothing in it still shows who this is.
    ExpenseModel.findOne({ employeeId })
      .select("employeeName zone division designation")
      .sort({ expenseDate: -1 })
      .lean<ExpenseDoc>(),
  ]);
  if (!anyExpense) notFound();
  const base = `/sfa/expense/pending/${employeeId}`;

  const expenses = docs
    .map((e) => ({
      id: String(e._id),
      expenseDate: e.expenseDate,
      workPlan: e.workPlan ?? "",
      fromTaluka: e.fromTaluka ?? "",
      toTaluka: e.toTaluka ?? "",
      distanceKm: e.distanceKm ?? 0,
      travelMode: e.travelMode ?? "",
      travelAllowance: e.travelAllowance ?? 0,
      workPlanAllowance: e.workPlanAllowance ?? 0,
      requestedExpenses: e.requestedExpenses ?? 0,
      totalAmount: e.totalAmount ?? 0,
      paidAmount: e.paidAmount ?? 0,
    }))
    .filter((e) => remainingOf(e) > 0);

  const first = anyExpense;
  const totalPending = round2(expenses.reduce((sum, e) => sum + remainingOf(e), 0));
  const subtitle = [first.designation, first.zone, first.division].filter(Boolean).join(" • ");

  return (
    <div className="flex flex-1 flex-col gap-6">
      <Button
        variant="ghost"
        size="sm"
        className="-ml-2 w-fit"
        nativeButton={false}
        render={<Link href="/sfa/expense/pending" />}
      >
        <ArrowLeft />
        All employees
      </Button>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageHeader title={first.employeeName || "Employee"} description={subtitle || "Pending expenses"} />
        <div className="text-right">
          <p className="text-muted-foreground text-sm">Total Pending</p>
          <p
            className={
              totalPending > 0 ? "text-2xl font-bold text-amber-600" : "text-2xl font-bold text-green-600"
            }
          >
            {inr(totalPending)}
          </p>
        </div>
      </div>

      {/* Date filter */}
      <div className="flex flex-wrap items-center gap-2">
        {RANGES.map((r) => (
          <Button
            key={r.key}
            size="sm"
            variant={range === r.key ? "default" : "outline"}
            nativeButton={false}
            render={
              <Link
                href={r.key === "all" ? base : r.key === "custom" ? `${base}?range=custom` : `${base}?range=${r.key}`}
              />
            }
          >
            {r.label}
          </Button>
        ))}
        {range !== "all" && (days.from || days.to) && (
          <span className="text-muted-foreground text-sm">
            {days.from ? format(new Date(`${days.from}T00:00:00`), "dd MMM yyyy") : "…"} –{" "}
            {days.to ? format(new Date(`${days.to}T00:00:00`), "dd MMM yyyy") : "…"}
          </span>
        )}
      </div>

      {range === "custom" && (
        <form method="get" action={base} className="flex flex-wrap items-end gap-3">
          <input type="hidden" name="range" value="custom" />
          <label className="flex flex-col gap-1 text-sm">
            From
            <Input type="date" name="from" defaultValue={days.from ?? ""} className="w-44" />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            To
            <Input type="date" name="to" defaultValue={days.to ?? ""} className="w-44" />
          </label>
          <Button type="submit" size="sm">
            Apply
          </Button>
        </form>
      )}

      <div className="space-y-2">
        {expenses.length === 0 && (
          <p className="text-muted-foreground rounded-lg border py-8 text-center text-sm">
            {range === "all" ? "No pending expenses — all paid" : "No pending expenses in this period"}
          </p>
        )}
        {expenses.map((expense) => (
          <div key={expense.id} className="rounded-md border bg-gray-50 p-3">
            <div className="flex items-start justify-between">
              <div className="flex-1">
                <div className="mb-1 flex items-center gap-3">
                  <span className="text-muted-foreground text-sm">
                    {expense.expenseDate ? format(new Date(expense.expenseDate), "dd MMM yyyy") : "-"}
                  </span>
                  <span className="rounded-full bg-blue-100 px-2 py-0.5 text-xs text-blue-700">
                    {WORK_PLAN_LABELS[expense.workPlan] || expense.workPlan}
                  </span>
                </div>

                {expense.workPlan === "outstation" && (
                  <div className="mb-1 flex items-center gap-2 text-sm">
                    <Navigation className="text-muted-foreground h-3 w-3" />
                    <span>
                      {expense.fromTaluka} → {expense.toTaluka}
                    </span>
                    <span className="text-muted-foreground">({expense.distanceKm} km)</span>
                    {expense.travelMode && (
                      <span className="text-muted-foreground">
                        • {MODE_LABELS[expense.travelMode] || expense.travelMode}
                      </span>
                    )}
                  </div>
                )}

                <div className="text-muted-foreground text-sm">
                  Travel: ₹{expense.travelAllowance} + Work Plan: ₹{expense.workPlanAllowance}
                  {expense.requestedExpenses > 0 && ` + Requests: ₹${expense.requestedExpenses}`}
                </div>
              </div>

              <div className="text-right">
                <p className="font-semibold">{inr(remainingOf(expense))}</p>
                {expense.paidAmount > 0 && (
                  <p className="text-muted-foreground text-xs">
                    Paid {inr(expense.paidAmount)} of {inr(expense.totalAmount)}
                  </p>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
