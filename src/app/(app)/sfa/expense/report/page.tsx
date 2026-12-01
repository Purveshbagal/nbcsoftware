import { Metadata } from "next";
import Link from "next/link";
import { ChevronRight } from "lucide-react";

import { PageHeader } from "@/components/sfa/page-header";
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
  resolveExpensePeriod,
  round2,
  type ExpensePeriodParams,
} from "@/lib/expense-balance";
import { connectToDatabase } from "@/lib/mongodb";
import EmployeeModel from "@/models/Employee";
import ExpenseModel from "@/models/Expense";
import { PeriodFilter } from "@/components/sfa/expense-period-filter";

export const metadata: Metadata = {
  title: "Expense Report",
};

type Row = {
  employeeId: string;
  employeeName: string;
  designation: string;
  zone: string;
  days: number;
  total: number;
  paid: number;
  pending: number;
};

function inr(value: number) {
  return `₹${value.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export default async function ExpenseReportPage({
  searchParams,
}: {
  searchParams: Promise<ExpensePeriodParams>;
}) {
  const range = resolveExpensePeriod(await searchParams);

  await connectToDatabase();

  const [grouped, employees] = await Promise.all([
    ExpenseModel.aggregate<{
      _id: unknown;
      employeeName: string;
      designation?: string;
      zone?: string;
      days: number;
      total: number;
      paid: number;
    }>([
      {
        $match: {
          ...PAYABLE_EXPENSE_FILTER,
          expenseDate: { $gte: range.start, $lt: range.end },
        },
      },
      { $sort: { expenseDate: -1 } },
      {
        $group: {
          _id: "$employeeId",
          employeeName: { $first: "$employeeName" },
          designation: { $first: "$designation" },
          zone: { $first: "$zone" },
          days: { $sum: 1 },
          total: { $sum: { $ifNull: ["$totalAmount", 0] } },
          paid: {
            $sum: {
              $min: [{ $ifNull: ["$paidAmount", 0] }, { $ifNull: ["$totalAmount", 0] }],
            },
          },
        },
      },
    ]),
    EmployeeModel.find({ isActive: { $ne: false } })
      .select("name designation zone")
      .lean<{ _id: unknown; name?: string; designation?: string; zone?: string }[]>(),
  ]);

  // Every active employee is listed, at ₹0 when they had no expense in the period.
  const rows = new Map<string, Row>();
  for (const emp of employees) {
    const id = String(emp._id);
    rows.set(id, {
      employeeId: id,
      employeeName: emp.name || "-",
      designation: emp.designation || "",
      zone: emp.zone || "",
      days: 0,
      total: 0,
      paid: 0,
      pending: 0,
    });
  }
  for (const g of grouped) {
    const id = String(g._id);
    const existing = rows.get(id);
    rows.set(id, {
      employeeId: id,
      employeeName: existing?.employeeName || g.employeeName || "-",
      designation: existing?.designation || g.designation || "",
      zone: existing?.zone || g.zone || "",
      days: g.days,
      total: round2(g.total),
      paid: round2(g.paid),
      pending: round2(Math.max(0, g.total - g.paid)),
    });
  }

  const list = [...rows.values()].sort(
    (a, b) => b.total - a.total || a.employeeName.localeCompare(b.employeeName)
  );
  const totals = list.reduce(
    (acc, row) => ({
      days: acc.days + row.days,
      total: round2(acc.total + row.total),
      paid: round2(acc.paid + row.paid),
      pending: round2(acc.pending + row.pending),
    }),
    { days: 0, total: 0, paid: 0, pending: 0 }
  );
  const withExpense = list.filter((row) => row.days > 0).length;

  const query = new URLSearchParams(
    range.period === "custom"
      ? { period: range.period, from: range.from, to: range.to }
      : { period: range.period }
  ).toString();

  return (
    <div className="flex flex-1 flex-col gap-6">
      <PageHeader
        title="Expense Report"
        description="Expenses of all employees for the selected period. Click an employee to see their details."
      />

      <PeriodFilter period={range.period} from={range.from} to={range.to} />

      <div className="grid gap-4 md:grid-cols-4">
        <div className="rounded-lg border bg-blue-50 p-4">
          <p className="text-sm text-blue-700">Total Expense</p>
          <p className="text-2xl font-bold text-blue-700">{inr(totals.total)}</p>
          <p className="mt-1 text-xs text-blue-700/80">{totals.days} expense days</p>
        </div>
        <div className="rounded-lg border bg-green-50 p-4">
          <p className="text-sm text-green-700">Paid</p>
          <p className="text-2xl font-bold text-green-700">{inr(totals.paid)}</p>
        </div>
        <div className="rounded-lg border bg-amber-50 p-4">
          <p className="text-sm text-amber-700">Pending</p>
          <p className="text-2xl font-bold text-amber-700">{inr(totals.pending)}</p>
        </div>
        <div className="rounded-lg border bg-slate-50 p-4">
          <p className="text-sm text-slate-700">Employees</p>
          <p className="text-2xl font-bold text-slate-700">{list.length}</p>
          <p className="mt-1 text-xs text-slate-700/80">{withExpense} with expenses</p>
        </div>
      </div>

      <div className="rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Employee</TableHead>
              <TableHead>Designation</TableHead>
              <TableHead>Zone</TableHead>
              <TableHead className="text-right">Days</TableHead>
              <TableHead className="text-right">Total Expense</TableHead>
              <TableHead className="text-right">Paid</TableHead>
              <TableHead className="text-right">Pending</TableHead>
              <TableHead className="w-8" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.length === 0 ? (
              <TableRow>
                <TableCell colSpan={8} className="text-muted-foreground py-10 text-center">
                  No employees found
                </TableCell>
              </TableRow>
            ) : (
              list.map((row) => {
                const href = `/sfa/expense/report/${row.employeeId}?${query}`;
                return (
                  <TableRow key={row.employeeId} className="hover:bg-muted/50">
                    <TableCell className="font-medium">
                      <Link href={href} className="text-teal-700 hover:underline">
                        {row.employeeName}
                      </Link>
                    </TableCell>
                    <TableCell>{row.designation || "-"}</TableCell>
                    <TableCell>{row.zone || "-"}</TableCell>
                    <TableCell className="text-right">{row.days}</TableCell>
                    <TableCell className="text-right font-semibold">{inr(row.total)}</TableCell>
                    <TableCell className="text-right text-green-700">{inr(row.paid)}</TableCell>
                    <TableCell className="text-right text-amber-700">{inr(row.pending)}</TableCell>
                    <TableCell>
                      <Link href={href} aria-label={`Open ${row.employeeName}`}>
                        <ChevronRight className="text-muted-foreground h-4 w-4" />
                      </Link>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
          {list.length > 0 && (
            <TableFooter>
              <TableRow>
                <TableCell colSpan={3} className="font-semibold">
                  Total
                </TableCell>
                <TableCell className="text-right font-semibold">{totals.days}</TableCell>
                <TableCell className="text-right font-semibold">{inr(totals.total)}</TableCell>
                <TableCell className="text-right font-semibold">{inr(totals.paid)}</TableCell>
                <TableCell className="text-right font-semibold">{inr(totals.pending)}</TableCell>
                <TableCell />
              </TableRow>
            </TableFooter>
          )}
        </Table>
      </div>
    </div>
  );
}
