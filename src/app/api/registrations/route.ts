import { NextResponse } from "next/server";

import { getSurveySession } from "@/lib/survey-auth";
import { connectToDatabase } from "@/lib/mongodb";
import { listApprovedAppDoctors } from "@/lib/payment-doctor";
import { serializeRegistration } from "@/lib/serialize-registration";
import RegistrationModel from "@/models/Registration";

export async function GET(request: Request) {
  const session = await getSurveySession(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await connectToDatabase();

  const { searchParams } = new URL(request.url);
  const status = searchParams.get("status");

  const query: Record<string, unknown> = status ? { status } : {};
  if (session.role !== "admin") {
    query["requestedBy.username"] = session.username;
  }

  // An employee's doctors are the ones they added in the Racer app.
  if (session.role !== "admin" && status === "approved") {
    return NextResponse.json({ registrations: await listApprovedAppDoctors(session) });
  }

  const registrations = await RegistrationModel.find(query)
    .sort({ createdAt: -1 })
    .lean();

  let allRegistrations = registrations.map(serializeRegistration);

  // If fetching approved registrations, also include approved doctors from DoctorModel
  // (doctors added via mobile-labs/racer app)
  if (status === "approved") {
    const doctorRegistrations = await listApprovedAppDoctors();

    // Merge both lists, avoiding duplicates by doctorId
    const existingDoctorIds = new Set(allRegistrations.map((r) => r.doctorId));
    const newDoctors = doctorRegistrations.filter((d) => !existingDoctorIds.has(d.doctorId));
    allRegistrations = [...allRegistrations, ...newDoctors];
  }

  return NextResponse.json({
    registrations: allRegistrations,
  });
}

/**
 * Doctors are no longer added from the Survey app: they come from the Racer
 * app. Kept so app versions still in use show why, instead of a bare failure.
 */
export async function POST(request: Request) {
  const session = await getSurveySession(request);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return NextResponse.json(
    {
      error:
        "Doctors are now added in the Racer app. Select a doctor from the list and send a payment request.",
    },
    { status: 410 }
  );
}
