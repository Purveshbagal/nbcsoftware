import mongoose from "mongoose";
import { NextResponse } from "next/server";

import { requireEmployee } from "@/lib/labs-auth";
import { visibleToEmployee } from "@/lib/labs-presentations";
import PresentationModel from "@/models/Presentation";

type Ctx = { params: Promise<{ id: string; slideId: string }> };

/** Image type from the first bytes (slides are JPEG, PNG or WebP). */
function contentType(bytes: Buffer) {
  if (bytes[0] === 0x89 && bytes[1] === 0x50) return "image/png";
  if (bytes.subarray(0, 4).toString("ascii") === "RIFF" && bytes.subarray(8, 12).toString("ascii") === "WEBP") {
    return "image/webp";
  }
  if (bytes.subarray(0, 3).toString("ascii") === "GIF") return "image/gif";
  return "image/jpeg";
}

/**
 * One slide's picture, for slides stored inside the presentation (base64).
 * Served on its own so the app downloads each picture once and caches it,
 * instead of receiving every slide inline in the presentation JSON. Only the
 * requested slide is read from the database.
 */
export async function GET(request: Request, { params }: Ctx) {
  const auth = await requireEmployee(request);
  if (auth.error) return auth.error;

  const { id, slideId } = await params;
  if (!mongoose.isValidObjectId(id) || !mongoose.isValidObjectId(slideId)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const p = await PresentationModel.findOne(
    { _id: id, ...visibleToEmployee(auth.employee.employeeId) },
    { slides: { $elemMatch: { _id: new mongoose.Types.ObjectId(slideId) } } }
  ).lean<{ slides?: { imageUrl?: string; imageData?: string }[] } | null>();
  const slide = p?.slides?.[0];
  if (!slide) return NextResponse.json({ error: "Not found" }, { status: 404 });

  // A plain URL: send the app there.
  if (slide.imageUrl && !slide.imageUrl.startsWith("data:")) {
    return NextResponse.redirect(new URL(slide.imageUrl, request.url), 302);
  }

  const raw = slide.imageData || slide.imageUrl || "";
  const base64 = raw.startsWith("data:") ? raw.slice(raw.indexOf(",") + 1) : raw;
  const bytes = Buffer.from(base64, "base64");
  if (bytes.length === 0) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const etag = `"${slideId}-${bytes.length}"`;
  if (request.headers.get("if-none-match") === etag) {
    return new NextResponse(null, { status: 304, headers: { ETag: etag } });
  }

  return new NextResponse(new Uint8Array(bytes), {
    headers: {
      "Content-Type": contentType(bytes),
      "Content-Length": String(bytes.length),
      // A slide's picture never changes under the same id (editing makes a
      // new slide), so the phone may keep it.
      "Cache-Control": "private, max-age=31536000, immutable",
      ETag: etag,
    },
  });
}
