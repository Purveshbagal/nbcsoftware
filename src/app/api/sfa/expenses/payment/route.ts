import mongoose from "mongoose";
import { NextResponse } from "next/server";

import { requireAdmin } from "@/lib/sfa-auth";
import { connectToDatabase } from "@/lib/mongodb";
import { readJsonBody } from "@/lib/read-json";
import { PAYABLE_EXPENSE_FILTER, remainingOf, round2 } from "@/lib/expense-balance";
import ExpenseModel from "@/models/Expense";

/**
 * POST /api/sfa/expenses/payment
 * Body: { employeeId, amount }
 *
 * Pays `amount` against the employee's unpaid expenses, oldest first. An expense
 * is marked "paid" only once fully covered; a part-paid one stays "pending" and
 * keeps the unpaid remainder visible in Pending Expense.
 */
export async function POST(request: Request) {
  const auth = await requireAdmin(request);
  if (auth.error) return auth.error;

  const body = await readJsonBody(request);
  if (!body) {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const employeeId = typeof body.employeeId === "string" ? body.employeeId : "";
  const amount = round2(Number(body.amount));

  if (!mongoose.isValidObjectId(employeeId)) {
    return NextResponse.json({ error: "Employee is required" }, { status: 400 });
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    return NextResponse.json({ error: "Valid amount is required" }, { status: 400 });
  }

  await connectToDatabase();

  try {
    const expenses = await ExpenseModel.find({ ...PAYABLE_EXPENSE_FILTER, employeeId }).sort({
      expenseDate: 1,
      createdAt: 1,
    });

    const unpaid = expenses.filter((exp) => remainingOf(exp) > 0);
    const totalDue = round2(unpaid.reduce((sum, exp) => sum + remainingOf(exp), 0));

    if (totalDue <= 0) {
      return NextResponse.json({ error: "Nothing is pending for this employee" }, { status: 400 });
    }
    if (amount > totalDue) {
      return NextResponse.json(
        { error: `Payment amount cannot exceed pending amount ₹${totalDue}` },
        { status: 400 }
      );
    }

    const paidAt = new Date();
    const paidBy = { username: auth.session.username, name: auth.session.name };
    let left = amount;
    let updated = 0;

    for (const exp of unpaid) {
      if (left <= 0) break;
      const share = round2(Math.min(left, remainingOf(exp)));
      left = round2(left - share);

      exp.payments.push({ amount: share, paidAt, paidBy });
      exp.paidAmount = round2((exp.paidAmount ?? 0) + share);
      exp.paidAt = paidAt;
      exp.paidBy = paidBy;
      exp.paymentStatus = remainingOf(exp) > 0 ? "pending" : "paid";
      await exp.save();
      updated += 1;
    }

    return NextResponse.json({
      success: true,
      updatedCount: updated,
      pendingAmount: round2(totalDue - amount),
      message: `Payment of ₹${amount} processed`,
    });
  } catch (error) {
    console.error("Error processing payment:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to process payment" },
      { status: 500 }
    );
  }
}
