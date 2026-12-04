import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

/**
 * Maharashtra Council of Homoeopathy — registered practitioners (BHMS),
 * imported from the council's list with `npm run import:homoeopathy`. Used to
 * fill in the Add Doctor form in the app from a registration number; the
 * council has no online search.
 */
const homoeopathyRegisterSchema = new Schema(
  {
    /** As printed, digits only (e.g. "74165"). */
    registrationNumber: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    /** YYYY-MM-DD, when the list gives one. */
    validUntil: { type: String, trim: true },
    address: { type: String, trim: true },
  },
  { collection: "homoeopathy_register", versionKey: false }
);

homoeopathyRegisterSchema.index({ registrationNumber: 1 });

export type HomoeopathyRegisterEntry = InferSchemaType<typeof homoeopathyRegisterSchema>;

const HomoeopathyRegisterModel: Model<HomoeopathyRegisterEntry> =
  (mongoose.models.HomoeopathyRegister as Model<HomoeopathyRegisterEntry>) ??
  mongoose.model<HomoeopathyRegisterEntry>("HomoeopathyRegister", homoeopathyRegisterSchema);

export default HomoeopathyRegisterModel;
