import { isValidObjectId } from "mongoose";
import { NextResponse } from "next/server";

import { requireEmployee } from "@/lib/labs-auth";
import { readJsonBody } from "@/lib/read-json";
import VisitModel from "@/models/Visit";

type Ctx = { params: Promise<{ visitId: string }> };

/** The employee says why a skipped (e.g. auto-closed) visit was not done. */
export async function POST(request: Request, { params }: Ctx) {
  const auth = await requireEmployee(request);
  if (auth.error) return auth.error;
  const { visitId } = await params;
  if (!isValidObjectId(visitId)) return NextResponse.json({ error: "Visit not found" }, { status: 404 });

  const body = await readJsonBody(request);
  const reason = String(body?.reason ?? "").trim();
  if (!reason) return NextResponse.json({ error: "Write the reason" }, { status: 400 });
  if (reason.length > 500) return NextResponse.json({ error: "Keep the reason under 500 letters" }, { status: 400 });

  const visit = await VisitModel.findOneAndUpdate(
    { _id: visitId, employeeName: auth.employee.name, status: "skipped" },
    { $set: { skippedReason: reason, skippedReasonAt: new Date() } },
    { new: true }
  ).lean();
  if (!visit) return NextResponse.json({ error: "Visit not found" }, { status: 404 });
  return NextResponse.json({ visit });
}
