import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, BadgeIndianRupee, Hourglass, Wallet } from "lucide-react";

import { DoctorExpenseTable, formatDay } from "@/components/doctor-expense-table";
import { LedgerStat } from "@/components/payment-ledger";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { listDoctorExpenses } from "@/lib/doctor-expense";
import { connectToDatabase } from "@/lib/mongodb";
import { paymentDoctorProfile } from "@/lib/payment-doctor";
import { formatRupees } from "@/lib/payment-ledger";
import PaymentModel from "@/models/Payment";

type DoctorPayment = {
  _id: { toString(): string };
  doctorName: string;
  productName: string;
  amount: number;
  netAmount?: number;
  status: string;
  requestedBy?: { name?: string };
  surveyUpload?: { uploadedAt?: Date };
  paidAt?: Date;
  handedOverAt?: Date;
  createdAt?: Date;
};

function stage(payment: DoctorPayment) {
  if (payment.status === "pending") return "Awaiting approval";
  if (payment.status === "rejected") return "Rejected";
  if (payment.handedOverAt) return "Given to doctor";
  if (payment.paidAt) return "Ready to give";
  if (payment.surveyUpload?.uploadedAt) return "Survey received";
  return "Awaiting survey";
}

/** Everything about one doctor: details, expenses and payments. */
export default async function DoctorExpenseDetailPage({ params }: { params: Promise<{ doctorId: string }> }) {
  const raw = (await params).doctorId;
  let doctorId = raw;
  try {
    doctorId = decodeURIComponent(raw);
  } catch {
    // Already decoded, or a literal "%" in the id.
  }

  await connectToDatabase();
  const [profile, expenses, payments] = await Promise.all([
    paymentDoctorProfile(doctorId),
    listDoctorExpenses({ doctorId }),
    PaymentModel.find({ doctorId })
      .select("doctorName productName amount netAmount status requestedBy surveyUpload.uploadedAt paidAt handedOverAt createdAt")
      .sort({ createdAt: -1 })
      .lean<DoctorPayment[]>(),
  ]);
  const name = profile?.name || expenses[0]?.doctorName || payments[0]?.doctorName;
  if (!name) notFound();

  const sum = (status: string) =>
    expenses.filter((expense) => expense.status === status).reduce((total, expense) => total + expense.amount, 0);
  const given = payments
    .filter((payment) => payment.handedOverAt)
    .reduce((total, payment) => total + (payment.netAmount ?? payment.amount), 0);
  const details: [string, string | undefined][] = [
    ["UIN / ID", doctorId],
    ["Mobile", profile?.mobile],
    ["Qualification", profile?.qualification],
    ["Registration No.", profile?.registrationNumber],
    ["Hospital", profile?.hospitalName],
    ["Address", profile?.address],
  ];

  return (
    <div className="flex flex-1 flex-col gap-6">
      <div>
        <Link href="/survey-reports/doctor-expense" className="text-muted-foreground hover:text-foreground mb-3 inline-flex items-center gap-1 text-sm">
          <ArrowLeft className="size-4" /> Doctor Expense Report
        </Link>
        <h2 className="text-2xl font-semibold tracking-tight">{name}</h2>
      </div>

      <dl className="bg-card grid gap-4 rounded-xl border p-5 text-sm sm:grid-cols-2 lg:grid-cols-3">
        {details.map(([label, value]) => (
          <div key={label}>
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="mt-1 font-medium">{value || "-"}</dd>
          </div>
        ))}
      </dl>

      <div className="grid gap-4 sm:grid-cols-3">
        <LedgerStat label="Approved expense" value={formatRupees(sum("approved"))} icon={Wallet} tone="bg-teal-50 text-teal-700" />
        <LedgerStat label="Pending expense" value={formatRupees(sum("pending"))} icon={Hourglass} tone="bg-amber-50 text-amber-700" />
        <LedgerStat label="Payments given" value={formatRupees(given)} icon={BadgeIndianRupee} tone="bg-violet-50 text-violet-700" />
      </div>

      <section className="flex flex-col gap-3">
        <h3 className="text-lg font-semibold">Expenses</h3>
        <DoctorExpenseTable expenses={expenses} showDoctor={false} emptyMessage="No expenses for this doctor." />
      </section>

      <section className="flex flex-col gap-3">
        <h3 className="text-lg font-semibold">Payments</h3>
        <div className="overflow-x-auto rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Product</TableHead>
                <TableHead>Employee</TableHead>
                <TableHead>Stage</TableHead>
                <TableHead className="text-right">Amount</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {payments.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} className="text-muted-foreground py-12 text-center">No payments for this doctor.</TableCell>
                </TableRow>
              )}
              {payments.map((payment) => (
                <TableRow key={payment._id.toString()}>
                  <TableCell>{formatDay(payment.createdAt)}</TableCell>
                  <TableCell>{payment.productName}</TableCell>
                  <TableCell>{payment.requestedBy?.name ?? "-"}</TableCell>
                  <TableCell><Badge variant="secondary">{stage(payment)}</Badge></TableCell>
                  <TableCell className="text-right tabular-nums">{formatRupees(payment.netAmount ?? payment.amount)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </section>
    </div>
  );
}
