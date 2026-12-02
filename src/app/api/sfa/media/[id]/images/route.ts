import mongoose from "mongoose";
import { NextResponse } from "next/server";

import { connectToDatabase } from "@/lib/mongodb";
import { requireAdmin } from "@/lib/sfa-auth";
import { storeImage } from "@/lib/object-storage";
import { UploadError } from "@/lib/uploads";
import MediaAssetModel from "@/models/MediaAsset";

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

/** POST - upload one or more images (form field `images`) into a gallery title. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAdmin(request);
  if (auth.error) return auth.error;

  const { id } = await params;
  if (!mongoose.isValidObjectId(id)) {
    return NextResponse.json({ error: "Item not found" }, { status: 404 });
  }

  const formData = await request.formData().catch(() => null);
  const files = (formData?.getAll("images") ?? []).filter((f): f is File => f instanceof File);
  if (files.length === 0) {
    return NextResponse.json({ error: "No images provided" }, { status: 400 });
  }

  await connectToDatabase();
  if (!(await MediaAssetModel.exists({ _id: id }))) {
    return NextResponse.json({ error: "Item not found" }, { status: 404 });
  }

  try {
    const added = [];
    for (const file of files) {
      added.push({ url: await storeImage(file, MAX_IMAGE_BYTES, "media"), name: file.name, uploadedAt: new Date() });
    }
    const item = await MediaAssetModel.findByIdAndUpdate(
      id,
      { $push: { images: { $each: added } } },
      { returnDocument: "after" }
    ).lean();
    return NextResponse.json({ item });
  } catch (error) {
    if (error instanceof UploadError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error("Failed to upload media images:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to upload images" },
      { status: 500 }
    );
  }
}

/**
 * DELETE ?imageId= - remove an image from the title. The stored file is kept,
 * because slides already added to presentations may still point at it.
 */
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAdmin(request);
  if (auth.error) return auth.error;

  const { id } = await params;
  const imageId = new URL(request.url).searchParams.get("imageId");
  if (!mongoose.isValidObjectId(id) || !imageId || !mongoose.isValidObjectId(imageId)) {
    return NextResponse.json({ error: "Image not found" }, { status: 404 });
  }

  await connectToDatabase();
  const item = await MediaAssetModel.findByIdAndUpdate(
    id,
    { $pull: { images: { _id: imageId } } },
    { returnDocument: "after" }
  ).lean();
  if (!item) return NextResponse.json({ error: "Item not found" }, { status: 404 });

  return NextResponse.json({ item });
}
