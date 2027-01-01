import { NextResponse } from "next/server";

import { getSurveySession } from "@/lib/survey-auth";
import { connectToDatabase } from "@/lib/mongodb";
import { findApprovedPaymentDoctor } from "@/lib/payment-doctor";
import { repeatRequestError, withPaymentClaim } from "@/lib/payment-repeat";
import { serializePayment } from "@/lib/serialize-payment";
import { limitForUsername } from "@/lib/survey-limits";
import PaymentModel from "@/models/Payment";
import ProductModel from "@/models/Product";

export async function GET(request: Request) {
  const session = await getSurveySession(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await connectToDatabase();

  const { searchParams } = new URL(request.url);
  const status = searchParams.get("status");
  const readyForPayment = searchParams.get("readyForPayment");

  const query: Record<string, unknown> = status ? { status } : {};
  if (readyForPayment === "true") {
    query.status = "approved";
    query["surveyUpload.data"] = { $exists: true };
    query.paidAt = { $exists: false };
  }
  if (session.role !== "admin") {
    query["requestedBy.username"] = session.username;
  }

  const payments = await PaymentModel.find(query)
    .sort({ createdAt: -1 })
    .lean();

  return NextResponse.json({ payments: payments.map(serializePayment) });
}

export async function POST(request: Request) {
  const session = await getSurveySession(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { doctorId, productId, amount, purpose, tdsApplicable } = await request.json();

  const parsedAmount = Number(amount);
  if (!parsedAmount || parsedAmount <= 0) {
    return NextResponse.json(
      { error: "A valid amount is required" },
      { status: 400 }
    );
  }

  if (!doctorId || !productId) {
    return NextResponse.json(
      { error: "A doctor and a product are required" },
      { status: 400 }
    );
  }

  await connectToDatabase();

  // Registrations approved here, or Racer / Survey doctors approved by the
  // admin (the app lists both).
  const [registration, product, limit] = await Promise.all([
    findApprovedPaymentDoctor(String(doctorId), session),
    ProductModel.findById(productId),
    session.role === "field" ? limitForUsername(session.username) : null,
  ]);

  if (!registration) {
    return NextResponse.json(
      { error: "Doctor not found or not yet approved" },
      { status: 400 }
    );
  }
  if (!product) {
    return NextResponse.json({ error: "Product not found" }, { status: 400 });
  }

  if (limit && limit.totalLimit > 0 && parsedAmount > limit.remaining) {
    return NextResponse.json(
      {
        error: `Limit exceeded. Limit: ₹${limit.totalLimit}, Used: ₹${limit.used}, Pending: ₹${limit.pending}, Remaining: ₹${Math.max(limit.remaining, 0)}. Ask your administrator to raise it.`,
      },
      { status: 400 }
    );
  }

  const requestedProductId = product._id.toString();
  const saved = await withPaymentClaim(registration.doctorId, requestedProductId, async () => {
    const error = await repeatRequestError(registration.doctorId, requestedProductId);
    if (error) return { error };
    const payment = await PaymentModel.create({
      doctorId: registration.doctorId,
      doctorName: registration.doctorName,
      productId: requestedProductId,
      productName: product.name,
      productComposition: product.composition,
      amount: parsedAmount,
      purpose,
      tdsApplicable: tdsApplicable === true,
      status: "pending",
      requestedBy: {
        username: session.username,
        name: session.name,
      },
    });
    return { payment: serializePayment(payment.toObject()) };
  });

  if (!saved) {
    return NextResponse.json({ error: "This request is already being sent" }, { status: 409 });
  }
  if ("error" in saved) {
    return NextResponse.json({ error: saved.error }, { status: 409 });
  }
  return NextResponse.json({ payment: saved.payment }, { status: 201 });
}
