import Link from "next/link";

import { DoctorExpenseActions } from "@/components/doctor-expense-actions";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatRupees } from "@/lib/payment-ledger";
import { EXPENSE_KIND_LABEL, expenseDetail, type DoctorExpenseRecord } from "@/types/doctor-expense";

const STATUS = {
  pending: { label: "Pending", variant: "secondary" },
  approved: { label: "Approved", variant: "default" },
  rejected: { label: "Rejected", variant: "destructive" },
} as const;

export function doctorExpenseHref(doctorId: string) {
  return `/survey-reports/doctor-expense/${encodeURIComponent(doctorId)}`;
}

export function formatDay(value?: string | Date | null) {
  return value
    ? new Date(value).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "Asia/Kolkata",
      })
    : "-";
}

export function DoctorExpenseTable({
  expenses,
  showDoctor = true,
  showActions = false,
  emptyMessage,
}: {
  expenses: DoctorExpenseRecord[];
  showDoctor?: boolean;
  showActions?: boolean;
  emptyMessage: string;
}) {
  return (
    <div className="overflow-x-auto rounded-xl border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Date</TableHead>
            {showDoctor && <TableHead>Doctor</TableHead>}
            <TableHead>Employee</TableHead>
            <TableHead>Expense for</TableHead>
            <TableHead>Note</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="text-right">Amount</TableHead>
            {showActions && <TableHead className="text-right">Action</TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {expenses.length === 0 && (
            <TableRow>
              <TableCell
                colSpan={6 + (showDoctor ? 1 : 0) + (showActions ? 1 : 0)}
                className="text-muted-foreground py-12 text-center"
              >
                {emptyMessage}
              </TableCell>
            </TableRow>
          )}
          {expenses.map((expense) => (
            <TableRow key={expense._id}>
              <TableCell>{formatDay(expense.createdAt)}</TableCell>
              {showDoctor && (
                <TableCell className="font-medium">
                  <Link href={doctorExpenseHref(expense.doctorId)} className="hover:text-primary hover:underline">
                    {expense.doctorName}
                  </Link>
                  <span className="text-muted-foreground ml-2 font-mono text-xs">{expense.doctorId}</span>
                </TableCell>
              )}
              <TableCell>{expense.requestedBy.name}</TableCell>
              <TableCell>
                {EXPENSE_KIND_LABEL[expense.kind]}
                <span className="text-muted-foreground block text-xs whitespace-normal">{expenseDetail(expense)}</span>
              </TableCell>
              <TableCell className="max-w-60 whitespace-normal">{expense.note || "-"}</TableCell>
              <TableCell>
                <Badge variant={STATUS[expense.status].variant}>{STATUS[expense.status].label}</Badge>
              </TableCell>
              <TableCell className="text-right font-medium tabular-nums">{formatRupees(expense.amount)}</TableCell>
              {showActions && (
                <TableCell>
                  <DoctorExpenseActions id={expense._id} status={expense.status} />
                </TableCell>
              )}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
