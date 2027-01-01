import { NextResponse } from "next/server";

import { getSurveySession } from "@/lib/survey-auth";
import { connectToDatabase } from "@/lib/mongodb";
import { repeatRequestError } from "@/lib/payment-repeat";
import { serializePayment } from "@/lib/serialize-payment";
import PaymentModel from "@/models/Payment";
import ProductModel from "@/models/Product";
import { findApprovedPaymentDoctor } from "@/lib/payment-doctor";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSurveySession(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json();
  const { id } = await params;

  await connectToDatabase();

  if (body.status !== undefined) {
    if (session.role !== "admin") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    if (body.status !== "approved" && body.status !== "rejected") {
      return NextResponse.json({ error: "Invalid status" }, { status: 400 });
    }

    const existingPayment = await PaymentModel.findById(id);
    if (!existingPayment) {
      return NextResponse.json(
        { error: "Payment request not found" },
        { status: 404 }
      );
    }

    // Bringing back a rejected request must not repeat a newer one.
    if (body.status === "approved" && existingPayment.status === "rejected") {
      const error = await repeatRequestError(existingPayment.doctorId, existingPayment.productId, id);
      if (error) return NextResponse.json({ error }, { status: 409 });
    }

    const payment = await PaymentModel.findByIdAndUpdate(
      id,
      {
        status: body.status,
        reviewedBy: { username: session.username, name: session.name },
        reviewedAt: new Date(),
      },
      { new: true }
    ).lean();

    return NextResponse.json({ payment: serializePayment(payment!) });
  }

  const existing = await PaymentModel.findById(id);
  if (!existing) {
    return NextResponse.json(
      { error: "Payment request not found" },
      { status: 404 }
    );
  }

  const isOwner = existing.requestedBy?.username === session.username;
  if (session.role !== "admin") {
    if (!isOwner || existing.status !== "pending") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
  }

  const { doctorId, productId, amount, purpose, tdsApplicable } = body;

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

  // Registrations approved here, or Racer / Survey doctors approved by the admin.
  const [registration, product] = await Promise.all([
    findApprovedPaymentDoctor(String(doctorId), session),
    ProductModel.findById(productId),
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

  const requestedProductId = product._id.toString();
  if (registration.doctorId !== existing.doctorId || requestedProductId !== existing.productId) {
    const error = await repeatRequestError(registration.doctorId, requestedProductId, id);
    if (error) return NextResponse.json({ error }, { status: 409 });
  }

  const payment = await PaymentModel.findByIdAndUpdate(
    id,
    {
      doctorId: registration.doctorId,
      doctorName: registration.doctorName,
      productId: requestedProductId,
      productName: product.name,
      productComposition: product.composition,
      amount: parsedAmount,
      purpose,
      // The receipt already states the deduction once the payment is given.
      ...(typeof tdsApplicable === "boolean" && !existing.paidAt ? { tdsApplicable } : {}),
    },
    { new: true }
  ).lean();

  return NextResponse.json({ payment: payment && serializePayment(payment) });
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSurveySession(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (session.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await params;

  await connectToDatabase();

  const payment = await PaymentModel.findByIdAndDelete(id);

  if (!payment) {
    return NextResponse.json(
      { error: "Payment request not found" },
      { status: 404 }
    );
  }

  return NextResponse.json({ ok: true });
}
