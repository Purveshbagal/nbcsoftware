import { NextResponse } from "next/server";

import { requireEmployee } from "@/lib/labs-auth";
import { findOwnPresentation, presentationJson, type PresentationLike } from "@/lib/labs-presentations";
import { readJsonBody } from "@/lib/read-json";
import MediaAssetModel from "@/models/MediaAsset";

type Ctx = { params: Promise<{ id: string }> };

/** Add Media Gallery images (`{ urls: [...] }`, in tick order) as slides. */
export async function POST(request: Request, { params }: Ctx) {
  const auth = await requireEmployee(request);
  if (auth.error) return auth.error;
  const { employee } = auth;
  const { id } = await params;

  const presentation = await findOwnPresentation(id, employee.employeeId);
  if (!presentation) return NextResponse.json({ error: "Presentation not found" }, { status: 404 });

  const body = await readJsonBody(request);
  const urls = Array.isArray(body?.urls) ? [...new Set((body.urls as unknown[]).map(String))] : [];
  if (!urls.length) return NextResponse.json({ error: "Select at least one image" }, { status: 400 });

  // Only pictures that really are in the Media Gallery can become slides.
  const albums = await MediaAssetModel.find({ kind: "media", "images.url": { $in: urls } })
    .select("images.url")
    .lean<{ images: { url: string }[] }[]>();
  const known = new Set(albums.flatMap((a) => a.images.map((i) => i.url)));
  const valid = urls.filter((u) => known.has(u));
  if (!valid.length) return NextResponse.json({ error: "Those images are no longer in the gallery" }, { status: 400 });

  // A picture already in this presentation is never added a second time.
  const existing = new Set(
    (presentation.slides as { imageUrl?: string | null }[]).map((slide) => slide.imageUrl ?? "")
  );
  const fresh = valid.filter((u) => !existing.has(u));
  if (!fresh.length) {
    return NextResponse.json({ error: "These images are already in this presentation" }, { status: 400 });
  }

  const start = presentation.slides.length;
  const now = new Date();
  for (const [i, imageUrl] of fresh.entries()) {
    presentation.slides.push({ imageUrl, order: start + i + 1, uploadedAt: now });
  }
  if (!presentation.coverImage) presentation.coverImage = fresh[0];
  presentation.updatedBy = { username: employee.username, name: employee.name };
  await presentation.save();

  return NextResponse.json({
    presentation: presentationJson(presentation.toObject() as PresentationLike, employee.employeeId, true),
  });
}
