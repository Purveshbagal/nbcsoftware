"use client";

import { useMemo, useState } from "react";
import { format } from "date-fns";
import { ArrowLeft, Check, History, IndianRupee, Search } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PeriodFilter } from "@/components/sfa/expense-period-filter";
import { remainingOf, round2, type ExpensePeriod } from "@/lib/expense-balance";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";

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
  paymentStatus: string;
  paidAmount: number;
  paidAt: string | null;
  paidBy: { username: string; name: string } | null;
  payments: { amount: number; paidAt: string; paidBy: string }[];
};

type PendingEmployee = {
  employeeId: string;
  employeeName: string;
  zone: string;
  division: string;
  designation: string;
  expenses: Expense[];
  /** Expenses with money still owed on them. */
  pendingCount: number;
  pendingAmount: number;
  paidAmount: number;
};

type PaymentRecord = {
  key: string;
  employeeName: string;
  designation: string;
  paidAt: string;
  paidBy: string;
  count: number;
  amount: number;
};

function formatDateTime(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "-" : format(date, "dd MMM yyyy, hh:mm a");
}

function inr(value: number) {
  return `₹${value.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

type PeriodRange = {
  period: ExpensePeriod;
  from: string;
  to: string;
  /** ISO bounds: start inclusive, end exclusive. */
  start: string;
  end: string;
};

export default function ExpensePaymentClient({
  expenses,
  range,
}: {
  expenses: Expense[];
  range: PeriodRange;
}) {
  const [searchTerm, setSearchTerm] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dueSearch, setDueSearch] = useState("");
  const [selectedEmployee, setSelectedEmployee] = useState<PendingEmployee | null>(null);
  const [paymentAmount, setPaymentAmount] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);

  // Payment history: the expenses settled in one "Give Payment" share employee + paidAt.
  const history = useMemo(() => {
    const groups = new Map<string, PaymentRecord>();
    for (const exp of expenses) {
      // Expenses paid before part-payments were recorded carry a single paidAt/paidAmount.
      const payments =
        exp.payments.length > 0
          ? exp.payments
          : exp.paidAt && exp.paidAmount > 0
            ? [
                {
                  amount: exp.paidAmount,
                  paidAt: exp.paidAt,
                  paidBy: exp.paidBy?.name || exp.paidBy?.username || "-",
                },
              ]
            : [];
      for (const payment of payments) {
        if (!payment.paidAt) continue;
        const key = `${exp.employeeId}|${payment.paidAt}`;
        const record = groups.get(key) ?? {
          key,
          employeeName: exp.employeeName,
          designation: exp.designation,
          paidAt: payment.paidAt,
          paidBy: payment.paidBy,
          count: 0,
          amount: 0,
        };
        record.count += 1;
        record.amount = round2(record.amount + payment.amount);
        groups.set(key, record);
      }
    }
    return [...groups.values()].sort((a, b) => b.paidAt.localeCompare(a.paidAt));
  }, [expenses]);

  // Every employee with expenses; fully paid ones stay listed at ₹0 pending.
  const allEmployees = useMemo(() => {
    const groups = new Map<string, PendingEmployee>();
    for (const exp of expenses) {
      const entry = groups.get(exp.employeeId) ?? {
        employeeId: exp.employeeId,
        employeeName: exp.employeeName,
        zone: exp.zone,
        division: exp.division,
        designation: exp.designation,
        expenses: [],
        pendingCount: 0,
        pendingAmount: 0,
        paidAmount: 0,
      };
      const remaining = remainingOf(exp);
      entry.expenses.push(exp);
      if (remaining > 0) entry.pendingCount += 1;
      entry.pendingAmount = round2(entry.pendingAmount + remaining);
      entry.paidAmount = round2(entry.paidAmount + Math.min(exp.paidAmount, exp.totalAmount));
      groups.set(exp.employeeId, entry);
    }
    return [...groups.values()].sort(
      (a, b) => b.pendingAmount - a.pendingAmount || a.employeeName.localeCompare(b.employeeName)
    );
  }, [expenses]);
  const dueEmployees = allEmployees.filter((emp) => emp.pendingAmount > 0);

  // The period filter applies to payment history (by payment date) and the period totals.
  // Pending stays all-time: it is what is owed today, whatever the period.
  const inPeriod = (iso: string) => iso >= range.start && iso < range.end;
  const periodHistory = history.filter((row) => inPeriod(new Date(row.paidAt).toISOString()));
  const periodPaid = round2(periodHistory.reduce((sum, row) => sum + row.amount, 0));
  const periodExpenses = expenses.filter((exp) => exp.expenseDate && inPeriod(exp.expenseDate));
  const periodExpenseTotal = round2(periodExpenses.reduce((sum, exp) => sum + exp.totalAmount, 0));

  const filteredHistory = periodHistory.filter((row) =>
    row.employeeName.toLowerCase().includes(searchTerm.toLowerCase())
  );
  const filteredDue = allEmployees.filter((emp) =>
    emp.employeeName.toLowerCase().includes(dueSearch.toLowerCase())
  );

  const totalPending = round2(allEmployees.reduce((sum, emp) => sum + emp.pendingAmount, 0));

  const openDialog = () => {
    setSelectedEmployee(null);
    setDueSearch("");
    setDialogOpen(true);
  };

  const selectEmployee = (employee: PendingEmployee) => {
    setSelectedEmployee(employee);
    setPaymentAmount(employee.pendingAmount.toString());
  };

  const handleConfirmPayment = async () => {
    if (!selectedEmployee || selectedEmployee.pendingAmount <= 0) return;

    const amount = Number(paymentAmount);
    if (!amount || amount <= 0) {
      alert("Please enter a valid amount");
      return;
    }

    if (amount > selectedEmployee.pendingAmount) {
      alert("Payment amount cannot exceed total pending amount");
      return;
    }

    setIsProcessing(true);
    try {
      const res = await fetch("/api/sfa/expenses/payment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          employeeId: selectedEmployee.employeeId,
          amount,
        }),
      });

      if (res.ok) {
        const left = round2(selectedEmployee.pendingAmount - amount);
        alert(
          `Payment of ${inr(amount)} processed successfully` +
            (left > 0 ? `. Still pending: ${inr(left)}` : "")
        );
        // Reload to pull the new payment into the history.
        window.location.reload();
      } else {
        const data = await res.json();
        alert(`Error: ${data.error}`);
      }
    } catch {
      alert("Error: Failed to process payment");
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <div className="container mx-auto p-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Expense Payment</h1>
          <p className="text-muted-foreground text-sm">History of payments given to employees.</p>
        </div>
        <Button onClick={openDialog}>
          <IndianRupee className="mr-2 h-4 w-4" />
          Give Payment
          {dueEmployees.length > 0 && (
            <span className="ml-2 rounded-full bg-white/25 px-2 text-xs">{dueEmployees.length}</span>
          )}
        </Button>
      </div>

      <div className="mb-6">
        <PeriodFilter period={range.period} from={range.from} to={range.to} />
      </div>

      {/* Stats */}
      <div className="mb-6 grid gap-4 md:grid-cols-3">
        <div className="rounded-lg border bg-amber-50 p-4">
          <p className="text-amber-700 text-sm">Pending Payments (till today)</p>
          <p className="text-2xl font-bold text-amber-700">{inr(totalPending)}</p>
          <p className="text-amber-700/80 mt-1 text-xs">{dueEmployees.length} employees waiting</p>
        </div>
        <div className="rounded-lg border bg-green-50 p-4">
          <p className="text-green-700 text-sm">Paid in Period</p>
          <p className="text-2xl font-bold text-green-700">{inr(periodPaid)}</p>
          <p className="text-green-700/80 mt-1 text-xs">{periodHistory.length} payments given</p>
        </div>
        <div className="rounded-lg border bg-blue-50 p-4">
          <p className="text-blue-700 text-sm">Expenses in Period</p>
          <p className="text-2xl font-bold text-blue-700">{inr(periodExpenseTotal)}</p>
          <p className="text-blue-700/80 mt-1 text-xs">{periodExpenses.length} expense days</p>
        </div>
      </div>

      {/* History */}
      <div className="mb-4 flex items-center gap-2">
        <History className="text-muted-foreground h-5 w-5" />
        <h2 className="text-lg font-semibold">Payment History</h2>
      </div>
      <div className="mb-4 max-w-sm">
        <Input
          placeholder="Search employee..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
        />
      </div>

      <div className="space-y-3">
        {filteredHistory.length === 0 ? (
          <p className="text-muted-foreground rounded-lg border border-dashed py-10 text-center">
            {history.length === 0
              ? "No payments given yet"
              : periodHistory.length === 0
                ? "No payments in this period"
                : "No payments found"}
          </p>
        ) : (
          filteredHistory.map((row) => (
            <div
              key={row.key}
              className="flex flex-wrap items-center justify-between gap-4 rounded-lg border p-4"
            >
              <div className="min-w-0">
                <h3 className="font-semibold">{row.employeeName}</h3>
                <p className="text-muted-foreground text-sm">
                  {row.designation && `${row.designation} • `}
                  {row.count} {row.count === 1 ? "expense" : "expenses"} • Paid by {row.paidBy}
                </p>
                <p className="text-muted-foreground text-xs">{formatDateTime(row.paidAt)}</p>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-lg font-bold text-green-600">{inr(row.amount)}</span>
                <span className="flex items-center gap-1 rounded-full bg-green-100 px-3 py-1 text-xs font-medium text-green-700">
                  <Check className="h-3.5 w-3.5" />
                  Paid
                </span>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Give Payment dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{selectedEmployee ? "Confirm Payment" : "Give Payment"}</DialogTitle>
          </DialogHeader>

          {!selectedEmployee ? (
            <div className="space-y-3">
              <p className="text-muted-foreground text-sm">
                All employees with expenses. Select one with a pending amount to pay.
              </p>
              <div className="relative">
                <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" />
                <Input
                  className="pl-9"
                  placeholder="Search employee..."
                  value={dueSearch}
                  onChange={(e) => setDueSearch(e.target.value)}
                />
              </div>
              <div className="max-h-80 space-y-2 overflow-y-auto">
                {filteredDue.length === 0 ? (
                  <p className="text-muted-foreground py-8 text-center text-sm">
                    {allEmployees.length === 0 ? "No expenses yet" : "No employees found"}
                  </p>
                ) : (
                  filteredDue.map((emp) => (
                    <button
                      key={emp.employeeId}
                      type="button"
                      onClick={() => selectEmployee(emp)}
                      disabled={emp.pendingAmount <= 0}
                      className="hover:bg-muted flex w-full items-center justify-between gap-3 rounded-lg border p-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:bg-transparent"
                    >
                      <div className="min-w-0">
                        <p className="truncate font-medium">{emp.employeeName}</p>
                        <p className="text-muted-foreground truncate text-xs">
                          {emp.designation && `${emp.designation} • `}
                          {emp.pendingAmount > 0
                            ? `${emp.pendingCount} pending ${emp.pendingCount === 1 ? "expense" : "expenses"}`
                            : "All paid"}
                        </p>
                      </div>
                      <span
                        className={
                          emp.pendingAmount > 0
                            ? "font-semibold text-amber-600"
                            : "font-semibold text-green-600"
                        }
                      >
                        {inr(emp.pendingAmount)}
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div>
                <p className="text-muted-foreground text-sm">Employee</p>
                <p className="font-semibold">{selectedEmployee.employeeName}</p>
              </div>
              <div>
                <p className="text-muted-foreground text-sm">Pending Expenses</p>
                <p className="font-semibold">{selectedEmployee.pendingCount}</p>
              </div>
              <div>
                <p className="text-muted-foreground text-sm">Total Pending Amount</p>
                <p className="text-lg font-bold text-amber-600">
                  {inr(selectedEmployee.pendingAmount)}
                </p>
              </div>
              <div>
                <p className="text-muted-foreground mb-2 text-sm">
                  Payment Amount (₹) — the rest stays pending
                </p>
                <Input
                  type="number"
                  value={paymentAmount}
                  onChange={(e) => setPaymentAmount(e.target.value)}
                  placeholder="Enter amount"
                />
              </div>
            </div>
          )}

          <DialogFooter>
            {selectedEmployee ? (
              <>
                <Button
                  variant="outline"
                  onClick={() => setSelectedEmployee(null)}
                  disabled={isProcessing}
                >
                  <ArrowLeft className="mr-2 h-4 w-4" />
                  Back
                </Button>
                <Button onClick={handleConfirmPayment} disabled={isProcessing}>
                  {isProcessing ? "Processing..." : "Confirm Payment"}
                </Button>
              </>
            ) : (
              <Button variant="outline" onClick={() => setDialogOpen(false)}>
                Close
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
