import Link from "next/link";
import { notFound } from "next/navigation";
import { isValidObjectId } from "mongoose";
import { ArrowLeft, BadgeIndianRupee, Hourglass, Wallet } from "lucide-react";

import { LedgerStat } from "@/components/payment-ledger";
import { RaiseLimitForm } from "@/components/raise-limit-form";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { listDoctorExpenses } from "@/lib/doctor-expense";
import { connectToDatabase } from "@/lib/mongodb";
import { formatRupees } from "@/lib/payment-ledger";
import { limitForEmployee } from "@/lib/survey-limits";
import PaymentModel from "@/models/Payment";
import { EXPENSE_KIND_LABEL } from "@/types/doctor-expense";

type UsedPayment = {
  _id: { toString(): string };
  doctorId: string;
  doctorName: string;
  productName: string;
  amount: number;
  status: "approved" | "pending";
  createdAt?: Date;
};

function formatDate(value?: Date) {
  return value
    ? new Date(value).toLocaleDateString("en-IN", {
        year: "numeric",
        month: "short",
        day: "numeric",
        timeZone: "Asia/Kolkata",
      })
    : "-";
}

export default async function EmployeeLimitPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { id } = await params;
  const showUsed = (await searchParams).tab === "used";
  if (!isValidObjectId(id)) notFound();

  await connectToDatabase();
  const found = await limitForEmployee(id);
  if (!found) notFound();
  const { limit, history } = found;

  const payments =
    showUsed && limit.username
      ? await PaymentModel.find({
          "requestedBy.username": limit.username,
          status: { $in: ["approved", "pending"] },
        })
          .select("doctorId doctorName productName amount status createdAt")
          .sort({ createdAt: -1 })
          .lean<UsedPayment[]>()
      : [];

  const expenses =
    showUsed && limit.username
      ? await listDoctorExpenses({ "requestedBy.username": limit.username, status: "approved" })
      : [];
  const used = [
    ...payments.map((payment) => ({
      id: payment._id.toString(),
      date: payment.createdAt,
      doctorName: payment.doctorName,
      doctorId: payment.doctorId,
      item: payment.productName,
      approved: payment.status === "approved",
      amount: payment.amount,
    })),
    ...expenses.map((expense) => ({
      id: expense._id,
      date: expense.createdAt ? new Date(expense.createdAt) : undefined,
      doctorName: expense.doctorName,
      doctorId: expense.doctorId,
      item: `Expense: ${EXPENSE_KIND_LABEL[expense.kind]}`,
      approved: true,
      amount: expense.amount,
    })),
  ].sort((a, b) => (b.date?.getTime() ?? 0) - (a.date?.getTime() ?? 0));

  const tab = (active: boolean) =>
    `rounded-md px-4 py-2 text-sm font-medium ${
      active ? "bg-primary text-primary-foreground" : "bg-secondary text-secondary-foreground hover:bg-secondary/80"
    }`;

  return (
    <div className="flex flex-1 flex-col gap-6">
      <div>
        <Link href="/limit" className="text-muted-foreground hover:text-foreground mb-3 inline-flex items-center gap-1 text-sm">
          <ArrowLeft className="size-4" /> Limit
        </Link>
        <h2 className="text-2xl font-semibold tracking-tight">{limit.name}</h2>
        <p className="text-muted-foreground text-sm">
          <span className="font-mono">{limit.username || limit.code}</span>
          {limit.designation ? ` · ${limit.designation}` : ""}
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <LedgerStat label="Limit" value={limit.totalLimit > 0 ? formatRupees(limit.totalLimit) : "Not set"} detail={limit.totalLimit > 0 ? undefined : "requests are not capped"} icon={Wallet} tone="bg-blue-50 text-blue-700" />
        <LedgerStat label="Used" value={formatRupees(limit.used)} detail={`${limit.usedCount} approved${limit.expense > 0 ? ` · ${formatRupees(limit.expense)} doctor expense` : ""}`} icon={BadgeIndianRupee} tone="bg-teal-50 text-teal-700" />
        <LedgerStat label="Pending" value={formatRupees(limit.pending)} detail={`${limit.pendingCount} waiting for approval`} icon={Hourglass} tone="bg-amber-50 text-amber-700" />
        <LedgerStat label="Remaining" value={limit.totalLimit > 0 ? formatRupees(limit.remaining) : "—"} icon={Wallet} tone="bg-violet-50 text-violet-700" />
      </div>

      <nav aria-label="Limit options" className="flex gap-2">
        <Link href={`/limit/${id}`} className={tab(!showUsed)} aria-current={!showUsed ? "page" : undefined}>Raise</Link>
        <Link href={`/limit/${id}?tab=used`} className={tab(showUsed)} aria-current={showUsed ? "page" : undefined}>Used</Link>
      </nav>

      {showUsed ? (
        <div className="overflow-x-auto rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Doctor</TableHead>
                <TableHead>Product / expense</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Amount</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {used.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} className="text-muted-foreground py-12 text-center">Nothing used yet.</TableCell>
                </TableRow>
              )}
              {used.map((row) => (
                <TableRow key={row.id}>
                  <TableCell>{formatDate(row.date)}</TableCell>
                  <TableCell className="font-medium">
                    {row.doctorName}
                    <span className="text-muted-foreground ml-2 font-mono text-xs">{row.doctorId}</span>
                  </TableCell>
                  <TableCell>{row.item}</TableCell>
                  <TableCell>
                    <Badge variant={row.approved ? "default" : "secondary"}>
                      {row.approved ? "Used" : "Pending"}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{formatRupees(row.amount)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : (
        <>
          <RaiseLimitForm employeeId={id} totalLimit={limit.totalLimit} />
          {history.length > 0 && (
            <section className="flex flex-col gap-3">
              <h3 className="text-lg font-semibold">Limit history</h3>
              <ul className="divide-y rounded-xl border">
                {history.map((change, index) => (
                  <li key={index} className="flex flex-wrap justify-between gap-2 px-4 py-3 text-sm">
                    <span className="font-medium">
                      {change.kind === "raise" ? "Raised by" : "Set to"} {formatRupees(change.amount)}
                    </span>
                    <span className="text-muted-foreground">
                      {formatDate(change.at)} · {change.by?.name ?? "-"}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
