import Link from "next/link";
import { BadgeIndianRupee, Hourglass, Stethoscope } from "lucide-react";

import { AutoRefresh } from "@/components/auto-refresh";
import { doctorExpenseHref, formatDay } from "@/components/doctor-expense-table";
import { LedgerStat } from "@/components/payment-ledger";
import { SearchFilter } from "@/components/search-filter";
import { SelectFilter } from "@/components/select-filter";
import { PageHeader } from "@/components/sfa/page-header";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { listDoctorExpenses } from "@/lib/doctor-expense";
import { connectToDatabase } from "@/lib/mongodb";
import { formatRupees } from "@/lib/payment-ledger";
import { EXPENSE_KIND_LABEL, EXPENSE_KINDS, type ExpenseKind } from "@/types/doctor-expense";

const BASE = "/survey-reports/doctor-expense";

type Row = {
  doctorId: string;
  doctorName: string;
  byKind: Partial<Record<ExpenseKind, number>>;
  approved: number;
  pending: number;
  last: string | null;
};

/** What has been spent on each doctor. Rejected requests are left out. */
export default async function DoctorExpenseReportPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { user, q } = await searchParams;
  const selectedUser = typeof user === "string" ? user : undefined;
  const search = typeof q === "string" ? q.trim() : "";
  const needle = search.toLowerCase();

  await connectToDatabase();
  const all = (await listDoctorExpenses()).filter((expense) => expense.status !== "rejected");
  const employees = [...new Map(all.map((e) => [e.requestedBy.username, e.requestedBy.name]))].sort((a, b) =>
    a[1].localeCompare(b[1])
  );

  const rows = new Map<string, Row>();
  // Newest first, so the first one seen for a doctor is the latest.
  for (const expense of all) {
    if (selectedUser && expense.requestedBy.username !== selectedUser) continue;
    if (![expense.doctorName, expense.doctorId].some((value) => value.toLowerCase().includes(needle))) continue;
    const row = rows.get(expense.doctorId) ?? {
      doctorId: expense.doctorId,
      doctorName: expense.doctorName,
      byKind: {},
      approved: 0,
      pending: 0,
      last: expense.createdAt,
    };
    if (expense.status === "approved") {
      row.approved += expense.amount;
      row.byKind[expense.kind] = (row.byKind[expense.kind] ?? 0) + expense.amount;
    } else {
      row.pending += expense.amount;
    }
    rows.set(expense.doctorId, row);
  }
  const list = [...rows.values()].sort((a, b) => b.approved - a.approved);
  const total = (key: "approved" | "pending") => list.reduce((sum, row) => sum + row[key], 0);

  return (
    <div className="flex flex-1 flex-col gap-5">
      <AutoRefresh />
      <PageHeader title="Doctor Expense Report" description="Expenses per doctor. Open a doctor for every detail." />
      <div className="grid gap-4 sm:grid-cols-3">
        <LedgerStat label="Doctors" value={String(list.length)} icon={Stethoscope} tone="bg-blue-50 text-blue-700" />
        <LedgerStat label="Approved expense" value={formatRupees(total("approved"))} icon={BadgeIndianRupee} tone="bg-teal-50 text-teal-700" />
        <LedgerStat label="Pending expense" value={formatRupees(total("pending"))} icon={Hourglass} tone="bg-amber-50 text-amber-700" />
      </div>
      <div className="flex flex-wrap items-end gap-4">
        <SelectFilter
          label="Employee"
          value={selectedUser ?? "all"}
          options={[{ value: "all", label: "All employees" }, ...employees.map(([value, label]) => ({ value, label }))]}
          basePath={BASE}
          currentParams={{ user: selectedUser, q: search }}
          paramName="user"
        />
        <SearchFilter basePath={BASE} value={search} placeholder="Search doctor or UIN ID" currentParams={{ user: selectedUser }} />
      </div>
      <div className="overflow-x-auto rounded-xl border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Doctor</TableHead>
              {EXPENSE_KINDS.map((kind) => (
                <TableHead key={kind} className="text-right">{EXPENSE_KIND_LABEL[kind]}</TableHead>
              ))}
              <TableHead className="text-right">Approved total</TableHead>
              <TableHead className="text-right">Pending</TableHead>
              <TableHead>Last request</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.length === 0 && (
              <TableRow>
                <TableCell colSpan={9} className="text-muted-foreground py-12 text-center">No doctor expenses found.</TableCell>
              </TableRow>
            )}
            {list.map((row) => (
              <TableRow key={row.doctorId}>
                <TableCell className="font-medium">
                  <Link href={doctorExpenseHref(row.doctorId)} className="text-primary hover:underline">{row.doctorName}</Link>
                  <span className="text-muted-foreground ml-2 font-mono text-xs">{row.doctorId}</span>
                </TableCell>
                {EXPENSE_KINDS.map((kind) => (
                  <TableCell key={kind} className="text-right tabular-nums">
                    {row.byKind[kind] ? formatRupees(row.byKind[kind]) : "-"}
                  </TableCell>
                ))}
                <TableCell className="text-right font-semibold tabular-nums">{formatRupees(row.approved)}</TableCell>
                <TableCell className="text-right tabular-nums">{row.pending ? formatRupees(row.pending) : "-"}</TableCell>
                <TableCell>{formatDay(row.last)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
