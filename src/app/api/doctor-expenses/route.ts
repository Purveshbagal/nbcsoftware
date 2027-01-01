import { NextResponse } from "next/server";

import { listDoctorExpenses, parseExpenseInput, serializeDoctorExpense } from "@/lib/doctor-expense";
import { connectToDatabase } from "@/lib/mongodb";
import { findApprovedPaymentDoctor } from "@/lib/payment-doctor";
import { readJsonBody } from "@/lib/read-json";
import { getSurveySession } from "@/lib/survey-auth";
import { limitForUsername } from "@/lib/survey-limits";
import DoctorExpenseModel from "@/models/DoctorExpense";

/** Doctor expenses: an employee's own, or everyone's for an admin. */
export async function GET(request: Request) {
  const session = await getSurveySession(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await connectToDatabase();
  const expenses = await listDoctorExpenses(
    session.role === "admin" ? {} : { "requestedBy.username": session.username }
  );
  return NextResponse.json({ expenses });
}

export async function POST(request: Request) {
  const session = await getSurveySession(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await readJsonBody(request);
  if (!body?.doctorId) {
    return NextResponse.json({ error: "Select a doctor" }, { status: 400 });
  }
  const parsed = parseExpenseInput(body);
  if ("error" in parsed) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  await connectToDatabase();
  const [doctor, limit] = await Promise.all([
    findApprovedPaymentDoctor(String(body.doctorId), session),
    session.role === "field" ? limitForUsername(session.username) : null,
  ]);
  if (!doctor) {
    return NextResponse.json({ error: "Doctor not found or not yet approved" }, { status: 400 });
  }
  if (limit && limit.totalLimit > 0 && parsed.value.amount > limit.remaining) {
    return NextResponse.json(
      {
        error: `Limit exceeded. Remaining: ₹${Math.max(limit.remaining, 0)}. Ask your administrator to raise it.`,
      },
      { status: 400 }
    );
  }

  const expense = await DoctorExpenseModel.create({
    ...parsed.value,
    doctorId: doctor.doctorId,
    doctorName: doctor.doctorName,
    status: "pending",
    requestedBy: { username: session.username, name: session.name },
  });
  return NextResponse.json({ expense: serializeDoctorExpense(expense.toObject()) }, { status: 201 });
}
