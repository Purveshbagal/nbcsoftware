import { NextResponse } from "next/server";

import { getSurveySession } from "@/lib/survey-auth";
import { connectToDatabase } from "@/lib/mongodb";
import { serializePayment } from "@/lib/serialize-payment";
import { splitTds } from "@/lib/tds";
import { getNextSequence } from "@/models/Counter";
import PaymentModel from "@/models/Payment";

const RECEIPT_NUMBER_BASE = 100000;

function generateTransactionRefNumber() {
  let digits = "";
  for (let i = 0; i < 18; i++) {
    digits += Math.floor(Math.random() * 10).toString();
  }
  return `T${digits}`;
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSurveySession(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;

  await connectToDatabase();

  const payment = await PaymentModel.findById(id);
  if (!payment) {
    return NextResponse.json(
      { error: "Payment request not found" },
      { status: 404 }
    );
  }

  // Only an admin disburses and generates the receipt; the field rep then
  // records handing the cash to the doctor via the hand-over route.
  if (session.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (payment.status !== "approved") {
    return NextResponse.json(
      { error: "This payment request has not been approved yet" },
      { status: 400 }
    );
  }
  if (!payment.surveyUpload?.data) {
    return NextResponse.json(
      { error: "The survey form has not been uploaded yet" },
      { status: 400 }
    );
  }
  if (payment.paidAt) {
    return NextResponse.json(
      { error: "This payment has already been given" },
      { status: 400 }
    );
  }

  const seq = await getNextSequence("receiptNumber");
  const { tdsAmount, netAmount } = splitTds(payment.amount, payment.tdsApplicable);

  payment.receiptNumber = String(RECEIPT_NUMBER_BASE + seq);
  payment.transactionRefNumber = generateTransactionRefNumber();
  payment.tdsAmount = tdsAmount;
  payment.netAmount = netAmount;
  payment.paidAt = new Date();
  payment.paidBy = { username: session.username, name: session.name };
  await payment.save();

  return NextResponse.json({ payment: serializePayment(payment.toObject()) });
}
