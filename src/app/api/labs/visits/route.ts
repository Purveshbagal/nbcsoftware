import { NextResponse } from "next/server";

import { nextVisitCode } from "@/lib/visit-code";
import { istDateKey, requireEmployee } from "@/lib/labs-auth";
import { readJsonBody } from "@/lib/read-json";
import { autoCloseMissedVisits } from "@/lib/visit-auto-close";
import EmployeeModel from "@/models/Employee";
import VisitModel from "@/models/Visit";
import DoctorModel from "@/models/Doctor";
import { assignedElsewhere, NOT_YOUR_DOCTOR } from "@/lib/doctor-access";

const VISIT_STATUSES = ["closed", "skipped", "planned"];

function stringList(value: unknown) {
  if (Array.isArray(value)) return value.map((v) => String(v).trim()).filter(Boolean);
  return [];
}

/** The employee's own visits, newest first. `?date=YYYY-MM-DD` narrows to a day. */
export async function GET(request: Request) {
  const auth = await requireEmployee(request);
  if (auth.error) return auth.error;

  // Yesterday's (and older) planned / open visits close as skipped first.
  await autoCloseMissedVisits({ employeeName: auth.employee.name });

  const url = new URL(request.url);
  const query: Record<string, unknown> = { employeeName: auth.employee.name };
  const date = url.searchParams.get("date");
  if (date) query.visitDate = date;
  const type = url.searchParams.get("type");
  if (type === "doctor" || type === "firm") query.visitType = type;

  // Filter by status: planned, open, closed, skipped
  const status = url.searchParams.get("status");
  const today = istDateKey(new Date());
  if (status === "planned") {
    // Future appointments remain in Planned until their scheduled date.
    query.status = "planned";
  } else if (status === "open") {
    // A planned call automatically appears in Open on its scheduled day.
    query.$or = [{ status: "open" }, { status: "planned" }];
  } else if (status === "closed") {
    // Closed tab: done visits and the ones closed as skipped (reason below).
    query.status = { $in: ["closed", "skipped"] };
  } else if (status === "skipped") {
    query.status = status;
  }

  const rows = await VisitModel.find(query).sort({ plannedDate: -1, visitDate: -1, createdAt: -1 }).limit(500).lean();
  // Older builds saved an ISO timestamp while newer builds save YYYY-MM-DD.
  // Compare only the date segment so both move tabs correctly at midnight.
  const dateKey = (value: unknown) => String(value ?? "").slice(0, 10);
  const items = status === "planned"
    ? rows.filter((row) => dateKey(row.plannedDate) > today)
    : status === "open"
      ? rows.filter((row) => row.status === "open" || dateKey(row.plannedDate) <= today)
      : rows;
  return NextResponse.json({ items });
}

/**
 * Log a doctor or firm (chemist / hospital / stockist) visit from the field,
 * stamped with where the phone was when it was submitted.
 */
export async function POST(request: Request) {
  const auth = await requireEmployee(request);
  if (auth.error) return auth.error;
  const { employee } = auth;

  const body = await readJsonBody(request);
  if (!body) {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const visitType = body.visitType === "firm" ? "firm" : "doctor";
  const subject = String(visitType === "doctor" ? body.doctor ?? "" : body.firm ?? "").trim();
  if (!subject) {
    return NextResponse.json(
      { error: visitType === "doctor" ? "Choose the doctor you visited" : "Choose the firm you visited" },
      { status: 400 }
    );
  }

  // A doctor the admin assigned to another employee is not this employee's.
  if (visitType === "doctor") {
    const sameName = await DoctorModel.find({
      name: new RegExp(`^\\s*${subject.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`, "i"),
    })
      .select("assignedEmployees")
      .limit(20)
      .lean<{ assignedEmployees?: string[] }[]>();
    if (sameName.length && sameName.every((d) => assignedElsewhere(d, employee.name))) {
      return NextResponse.json({ error: NOT_YOUR_DOCTOR }, { status: 403 });
    }
  }

  const status = VISIT_STATUSES.includes(String(body.status)) ? String(body.status) : "closed";
  if (status === "skipped" && !String(body.skippedReason ?? "").trim()) {
    return NextResponse.json({ error: "Give a reason for skipping this call" }, { status: 400 });
  }

  const lat = Number(body.lat);
  const lng = Number(body.lng);
  const accuracy = Number(body.accuracy);
  const geo =
    Number.isFinite(lat) && Number.isFinite(lng)
      ? { lat, lng, accuracy: Number.isFinite(accuracy) ? accuracy : undefined }
      : undefined;

  const pob = Number(body.pobValue);
  const checkInAt = new Date(String(body.checkInAt ?? ""));
  const now = new Date();

  const item = await VisitModel.create({
    visitCode: await nextVisitCode(),
    visitType,
    doctor: visitType === "doctor" ? subject : "",
    firm: visitType === "firm" ? subject : "",
    clinicAddress: String(body.clinicAddress ?? "").trim(),
    city: String(body.city ?? "").trim(),
    zone: employee.zone,
    division: employee.division,
    employeeName: employee.name,
    employeeId: employee.employeeId,
    visitDate: istDateKey(now),
    callObjective: String(body.callObjective ?? "").trim(),
    postCallInfo: String(body.postCallInfo ?? "").trim(),
    remarks: String(body.remarks ?? "").trim(),
    products: stringList(body.products),
    samples: stringList(body.samples),
    gifts: stringList(body.gifts),
    pobValue: Number.isFinite(pob) && pob > 0 ? pob : undefined,
    skippedReason: String(body.skippedReason ?? "").trim(),
    status,
    geo,
    checkInAt: Number.isNaN(checkInAt.getTime()) ? now : checkInAt,
    checkOutAt: now,
    source: "app",
    createdBy: { username: employee.username, name: employee.name },
  });

  if (geo) {
    await EmployeeModel.updateOne(
      { _id: employee.employeeId },
      { lastSeenAt: now, lastLocation: { ...geo, at: now } }
    );
  }

  return NextResponse.json({ item }, { status: 201 });
}
