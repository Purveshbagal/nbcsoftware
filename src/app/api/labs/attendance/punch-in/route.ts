import mongoose from "mongoose";
import { NextResponse } from "next/server";

import { nextVisitCodes } from "@/lib/visit-code";

import { istDateKey, requireEmployee } from "@/lib/labs-auth";
import { readJsonBody } from "@/lib/read-json";
import { checkAssignedRoute, planLabel, readPlan, saveWorkPlan } from "@/lib/work-plan";
import AttendanceModel from "@/models/Attendance";
import DoctorModel from "@/models/Doctor";
import EmployeeModel from "@/models/Employee";
import VisitModel from "@/models/Visit";

function readPoint(body: Record<string, unknown> | null) {
  const lat = Number(body?.lat);
  const lng = Number(body?.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  const accuracy = Number(body?.accuracy);
  return { lat, lng, accuracy: Number.isFinite(accuracy) ? accuracy : undefined };
}

/** Start the working day. A location is required — that is the point of it. */
export async function POST(request: Request) {
  const auth = await requireEmployee(request);
  if (auth.error) return auth.error;
  const { employee } = auth;

  const body = await readJsonBody(request);
  const point = readPoint(body);
  if (!point) {
    return NextResponse.json(
      { error: "Your location is needed to punch in. Turn on GPS and try again." },
      { status: 400 }
    );
  }

  const parsedPlan = readPlan(body);
  if ("error" in parsedPlan) {
    return NextResponse.json({ error: parsedPlan.error }, { status: 400 });
  }
  const { plan } = parsedPlan;
  const routeError = await checkAssignedRoute(employee.employeeId, plan);
  if (routeError) return NextResponse.json({ error: routeError }, { status: 400 });

  const date = istDateKey();
  const existing = await AttendanceModel.findOne({ employeeId: employee.employeeId, date });
  if (existing?.punchIn?.at) {
    return NextResponse.json({ error: "You have already punched in today", item: existing }, { status: 409 });
  }

  const now = new Date();
  const item = await AttendanceModel.findOneAndUpdate(
    { employeeId: employee.employeeId, date },
    {
      $set: {
        employeeName: employee.name,
        zone: employee.zone,
        division: employee.division,
        workAgenda: String(body?.workAgenda ?? "").trim(),
        workLocation: planLabel(plan),
        route: plan.workPlan === "outstation" ? planLabel(plan) : "",
        travelMode: plan.travelMode ?? "",
        punchIn: { at: now, ...point, note: String(body?.note ?? "").trim() },
        status: "present",
      },
    },
    { upsert: true, returnDocument: "after" }
  ).lean();

  const workPlan = await saveWorkPlan({
    employee,
    dateKey: date,
    plan,
    attendanceId: (item as { _id?: unknown } | null)?._id,
    punchedInAt: now,
  });

  await EmployeeModel.updateOne(
    { _id: employee.employeeId },
    { lastSeenAt: now, lastLocation: { ...point, at: now } }
  );

  const visits = await planDoctorVisits(employee, body?.doctorIds, date, plan.travelMode);

  return NextResponse.json({ item, workPlan, plannedVisits: visits }, { status: 201 });
}

const TRANSPORT = { bike: "Bike", car: "Car", "public-transport": "Public Transport" } as const;

/**
 * Doctors ticked in the punch-in dialog become today's planned visits, so they
 * show up in the app's Open tab ready to check in. Doctors that already have a
 * visit planned or open today are skipped.
 */
async function planDoctorVisits(
  employee: { employeeId: string; name: string; username: string; zone: string; division: string },
  rawIds: unknown,
  date: string,
  travelMode?: keyof typeof TRANSPORT
) {
  const ids = Array.isArray(rawIds)
    ? [...new Set(rawIds.map(String))].filter((id) => mongoose.isValidObjectId(id))
    : [];
  if (!ids.length) return 0;

  const doctors = await DoctorModel.find({ _id: { $in: ids }, isActive: { $ne: false } })
    .select("name clinicAddress city location")
    .lean<
      { _id: unknown; name: string; clinicAddress?: string; city?: string; location?: { latitude?: number; longitude?: number } }[]
    >();
  const already = new Set(
    (
      await VisitModel.find({
        employeeName: employee.name,
        plannedDate: date,
        status: { $in: ["planned", "open"] },
        doctor: { $in: doctors.map((d) => d.name) },
      })
        .select("doctor")
        .lean<{ doctor: string }[]>()
    ).map((v) => v.doctor)
  );

  const toPlan = doctors.filter((d) => !already.has(d.name));
  const codes = await nextVisitCodes(toPlan.length);
  const rows = toPlan
    .map((d, i) => ({
      visitCode: codes[i],
      visitType: "doctor",
      doctor: d.name,
      clinicAddress: d.clinicAddress || "",
      city: d.city || "",
      zone: employee.zone,
      division: employee.division,
      employeeName: employee.name,
      employeeId: employee.employeeId,
      plannedDate: date,
      visitDate: date,
      modeOfTransport: travelMode ? TRANSPORT[travelMode] : "",
      status: "planned",
      source: "app",
      createdBy: { username: employee.username, name: employee.name },
      geo:
        d.location?.latitude != null && d.location?.longitude != null
          ? { lat: d.location.latitude, lng: d.location.longitude }
          : undefined,
    }));
  if (rows.length) await VisitModel.insertMany(rows);
  return rows.length;
}
