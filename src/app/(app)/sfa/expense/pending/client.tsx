"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";

import { Input } from "@/components/ui/input";
import { remainingOf, round2 } from "@/lib/expense-balance";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

type Expense = {
  _id: string;
  employeeId: string;
  employeeName: string;
  zone: string;
  division: string;
  designation: string;
  expenseDate: string;
  workPlan: string;
  fromTaluka: string;
  toTaluka: string;
  distanceKm: number;
  travelMode: string;
  travelAllowance: number;
  workPlanAllowance: number;
  requestedExpenses: number;
  totalAmount: number;
  paidAmount: number;
  paymentStatus: string;
};

type EmployeeGroup = {
  employeeName: string;
  zone: string;
  division: string;
  designation: string;
  /** Only the expenses with money still owed. */
  expenses: Expense[];
  totalAmount: number;
};

/** India-time calendar day (YYYY-MM-DD) of a date. */
function istDay(value: string | Date) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function shiftDay(key: string, days: number) {
  const d = new Date(`${key}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Same ranges as the employee page, so the link carries the choice over. */
const DATE_RANGES = [
  { key: "all", label: "All Dates" },
  { key: "this-month", label: "This Month" },
  { key: "previous-month", label: "Previous Month" },
  { key: "last-30", label: "Last 30 Days" },
  { key: "custom", label: "Custom" },
] as const;

function rangeDays(range: string, customFrom: string, customTo: string) {
  const today = istDay(new Date());
  const monthStart = `${today.slice(0, 7)}-01`;
  switch (range) {
    case "this-month":
      return { from: monthStart, to: today };
    case "previous-month": {
      const last = shiftDay(monthStart, -1);
      return { from: `${last.slice(0, 7)}-01`, to: last };
    }
    case "last-30":
      return { from: shiftDay(today, -29), to: today };
    case "custom":
      return { from: customFrom, to: customTo };
    default:
      return { from: "", to: "" };
  }
}

function inr(value: number) {
  return `₹${value.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export default function PendingExpenseClient({
  expenses,
}: {
  expenses: Expense[];
}) {
  const [searchTerm, setSearchTerm] = useState("");
  const [filterWorkPlan, setFilterWorkPlan] = useState<string>("all");
  const [dateRange, setDateRange] = useState<string>("all");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const days = rangeDays(dateRange, customFrom, customTo);

  // The employee page opens with the same date range.
  const rangeQuery = (() => {
    if (dateRange === "all") return "";
    const params = new URLSearchParams({ range: dateRange });
    if (dateRange === "custom") {
      if (customFrom) params.set("from", customFrom);
      if (customTo) params.set("to", customTo);
    }
    return `?${params}`;
  })();

  // Search and the date range pick the employees; the work plan filter applies to their expenses.
  const searchedExpenses = expenses.filter((exp) => {
    if (!exp.employeeName.toLowerCase().includes(searchTerm.toLowerCase())) return false;
    const day = istDay(exp.expenseDate);
    return (!days.from || day >= days.from) && (!days.to || day <= days.to);
  });
  const filteredExpenses = searchedExpenses.filter(
    (exp) =>
      remainingOf(exp) > 0 &&
      (filterWorkPlan === "all" || exp.workPlan === filterWorkPlan),
  );

  // Group by employee. Every employee with expenses stays listed, even when fully paid.
  const groupedByEmployee: Record<string, EmployeeGroup> = {};
  for (const exp of searchedExpenses) {
    groupedByEmployee[exp.employeeId] ??= {
      employeeName: exp.employeeName,
      zone: exp.zone,
      division: exp.division,
      designation: exp.designation,
      expenses: [],
      totalAmount: 0,
    };
  }
  for (const exp of filteredExpenses) {
    const group = groupedByEmployee[exp.employeeId];
    group.expenses.push(exp);
    group.totalAmount = round2(group.totalAmount + remainingOf(exp));
  }
  const employeeEntries = Object.entries(groupedByEmployee).sort(
    ([, a], [, b]) =>
      b.totalAmount - a.totalAmount ||
      a.employeeName.localeCompare(b.employeeName),
  );



  const totalPending = round2(
    Object.values(groupedByEmployee).reduce(
      (sum, emp) => sum + emp.totalAmount,
      0,
    ),
  );

  return (
    <div className="container mx-auto p-6">
      <h1 className="mb-6 text-2xl font-bold">Pending Expenses</h1>

      {/* Summary */}
      <div className="mb-6 grid gap-4 md:grid-cols-3">
        <div className="rounded-lg border bg-amber-50 p-4">
          <p className="text-amber-700 text-sm">Total Employees</p>
          <p className="text-2xl font-bold text-amber-700">
            {Object.keys(groupedByEmployee).length}
          </p>
        </div>
        <div className="rounded-lg border bg-blue-50 p-4">
          <p className="text-blue-700 text-sm">Total Expenses</p>
          <p className="text-2xl font-bold text-blue-700">
            {filteredExpenses.length}
          </p>
        </div>
        <div className="rounded-lg border bg-green-50 p-4">
          <p className="text-green-700 text-sm">Total Pending Amount</p>
          <p className="text-2xl font-bold text-green-700">
            {inr(totalPending)}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="mb-6 flex flex-wrap items-center gap-4">
        <div className="w-full sm:w-64">
          <Input
            placeholder="Search employee..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>
        <div>
          <Select
            value={filterWorkPlan}
            onValueChange={(val) => setFilterWorkPlan(val ?? "all")}
          >
            <SelectTrigger className="min-w-40">
              <SelectValue placeholder="Work Plan">
                {(value: string) =>
                  ({ all: "All Work Plans", headquarter: "Headquarter", "in-city": "Outstation", outstation: "Ex Station" })[
                    value
                  ] ?? value
                }
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Work Plans</SelectItem>
              <SelectItem value="headquarter">Headquarter</SelectItem>
              <SelectItem value="in-city">Outstation</SelectItem>
              <SelectItem value="outstation">Ex Station</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div>
          <Select value={dateRange} onValueChange={(val) => setDateRange(val ?? "all")}>
            <SelectTrigger className="min-w-40">
              <SelectValue placeholder="Date">
                {(value: string) => DATE_RANGES.find((r) => r.key === value)?.label ?? "All Dates"}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {DATE_RANGES.map((r) => (
                <SelectItem key={r.key} value={r.key}>
                  {r.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {dateRange === "custom" && (
          <div className="flex items-center gap-2 text-sm">
            <Input
              type="date"
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
              className="w-40"
              aria-label="From date"
            />
            <span className="text-muted-foreground">to</span>
            <Input
              type="date"
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
              className="w-40"
              aria-label="To date"
            />
          </div>
        )}
      </div>

      {/* Grouped Expenses */}
      <div className="space-y-4">
        {employeeEntries.length === 0 ? (
          <p className="text-muted-foreground text-center py-8">
            No employees found
          </p>
        ) : (
          employeeEntries.map(([employeeId, data]) => (
            // Name and pending total only; the date-wise history opens on its own page.
            <Link
              key={employeeId}
              href={`/sfa/expense/pending/${employeeId}${rangeQuery}`}
              className="flex items-center justify-between gap-4 rounded-lg border p-4 transition-colors hover:bg-muted/50"
            >
              <h3 className="text-lg font-semibold">{data.employeeName}</h3>
              <div className="flex items-center gap-3">
                <p
                  className={
                    data.totalAmount > 0
                      ? "text-xl font-bold text-amber-600"
                      : "text-xl font-bold text-green-600"
                  }
                >
                  {inr(data.totalAmount)}
                </p>
                <ChevronRight className="text-muted-foreground h-5 w-5" />
              </div>
            </Link>
          ))
        )}
      </div>
    </div>
  );
}
