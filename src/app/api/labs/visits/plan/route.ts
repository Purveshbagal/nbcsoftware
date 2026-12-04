import mongoose from "mongoose";
import { NextResponse } from "next/server";

import { nextVisitCode } from "@/lib/visit-code";
import { istDateKey, requireEmployee } from "@/lib/labs-auth";
import { readJsonBody } from "@/lib/read-json";
import DoctorModel from "@/models/Doctor";
import FirmModel from "@/models/Firm";
import VisitModel from "@/models/Visit";

/**
 * Plan a new visit
 * User selects a doctor OR a chemist / hospital (firm), date, and mode of transport
 */
export async function POST(request: Request) {
  const auth = await requireEmployee(request);
  if (auth.error) return auth.error;
  const { employee } = auth;

  const body = (await readJsonBody(request)) as
    | {
        doctorId?: string;
        doctorName?: string;
        firmId?: string;
        firmName?: string;
        plannedDate?: string;
        modeOfTransport?: string;
      }
    | null;

  const isFirm = Boolean(body?.firmName);
  if (!body?.doctorName && !isFirm) {
    return NextResponse.json({ error: "Select a doctor or a chemist / hospital" }, { status: 400 });
  }

  if (!body?.plannedDate) {
    return NextResponse.json({ error: "Planned date is required" }, { status: 400 });
  }

  const modeOfTransport = ["Bike", "Car", "Public Transport"].includes(body.modeOfTransport || "")
    ? body.modeOfTransport
    : "";

  // Fetch doctor details if doctorId provided
  let doctorDetails = null;
  if (!isFirm && body.doctorId && mongoose.isValidObjectId(body.doctorId)) {
    doctorDetails = await DoctorModel.findById(body.doctorId).lean();
  }
  const firmDetails =
    isFirm && body.firmId && mongoose.isValidObjectId(body.firmId)
      ? await FirmModel.findById(body.firmId).select("address city").lean<{ address?: string; city?: string }>()
      : null;

  const visit = await VisitModel.create({
    visitCode: await nextVisitCode(),
    ...(isFirm
      ? {
          visitType: "firm",
          firm: body.firmName,
          clinicAddress: firmDetails?.address || "",
          city: firmDetails?.city || "",
        }
      : {
          visitType: "doctor",
          doctor: body.doctorName,
          clinicAddress: doctorDetails?.clinicAddress || "",
          city: doctorDetails?.city || "",
        }),
    zone: employee.zone,
    division: employee.division,
    employeeName: employee.name,
    employeeId: employee.employeeId,
    plannedDate: istDateKey(new Date(body.plannedDate)),
    visitDate: istDateKey(new Date()), // Actual visit date set when checked in
    modeOfTransport,
    status: "planned",
    source: "app",
    createdBy: { username: employee.username, name: employee.name },
    // Store doctor location for directions
    geo: doctorDetails?.location?.latitude
      ? {
          lat: doctorDetails.location.latitude,
          lng: doctorDetails.location.longitude,
        }
      : undefined,
  });

  return NextResponse.json({ visit }, { status: 201 });
}
