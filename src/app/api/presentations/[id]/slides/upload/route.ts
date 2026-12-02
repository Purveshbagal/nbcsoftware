import mongoose from "mongoose";
import { NextResponse } from "next/server";

import { getSessionFromRequest } from "@/lib/auth";
import { connectToDatabase } from "@/lib/mongodb";
import { storeImage } from "@/lib/object-storage";
import { UploadError } from "@/lib/uploads";
import PresentationModel from "@/models/Presentation";

const MAX_SLIDE_BYTES = 10 * 1024 * 1024;

/** POST - upload images (form field `images`) from the computer as new slides. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSessionFromRequest(request);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  if (!mongoose.isValidObjectId(id)) {
    return NextResponse.json({ error: "Presentation not found" }, { status: 404 });
  }

  const formData = await request.formData().catch(() => null);
  const files = (formData?.getAll("images") ?? []).filter((f): f is File => f instanceof File);
  if (files.length === 0) return NextResponse.json({ error: "No images provided" }, { status: 400 });

  await connectToDatabase();
  const presentation = await PresentationModel.findById(id);
  if (!presentation) return NextResponse.json({ error: "Presentation not found" }, { status: 404 });

  let urls: string[];
  try {
    urls = [];
    for (const file of files) urls.push(await storeImage(file, MAX_SLIDE_BYTES, "slides"));
  } catch (error) {
    const status = error instanceof UploadError ? 400 : 500;
    return NextResponse.json({ error: error instanceof Error ? error.message : "Upload failed" }, { status });
  }

  const start = presentation.slides?.length ?? 0;
  const now = new Date();
  urls.forEach((imageUrl, i) => presentation.slides.push({ imageUrl, order: start + i + 1, uploadedAt: now }));
  if (!presentation.coverImage) presentation.coverImage = urls[0];
  presentation.updatedBy = { username: session.username, name: session.name };
  await presentation.save();

  return NextResponse.json({ slides: presentation.slides });
}
