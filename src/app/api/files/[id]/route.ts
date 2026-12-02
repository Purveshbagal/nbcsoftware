import mongoose from "mongoose";
import { NextResponse } from "next/server";

import { connectToDatabase } from "@/lib/mongodb";
import UploadedFileModel from "@/models/UploadedFile";

/**
 * Serves an uploaded image. Public by design: the ids are unguessable, and the
 * mobile app and the admin page load these as plain image URLs without headers.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  if (!mongoose.isValidObjectId(id)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  await connectToDatabase();
  const file = await UploadedFileModel.findById(id).select("contentType data").lean<{
    contentType: string;
    data: Buffer | mongoose.mongo.Binary;
  }>();
  if (!file) return NextResponse.json({ error: "Not found" }, { status: 404 });

  // `.lean()` hands back the raw BSON Binary, not a Buffer; wrapping that
  // directly in a Uint8Array yields zero bytes, so unwrap it first.
  const bytes = Buffer.isBuffer(file.data) ? file.data : Buffer.from(file.data.buffer);
  if (bytes.length === 0) return NextResponse.json({ error: "Not found" }, { status: 404 });

  return new NextResponse(new Uint8Array(bytes), {
    headers: {
      "Content-Type": file.contentType,
      "Content-Length": String(bytes.length),
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
