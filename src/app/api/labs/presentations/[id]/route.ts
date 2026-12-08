import mongoose from "mongoose";
import { NextResponse } from "next/server";

import { requireEmployee } from "@/lib/labs-auth";
import {
  findOwnPresentation,
  LIST_PROJECTION,
  presentationJson,
  slideSrc,
  visibleToEmployee,
  type PresentationLike,
} from "@/lib/labs-presentations";
import { readJsonBody } from "@/lib/read-json";
import DoctorModel from "@/models/Doctor";
import PresentationModel from "@/models/Presentation";

type Ctx = { params: Promise<{ id: string }> };

/** One presentation with its slides, for playing or editing. */
export async function GET(request: Request, { params }: Ctx) {
  const auth = await requireEmployee(request);
  if (auth.error) return auth.error;
  const { id } = await params;
  if (!mongoose.isValidObjectId(id)) return NextResponse.json({ error: "Presentation not found" }, { status: 404 });

  // Slide pictures are not sent inline: each slide gets a URL the app loads
  // (and caches) separately, so this answer stays small and fast.
  const p = await PresentationModel.findOne({ _id: id, ...visibleToEmployee(auth.employee.employeeId) })
    .select(LIST_PROJECTION)
    .lean<PresentationLike | null>();
  if (!p) return NextResponse.json({ error: "Presentation not found" }, { status: 404 });
  return NextResponse.json({ presentation: presentationJson(p, auth.employee.employeeId, true) });
}

/**
 * Edit your own or the admin's presentation (it is the same one everywhere): rename, change doctor/description, or send
 * `slideIds` (the slides to keep, in order) to delete or reorder slides.
 */
export async function PATCH(request: Request, { params }: Ctx) {
  const auth = await requireEmployee(request);
  if (auth.error) return auth.error;
  const { employee } = auth;
  const { id } = await params;

  const presentation = await findOwnPresentation(id, employee.employeeId);
  if (!presentation) return NextResponse.json({ error: "Presentation not found" }, { status: 404 });

  const body = await readJsonBody(request);
  if (body?.title !== undefined) {
    const title = String(body.title).trim();
    if (!title) return NextResponse.json({ error: "Presentation name is required" }, { status: 400 });
    presentation.title = title;
  }
  if (body?.description !== undefined) presentation.description = String(body.description).trim();
  if (body?.doctorId !== undefined) {
    const doctorId = String(body.doctorId);
    const doctor = mongoose.isValidObjectId(doctorId)
      ? await DoctorModel.findById(doctorId).select("name").lean<{ name: string } | null>()
      : null;
    if (!doctor) return NextResponse.json({ error: "Doctor not found" }, { status: 400 });
    presentation.assignedTo = doctor.name;
    presentation.assignedToId = doctorId;
  }
  if (Array.isArray(body?.slideIds)) {
    type Slide = { _id: unknown; imageUrl?: string; imageData?: string; order?: number; uploadedAt?: Date };
    const current = (presentation.toObject().slides ?? []) as Slide[];
    const byId = new Map(current.map((s) => [String(s._id), s]));
    const kept = [...new Set((body.slideIds as unknown[]).map(String))].filter((sid) => byId.has(sid));
    const slides = kept.map((sid, i) => ({ ...byId.get(sid)!, order: i + 1 }));
    presentation.set("slides", slides);
    // The card cover follows the first slide.
    presentation.coverImage = slides[0] ? slideSrc(slides[0]) : "";
  }

  presentation.updatedBy = { username: employee.username, name: employee.name };
  await presentation.save();
  return NextResponse.json({
    presentation: presentationJson(presentation.toObject() as PresentationLike, employee.employeeId, true),
  });
}

/** Delete your own or the admin's presentation (hidden, the same as the admin's delete). */
export async function DELETE(request: Request, { params }: Ctx) {
  const auth = await requireEmployee(request);
  if (auth.error) return auth.error;
  const { id } = await params;

  const presentation = await findOwnPresentation(id, auth.employee.employeeId);
  if (!presentation) return NextResponse.json({ error: "Presentation not found" }, { status: 404 });
  presentation.isActive = false;
  await presentation.save();
  return NextResponse.json({ ok: true });
}
