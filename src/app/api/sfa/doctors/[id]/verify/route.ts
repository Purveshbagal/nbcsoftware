import { isValidObjectId } from "mongoose";
import { NextResponse } from "next/server";

import { getSessionFromRequest } from "@/lib/auth";
import { connectToDatabase } from "@/lib/mongodb";
import DoctorModel from "@/models/Doctor";

type Ctx = { params: Promise<{ id: string }> };

/** An admin marks a doctor as verified (gives it the green tick). */
export async function POST(request: Request, { params }: Ctx) {
  const session = await getSessionFromRequest(request);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.role !== "admin") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { id } = await params;
  if (!isValidObjectId(id)) return NextResponse.json({ error: "Doctor not found" }, { status: 404 });

  await connectToDatabase();
  const doctor = await DoctorModel.findByIdAndUpdate(
    id,
    {
      registerVerified: true,
      verificationSource: "admin",
      verifiedBy: { username: session.username, name: session.name },
      verifiedAt: new Date(),
    },
    { new: true }
  ).lean();
  if (!doctor) return NextResponse.json({ error: "Doctor not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
