import mongoose, { Schema, type InferSchemaType } from "mongoose";

/**
 * E-detailing material. The binary itself lives wherever `url` points; this
 * records what it is and who may show it.
 */
const mediaAssetSchema = new Schema(
  {
    kind: { type: String, enum: ["presentation", "media"], default: "media" },
    title: { type: String, required: true, trim: true },
    description: { type: String, trim: true },
    url: { type: String, trim: true },
    fileType: { type: String, trim: true },
    division: { type: String, trim: true },
    campaign: { type: String, trim: true },
    isActive: { type: Boolean, default: true },
    /** Images uploaded under this title; presentation slides are picked from these. */
    images: [
      {
        url: { type: String, required: true },
        name: { type: String, trim: true },
        uploadedAt: { type: Date, default: Date.now },
      },
    ],
    createdBy: { username: String, name: String },
  },
  { timestamps: true }
);

export type MediaAsset = InferSchemaType<typeof mediaAssetSchema>;

// In development a hot reload keeps the previously compiled model, whose schema
// may predate newer fields (e.g. `images`), and Mongoose silently drops writes to
// fields it does not know. Replace a stale cached model instead of reusing it.
if (mongoose.models.MediaAsset && !mongoose.models.MediaAsset.schema.path("images")) {
  mongoose.deleteModel("MediaAsset");
}

export default mongoose.models.MediaAsset ||
  mongoose.model("MediaAsset", mediaAssetSchema);
