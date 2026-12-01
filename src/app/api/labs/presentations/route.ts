import { NextResponse } from "next/server";

import { requireEmployee } from "@/lib/labs-auth";
import { forVisitDoctor, presentationJson, visibleToEmployee, type PresentationLike } from "@/lib/labs-presentations";
import { readJsonBody } from "@/lib/read-json";
import DoctorModel from "@/models/Doctor";
import PresentationModel from "@/models/Presentation";

/**
 * Presentations for the app.
 * - `?mine=1`: only the ones this employee created (More → Presentation).
 * - `?doctor=<name>`: for closing a visit — the admin's presentations plus the
 *   employee's own ones assigned to that doctor.
 * - otherwise: everything the employee may see.
 * Another employee's presentations are never returned.
 */
export async function GET(request: Request) {
  const auth = await requireEmployee(request);
  if (auth.error) return auth.error;
  const { employee } = auth;

  const params = new URL(request.url).searchParams;
  const doctor = params.get("doctor")?.trim();

  const query =
    params.get("mine") === "1"
      ? { isActive: { $ne: false }, ownerEmployeeId: employee.employeeId }
      : doctor
        ? forVisitDoctor(employee.employeeId, doctor)
        : visibleToEmployee(employee.employeeId);

  const rows = await PresentationModel.find(query)
    .sort({ date: -1, createdAt: -1 })
    .select("title description assigningType assignedTo assignedToId division date coverImage slides ownerEmployeeId")
    .limit(200)
    .lean<PresentationLike[]>();

  return NextResponse.json({
    presentations: rows.map((p) => presentationJson(p, employee.employeeId)),
  });
}

/** An employee creates their own presentation, assigned to one doctor. */
export async function POST(request: Request) {
  const auth = await requireEmployee(request);
  if (auth.error) return auth.error;
  const { employee } = auth;

  const body = await readJsonBody(request);
  const title = String(body?.title ?? "").trim();
  if (!title) return NextResponse.json({ error: "Presentation name is required" }, { status: 400 });

  const doctorId = String(body?.doctorId ?? "").trim();
  let doctorName = String(body?.doctorName ?? "").trim();
  if (doctorId) {
    const doctor = await DoctorModel.findById(doctorId)
      .select("name")
      .lean<{ name: string } | null>()
      .catch(() => null);
    if (doctor) doctorName = doctor.name;
  }
  if (!doctorName) return NextResponse.json({ error: "Select the doctor this presentation is for" }, { status: 400 });

  const now = new Date();
  const presentation = await PresentationModel.create({
    title,
    description: String(body?.description ?? "").trim(),
    assigningType: "Doctor",
    assignedTo: doctorName,
    assignedToId: doctorId,
    division: employee.division,
    date: now,
    slides: [],
    isActive: true,
    publishedAt: now,
    ownerEmployeeId: employee.employeeId,
    createdBy: { username: employee.username, name: employee.name },
  });

  return NextResponse.json(
    { presentation: presentationJson(presentation.toObject() as PresentationLike, employee.employeeId, true) },
    { status: 201 }
  );
}
