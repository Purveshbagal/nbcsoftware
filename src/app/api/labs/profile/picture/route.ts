import { NextRequest, NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/mongodb";
import { requireEmployee } from "@/lib/labs-auth";
import { saveImage, UploadError } from "@/lib/uploads";
import EmployeeModel from "@/models/Employee";

// POST /api/labs/profile/picture - Upload profile picture
export async function POST(request: NextRequest) {
  const auth = await requireEmployee(request);
  if (auth.error) return auth.error;

  try {
    await connectToDatabase();

    const formData = await request.formData();
    const file = formData.get("image") as File;

    if (!file) {
      return NextResponse.json({ error: "No image file provided" }, { status: 400 });
    }

    const imageUrl = await saveImage(
      file,
      2 * 1024 * 1024,
      `profile_${auth.employee._id.toString()}`
    );

    // Update employee profile picture
    await EmployeeModel.findByIdAndUpdate(auth.employee._id, {
      profilePicture: imageUrl,
    });

    return NextResponse.json({
      message: "Profile picture updated successfully",
      profilePicture: imageUrl,
    });
  } catch (error: any) {
    if (error instanceof UploadError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error("Failed to upload profile picture:", error);
    return NextResponse.json({ error: error.message || "Failed to upload profile picture" }, { status: 500 });
  }
}

// DELETE /api/labs/profile/picture - Remove profile picture
export async function DELETE(request: NextRequest) {
  const auth = await requireEmployee(request);
  if (auth.error) return auth.error;

  try {
    await connectToDatabase();

    await EmployeeModel.findByIdAndUpdate(auth.employee._id, {
      profilePicture: "",
    });

    return NextResponse.json({
      message: "Profile picture removed successfully",
    });
  } catch (error: any) {
    console.error("Failed to remove profile picture:", error);
    return NextResponse.json({ error: error.message || "Failed to remove profile picture" }, { status: 500 });
  }
}
