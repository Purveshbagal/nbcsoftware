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
    data: Buffer;
  }>();
  if (!file) return NextResponse.json({ error: "Not found" }, { status: 404 });

  return new NextResponse(new Uint8Array(file.data), {
    headers: {
      "Content-Type": file.contentType,
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
