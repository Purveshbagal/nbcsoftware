import { isValidObjectId } from "mongoose";
import { NextResponse } from "next/server";

import { serializeDoctorExpense } from "@/lib/doctor-expense";
import { connectToDatabase } from "@/lib/mongodb";
import { readJsonBody } from "@/lib/read-json";
import { requireAdmin } from "@/lib/sfa-auth";
import { limitForUsername } from "@/lib/survey-limits";
import DoctorExpenseModel from "@/models/DoctorExpense";

/**
 * Approve or reject a doctor expense. An approved expense counts against the
 * employee's Survey limit; rejecting it afterwards gives the amount back.
 */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAdmin(request);
  if (auth.error) return auth.error;

  const { id } = await params;
  const status = (await readJsonBody(request))?.status;
  if (status !== "approved" && status !== "rejected") {
    return NextResponse.json({ error: "Invalid status" }, { status: 400 });
  }
  if (!isValidObjectId(id)) {
    return NextResponse.json({ error: "Expense request not found" }, { status: 404 });
  }

  await connectToDatabase();
  const existing = await DoctorExpenseModel.findById(id);
  if (!existing) {
    return NextResponse.json({ error: "Expense request not found" }, { status: 404 });
  }

  if (status === "approved" && existing.status !== "approved") {
    const limit = await limitForUsername(existing.requestedBy.username);
    if (limit && limit.totalLimit > 0 && existing.amount > limit.remaining) {
      return NextResponse.json(
        {
          error: `${existing.requestedBy.name} has only ₹${Math.max(limit.remaining, 0)} of the limit left. Raise the limit first.`,
        },
        { status: 409 }
      );
    }
  }

  // Only from the state that was checked, so two clicks cannot both count.
  const expense = await DoctorExpenseModel.findOneAndUpdate(
    { _id: id, status: { $eq: existing.status, $ne: status } },
    {
      status,
      reviewedBy: { username: auth.session.username, name: auth.session.name },
      reviewedAt: new Date(),
    },
    { returnDocument: "after" }
  );
  if (!expense) {
    return NextResponse.json({ error: `This request is already ${status}` }, { status: 409 });
  }
  return NextResponse.json({ expense: serializeDoctorExpense(expense.toObject()) });
}
