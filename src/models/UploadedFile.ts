import mongoose, { Schema, type InferSchemaType } from "mongoose";

/**
 * Uploaded images (chat photos, profile pictures). They live in the database
 * rather than in `public/`, because the production server only serves files
 * that existed at build time and a redeploy would wipe them anyway.
 */
const uploadedFileSchema = new Schema(
  {
    filename: { type: String, required: true, trim: true },
    contentType: { type: String, required: true },
    size: { type: Number, required: true },
    data: { type: Buffer, required: true },
  },
  { timestamps: true }
);

export type UploadedFile = InferSchemaType<typeof uploadedFileSchema>;

export default mongoose.models.UploadedFile ||
  mongoose.model("UploadedFile", uploadedFileSchema);
