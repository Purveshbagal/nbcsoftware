import mongoose from "mongoose";
import { NextResponse } from "next/server";

import { nextVisitCode } from "@/lib/visit-code";
import { istDateKey, requireEmployee } from "@/lib/labs-auth";
import { readJsonBody } from "@/lib/read-json";
import { doctorsVisitedOn, plannedDayKey } from "@/lib/visit-days";
import { assignedElsewhere, NOT_YOUR_DOCTOR } from "@/lib/doctor-access";
import DoctorModel from "@/models/Doctor";
import FirmModel from "@/models/Firm";
import VisitModel from "@/models/Visit";

type DoctorDoc = {
  _id: mongoose.Types.ObjectId;
  name?: string;
  clinicAddress?: string;
  city?: string;
  location?: { latitude?: number; longitude?: number };
  assignedEmployees?: string[];
};

/**
 * The doctors this employee already has a visit with on `?date=YYYY-MM-DD`,
 * so the Plan Visit screen can show them as already planned.
 */
export async function GET(request: Request) {
  const auth = await requireEmployee(request);
  if (auth.error) return auth.error;
  const day = plannedDayKey(new URL(request.url).searchParams.get("date"), istDateKey);
  if (!day) return NextResponse.json({ error: "date is required" }, { status: 400 });
  const taken = await doctorsVisitedOn(auth.employee.name, day);
  return NextResponse.json({ date: day, doctorIds: [...taken.ids], doctorNames: [...taken.names] });
}

/**
 * Plan visits for one day: several doctors at once (`doctors: [{doctorId,
 * doctorName}]`, or the older single `doctorId` / `doctorName`), or one
 * chemist / hospital (`firmId` / `firmName`).
 *
 * A doctor gets at most one visit a day: if any chosen doctor already has a
 * visit that day, nothing is planned and the answer names them.
 */
export async function POST(request: Request) {
  const auth = await requireEmployee(request);
  if (auth.error) return auth.error;
  const { employee } = auth;

  const body = (await readJsonBody(request)) as
    | {
        doctors?: { doctorId?: string; doctorName?: string }[];
        doctorId?: string;
        doctorName?: string;
        firmId?: string;
        firmName?: string;
        plannedDate?: string;
        modeOfTransport?: string;
      }
    | null;

  const isFirm = Boolean(body?.firmName);
  const requested = Array.isArray(body?.doctors)
    ? body.doctors
    : body?.doctorName
      ? [{ doctorId: body.doctorId, doctorName: body.doctorName }]
      : [];
  if (!isFirm && requested.length === 0) {
    return NextResponse.json({ error: "Select at least one doctor, or a chemist / hospital" }, { status: 400 });
  }

  const day = plannedDayKey(body?.plannedDate, istDateKey);
  if (!day) {
    return NextResponse.json({ error: "Planned date is required" }, { status: 400 });
  }
  if (day < istDateKey(new Date())) {
    return NextResponse.json({ error: "A visit cannot be planned for a past date" }, { status: 400 });
  }

  const modeOfTransport = ["Bike", "Car", "Public Transport"].includes(body?.modeOfTransport || "")
    ? body?.modeOfTransport
    : "";

  const common = {
    zone: employee.zone,
    division: employee.division,
    employeeName: employee.name,
    employeeId: employee.employeeId,
    plannedDate: day,
    visitDate: day, // Replaced by the actual day at check-in
    modeOfTransport,
    status: "planned",
    source: "app",
    createdBy: { username: employee.username, name: employee.name },
  };

  if (isFirm) {
    const firmDetails =
      body?.firmId && mongoose.isValidObjectId(body.firmId)
        ? await FirmModel.findById(body.firmId).select("address city").lean<{ address?: string; city?: string }>()
        : null;
    const visit = await VisitModel.create({
      visitCode: await nextVisitCode(),
      ...common,
      visitType: "firm",
      firm: body?.firmName,
      clinicAddress: firmDetails?.address || "",
      city: firmDetails?.city || "",
    });
    return NextResponse.json({ visit, visits: [visit] }, { status: 201 });
  }

  // The chosen doctors, each once.
  const ids = requested.map((d) => String(d.doctorId ?? "")).filter((id) => mongoose.isValidObjectId(id));
  const found = ids.length
    ? await DoctorModel.find({ _id: { $in: ids } }).select("name clinicAddress city location assignedEmployees").lean<DoctorDoc[]>()
    : [];
  const byId = new Map(found.map((d) => [String(d._id), d]));
  const seen = new Set<string>();
  const doctors: { id?: string; name: string; details?: DoctorDoc }[] = [];
  for (const d of requested) {
    const details = byId.get(String(d.doctorId ?? ""));
    const name = String(details?.name ?? d.doctorName ?? "").trim();
    if (!name) continue;
    const key = details ? String(details._id) : name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    doctors.push({ id: details ? String(details._id) : undefined, name, details });
  }
  if (!doctors.length) {
    return NextResponse.json({ error: "Select at least one doctor" }, { status: 400 });
  }

  // Doctors the admin assigned to another employee are not this employee's.
  const notMine = doctors.filter((d) => d.details && assignedElsewhere(d.details, employee.name));
  if (notMine.length) {
    return NextResponse.json(
      {
        error: `${notMine.map((d) => d.name).join(", ")}: ${NOT_YOUR_DOCTOR}`,
        notAssigned: notMine.map((d) => ({ doctorId: d.id, doctorName: d.name })),
      },
      { status: 403 }
    );
  }

  // One visit per doctor per day.
  const taken = await doctorsVisitedOn(employee.name, day);
  const clashes = doctors.filter((d) => (d.id && taken.ids.has(d.id)) || taken.names.has(d.name.toLowerCase()));
  if (clashes.length) {
    const names = clashes.map((d) => d.name).join(", ");
    return NextResponse.json(
      {
        error:
          clashes.length === 1
            ? `${names} already has a visit on ${day}. A doctor can be visited only once a day.`
            : `These doctors already have a visit on ${day}: ${names}. A doctor can be visited only once a day.`,
        alreadyPlanned: clashes.map((d) => ({ doctorId: d.id, doctorName: d.name })),
      },
      { status: 409 }
    );
  }

  const visits = [];
  for (const d of doctors) {
    const loc = d.details?.location;
    visits.push(
      await VisitModel.create({
        visitCode: await nextVisitCode(),
        ...common,
        visitType: "doctor",
        doctor: d.name,
        clinicAddress: d.details?.clinicAddress || "",
        city: d.details?.city || "",
        // The doctor's saved location: used for directions and for the
        // 100 m check at "I Am Here". `geo` is left for where the employee
        // actually checks in.
        doctorId: d.id,
        targetGeo:
          loc?.latitude != null && loc.longitude != null ? { lat: loc.latitude, lng: loc.longitude } : undefined,
      })
    );
  }

  return NextResponse.json({ visit: visits[0], visits }, { status: 201 });
}
