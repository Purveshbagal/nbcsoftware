import { NextResponse } from "next/server";

import { getSessionFromRequest } from "@/lib/auth";
import { connectToDatabase } from "@/lib/mongodb";
import { readJsonBody } from "@/lib/read-json";
import DoctorModel from "@/models/Doctor";
import FirmModel from "@/models/Firm";

/**
 * Approve or reject chemists / hospitals added from the Racer app. On approval
 * the doctors picked in the app get this firm in their `firms` list.
 */
export async function POST(request: Request) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (session.role !== "admin") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = (await readJsonBody(request)) as { firmId?: string; action?: "approve" | "reject" } | null;

  if (!body?.firmId || !body?.action) {
    return NextResponse.json({ error: "firmId and action are required" }, { status: 400 });
  }
  if (!["approve", "reject"].includes(body.action)) {
    return NextResponse.json({ error: "action must be 'approve' or 'reject'" }, { status: 400 });
  }

  await connectToDatabase();

  const firm = await FirmModel.findById(body.firmId);
  if (!firm) {
    return NextResponse.json({ error: "Chemist / hospital not found" }, { status: 404 });
  }
  if (firm.approvalStatus !== "pending") {
    return NextResponse.json({ error: `Already ${firm.approvalStatus || "approved"}` }, { status: 400 });
  }

  firm.approvalStatus = body.action === "approve" ? "approved" : "rejected";
  firm.approvedBy = { username: session.username, name: session.name };
  firm.approvedAt = new Date();
  await firm.save();

  if (firm.approvalStatus === "approved" && firm.doctorIds?.length) {
    await DoctorModel.updateMany({ _id: { $in: firm.doctorIds } }, { $addToSet: { firms: firm.name } });
  }

  return NextResponse.json({ firm });
}

/** Chemists / hospitals from the Racer app with the given status (default pending). */
export async function GET(request: Request) {
  const session = await getSessionFromRequest(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await connectToDatabase();

  const status = new URL(request.url).searchParams.get("status") || "pending";
  const firms = await FirmModel.find({ source: "racer", approvalStatus: status, isActive: { $ne: false } })
    .sort({ createdAt: -1 })
    .limit(500)
    .lean();

  return NextResponse.json({ firms });
}
