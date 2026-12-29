import Link from "next/link";
import { BadgeIndianRupee, Hourglass, Wallet } from "lucide-react";

import { AutoRefresh } from "@/components/auto-refresh";
import { LedgerStat } from "@/components/payment-ledger";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { connectToDatabase } from "@/lib/mongodb";
import { formatRupees } from "@/lib/payment-ledger";
import { listEmployeeLimits, type EmployeeLimit } from "@/lib/survey-limits";

export default async function LimitPage() {
  await connectToDatabase();
  const limits = await listEmployeeLimits();
  const sum = (key: "totalLimit" | "used" | "pending" | "remaining") =>
    limits.reduce((total: number, row: EmployeeLimit) => total + row[key], 0);

  return (
    <div className="flex flex-1 flex-col gap-6">
      <AutoRefresh />
      <div>
        <h2 className="text-2xl font-semibold tracking-tight">Limit</h2>
        <p className="text-muted-foreground text-sm">
          Payment limit of every Racer employee. Open an employee to raise the limit or see what they used.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <LedgerStat label="Total limit" value={formatRupees(sum("totalLimit"))} icon={Wallet} tone="bg-blue-50 text-blue-700" />
        <LedgerStat label="Used" value={formatRupees(sum("used"))} detail="approved requests" icon={BadgeIndianRupee} tone="bg-teal-50 text-teal-700" />
        <LedgerStat label="Pending" value={formatRupees(sum("pending"))} detail="waiting for approval" icon={Hourglass} tone="bg-amber-50 text-amber-700" />
        <LedgerStat label="Remaining" value={formatRupees(sum("remaining"))} detail="employees with a limit" icon={Wallet} tone="bg-violet-50 text-violet-700" />
      </div>

      <div className="overflow-x-auto rounded-xl border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Employee</TableHead>
              <TableHead className="text-right">Limit</TableHead>
              <TableHead className="text-right">Used</TableHead>
              <TableHead className="text-right">Pending</TableHead>
              <TableHead className="text-right">Remaining</TableHead>
              <TableHead className="text-right">Options</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {limits.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="text-muted-foreground py-12 text-center">
                  No employees yet. Add them in Racer NBC → Employees.
                </TableCell>
              </TableRow>
            )}
            {limits.map((row) => (
              <TableRow key={row.id}>
                <TableCell>
                  <Link href={`/limit/${row.id}`} className="hover:text-primary font-medium">
                    {row.name}
                  </Link>
                  <p className="text-muted-foreground font-mono text-xs">{row.username || row.code || "No app login"}</p>
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {row.totalLimit > 0 ? formatRupees(row.totalLimit) : <span className="text-muted-foreground">Not set</span>}
                </TableCell>
                <TableCell className="text-right tabular-nums">{formatRupees(row.used)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatRupees(row.pending)}</TableCell>
                <TableCell className={`text-right font-medium tabular-nums ${row.remaining < 0 ? "text-destructive" : ""}`}>
                  {row.totalLimit > 0 ? formatRupees(row.remaining) : "—"}
                </TableCell>
                <TableCell className="space-x-3 text-right text-sm font-medium">
                  <Link href={`/limit/${row.id}`} className="text-primary hover:underline">Raise</Link>
                  <Link href={`/limit/${row.id}?tab=used`} className="text-primary hover:underline">Used</Link>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
