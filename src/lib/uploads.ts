import { connectToDatabase } from "@/lib/mongodb";
import UploadedFileModel from "@/models/UploadedFile";

const IMAGE_TYPES: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

export class UploadError extends Error {}

/**
 * The image's MIME type, or null when it is not a JPEG, PNG or WebP. Gallery
 * pickers sometimes send application/octet-stream, so the file extension is
 * the fallback.
 */
export function imageContentType(file: File) {
  const declared = file.type === "image/jpg" ? "image/jpeg" : file.type;
  if (declared && Object.values(IMAGE_TYPES).includes(declared)) return declared;
  if (declared && declared !== "application/octet-stream") return null;
  return IMAGE_TYPES[file.name.split(".").pop()?.toLowerCase() ?? ""] ?? null;
}

/** Validates and stores an uploaded image; returns the URL that serves it. */
export async function saveImage(file: File, maxBytes: number, prefix: string) {
  const contentType = imageContentType(file);
  if (!contentType) {
    throw new UploadError("Invalid file type. Only JPEG, PNG, and WebP are allowed");
  }
  if (file.size > maxBytes) {
    throw new UploadError(`File size too large. Maximum ${maxBytes / (1024 * 1024)}MB allowed`);
  }

  await connectToDatabase();
  const doc = await UploadedFileModel.create({
    filename: `${prefix}_${Date.now()}`,
    contentType,
    size: file.size,
    data: Buffer.from(await file.arrayBuffer()),
  });
  return `/api/files/${doc._id.toString()}`;
}
