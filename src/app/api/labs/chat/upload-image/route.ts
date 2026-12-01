import { NextRequest, NextResponse } from "next/server";
import { requireEmployee } from "@/lib/labs-auth";
import { saveImage, UploadError } from "@/lib/uploads";

// POST /api/labs/chat/upload-image - Upload chat image
export async function POST(request: NextRequest) {
  const auth = await requireEmployee(request);
  if (auth.error) return auth.error;

  try {
    const formData = await request.formData();
    const file = formData.get("image") as File | null;

    if (!file) {
      return NextResponse.json({ error: "No image file provided" }, { status: 400 });
    }

    const imageUrl = await saveImage(file, 5 * 1024 * 1024, "chat");

    return NextResponse.json({
      message: "Image uploaded successfully",
      imageUrl,
    });
  } catch (error: unknown) {
    if (error instanceof UploadError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error("Failed to upload image:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to upload image" },
      { status: 500 }
    );
  }
}
