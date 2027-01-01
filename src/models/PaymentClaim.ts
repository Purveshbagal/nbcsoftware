import mongoose, { Schema } from "mongoose";

/**
 * Held for a moment while a payment request is checked and saved, so the same
 * doctor and product sent twice at once cannot both get through.
 */
const paymentClaimSchema = new Schema({
  _id: { type: String, required: true },
  at: { type: Date, required: true },
});

export default mongoose.models.PaymentClaim || mongoose.model("PaymentClaim", paymentClaimSchema);
