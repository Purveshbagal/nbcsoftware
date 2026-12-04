import { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import mongoose from "mongoose";
import { ArrowLeft } from "lucide-react";

import { PageHeader } from "@/components/sfa/page-header";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  PAYABLE_EXPENSE_FILTER,
  remainingOf,
  resolveExpensePeriod,
  round2,
  type ExpensePeriodParams,
} from "@/lib/expense-balance";
import { connectToDatabase } from "@/lib/mongodb";
import EmployeeModel from "@/models/Employee";
import ExpenseModel from "@/models/Expense";
import { PeriodFilter } from "@/components/sfa/expense-period-filter";

export const metadata: Metadata = {
  title: "Employee Expense Report",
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

function inr(value: number) {
  return `₹${value.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatDay(date: Date | undefined) {
  if (!date) return "-";
  return date.toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

type ExpenseRow = {
  _id: unknown;
  employeeName?: string;
  designation?: string;
  zone?: string;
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

export default async function EmployeeExpenseReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ employeeId: string }>;
  searchParams: Promise<ExpensePeriodParams>;
}) {
  const { employeeId } = await params;
  if (!mongoose.isValidObjectId(employeeId)) notFound();

  const range = resolveExpensePeriod(await searchParams);

  await connectToDatabase();

  const [employee, expenses] = await Promise.all([
    EmployeeModel.findById(employeeId)
      .select("name designation zone division")
      .lean<{ name?: string; designation?: string; zone?: string; division?: string }>(),
    ExpenseModel.find({
      ...PAYABLE_EXPENSE_FILTER,
      employeeId,
      expenseDate: { $gte: range.start, $lt: range.end },
    })
      .sort({ expenseDate: -1 })
      .lean<ExpenseRow[]>(),
  ]);

  // An employee who has since been deleted can still have expenses on record.
  const anyExpense =
    expenses[0] ??
    (employee
      ? null
      : await ExpenseModel.findOne({ employeeId }).lean<ExpenseRow>());
  if (!employee && !anyExpense) notFound();

  const name = employee?.name || anyExpense?.employeeName || "Employee";
  const subtitle = [employee?.designation || anyExpense?.designation, employee?.zone || anyExpense?.zone]
    .filter(Boolean)
    .join(" • ");

  const totals = expenses.reduce(
    (acc, exp) => ({
      travel: round2(acc.travel + (exp.travelAllowance ?? 0)),
      workPlan: round2(acc.workPlan + (exp.workPlanAllowance ?? 0)),
      requests: round2(acc.requests + (exp.requestedExpenses ?? 0)),
      total: round2(acc.total + (exp.totalAmount ?? 0)),
      paid: round2(acc.paid + Math.min(exp.paidAmount ?? 0, exp.totalAmount ?? 0)),
      pending: round2(acc.pending + remainingOf(exp)),
    }),
    { travel: 0, workPlan: 0, requests: 0, total: 0, paid: 0, pending: 0 }
  );

  const backQuery = new URLSearchParams(
    range.period === "custom"
      ? { period: range.period, from: range.from, to: range.to }
      : { period: range.period }
  ).toString();

  return (
    <div className="flex flex-1 flex-col gap-6">
      <Button
        variant="ghost"
        size="sm"
        className="-ml-2 w-fit"
        nativeButton={false}
        render={<Link href={`/sfa/expense/report?${backQuery}`} />}
      >
        <ArrowLeft />
        All employees
      </Button>

      <PageHeader title={name} description={subtitle || "Expense report"} />

      <PeriodFilter period={range.period} from={range.from} to={range.to} />

      <div className="grid gap-4 md:grid-cols-4">
        <div className="rounded-lg border bg-blue-50 p-4">
          <p className="text-sm text-blue-700">Total Expense</p>
          <p className="text-2xl font-bold text-blue-700">{inr(totals.total)}</p>
          <p className="mt-1 text-xs text-blue-700/80">{expenses.length} expense days</p>
        </div>
        <div className="rounded-lg border bg-green-50 p-4">
          <p className="text-sm text-green-700">Paid</p>
          <p className="text-2xl font-bold text-green-700">{inr(totals.paid)}</p>
        </div>
        <div className="rounded-lg border bg-amber-50 p-4">
          <p className="text-sm text-amber-700">Pending</p>
          <p className="text-2xl font-bold text-amber-700">{inr(totals.pending)}</p>
        </div>
        <div className="rounded-lg border bg-slate-50 p-4 text-sm text-slate-700">
          <p>Travel: {inr(totals.travel)}</p>
          <p>Work Plan: {inr(totals.workPlan)}</p>
          <p>Requests: {inr(totals.requests)}</p>
        </div>
      </div>

      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Date</TableHead>
              <TableHead>Work Plan</TableHead>
              <TableHead>Route</TableHead>
              <TableHead className="text-right">Travel</TableHead>
              <TableHead className="text-right">Work Plan</TableHead>
              <TableHead className="text-right">Requests</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead className="text-right">Paid</TableHead>
              <TableHead className="text-right">Pending</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {expenses.length === 0 ? (
              <TableRow>
                <TableCell colSpan={9} className="text-muted-foreground py-10 text-center">
                  No expenses in this period
                </TableCell>
              </TableRow>
            ) : (
              expenses.map((exp) => {
                const pending = remainingOf(exp);
                return (
                  <TableRow key={String(exp._id)}>
                    <TableCell>{formatDay(exp.expenseDate)}</TableCell>
                    <TableCell>{WORK_PLAN_LABELS[exp.workPlan ?? ""] ?? exp.workPlan ?? "-"}</TableCell>
                    <TableCell className="text-sm">
                      {exp.workPlan === "outstation" ? (
                        <>
                          {exp.fromTaluka} → {exp.toTaluka}
                          <span className="text-muted-foreground">
                            {" "}
                            ({exp.distanceKm ?? 0} km
                            {exp.travelMode ? ` • ${MODE_LABELS[exp.travelMode] ?? exp.travelMode}` : ""})
                          </span>
                        </>
                      ) : (
                        "-"
                      )}
                    </TableCell>
                    <TableCell className="text-right">{inr(exp.travelAllowance ?? 0)}</TableCell>
                    <TableCell className="text-right">{inr(exp.workPlanAllowance ?? 0)}</TableCell>
                    <TableCell className="text-right">{inr(exp.requestedExpenses ?? 0)}</TableCell>
                    <TableCell className="text-right font-semibold">{inr(exp.totalAmount ?? 0)}</TableCell>
                    <TableCell className="text-right text-green-700">
                      {inr(Math.min(exp.paidAmount ?? 0, exp.totalAmount ?? 0))}
                    </TableCell>
                    <TableCell className={pending > 0 ? "text-right text-amber-700" : "text-right"}>
                      {inr(pending)}
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
          {expenses.length > 0 && (
            <TableFooter>
              <TableRow>
                <TableCell colSpan={3} className="font-semibold">
                  Total
                </TableCell>
                <TableCell className="text-right font-semibold">{inr(totals.travel)}</TableCell>
                <TableCell className="text-right font-semibold">{inr(totals.workPlan)}</TableCell>
                <TableCell className="text-right font-semibold">{inr(totals.requests)}</TableCell>
                <TableCell className="text-right font-semibold">{inr(totals.total)}</TableCell>
                <TableCell className="text-right font-semibold">{inr(totals.paid)}</TableCell>
                <TableCell className="text-right font-semibold">{inr(totals.pending)}</TableCell>
              </TableRow>
            </TableFooter>
          )}
        </Table>
      </div>
    </div>
  );
}
