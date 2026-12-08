import { NextResponse } from "next/server";

import { requireEmployee } from "@/lib/labs-auth";
import { LIST_PROJECTION, presentationJson, visibleToEmployee, type PresentationLike } from "@/lib/labs-presentations";
import { readJsonBody } from "@/lib/read-json";
import DoctorModel from "@/models/Doctor";
import PresentationModel from "@/models/Presentation";

/**
 * Presentations for the app.
 * - `?mine=1`: only the ones this employee created (More → Presentation).
 * - otherwise (also when closing a visit, `?doctor=<name>`): the admin's
 *   presentations plus every one this employee created — shown for every
 *   doctor, not only the doctor it was first made for.
 * Another employee's presentations are never returned.
 */
export async function GET(request: Request) {
  const auth = await requireEmployee(request);
  if (auth.error) return auth.error;
  const { employee } = auth;

  const params = new URL(request.url).searchParams;

  const query =
    params.get("mine") === "1"
      ? { isActive: { $ne: false }, ownerEmployeeId: employee.employeeId }
      : visibleToEmployee(employee.employeeId);

  const rows = await PresentationModel.find(query)
    .sort({ date: -1, createdAt: -1 })
    // Not the slide pictures (megabytes each): only what the list shows.
    .select(LIST_PROJECTION)
    .limit(200)
    .lean<PresentationLike[]>();

  return NextResponse.json({
    presentations: rows.map((p) => presentationJson(p, employee.employeeId)),
  });
}

/**
 * An employee creates their own presentation. It shows for every doctor; a
 * doctor may still be named (it was made with them in mind), otherwise it is
 * marked "All doctors".
 */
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
  const now = new Date();
  const presentation = await PresentationModel.create({
    title,
    description: String(body?.description ?? "").trim(),
    // The model allows "Employee" | "Doctor" only; "All doctors" says it is for everyone.
    assigningType: "Doctor",
    assignedTo: doctorName || "All doctors",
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
