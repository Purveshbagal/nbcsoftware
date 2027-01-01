import PaymentModel from "@/models/Payment";
import PaymentClaimModel from "@/models/PaymentClaim";

/** Days before the same product can be requested for the same doctor again. */
export const REPEAT_DAYS = 90;

const DAY_MS = 24 * 60 * 60 * 1000;
const CLAIM_MS = 30 * 1000;

function formatDate(date: Date) {
  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
}

/**
 * Why this product cannot be requested for this doctor yet, or null when it
 * can. Rejected requests do not count, whoever sent the earlier one does not
 * matter. `exceptId` leaves out the request being edited.
 */
export async function repeatRequestError(
  doctorId: string,
  productId: string,
  exceptId?: string
): Promise<string | null> {
  const earlier = await PaymentModel.findOne({
    doctorId,
    productId,
    status: { $ne: "rejected" },
    createdAt: { $gt: new Date(Date.now() - REPEAT_DAYS * DAY_MS) },
    ...(exceptId ? { _id: { $ne: exceptId } } : {}),
  })
    .select("doctorName productName createdAt")
    .sort({ createdAt: -1 })
    .lean<{ doctorName: string; productName: string; createdAt: Date } | null>();
  if (!earlier) return null;

  const next = new Date(earlier.createdAt.getTime() + REPEAT_DAYS * DAY_MS);
  return `${earlier.productName} was already requested for ${earlier.doctorName} on ${formatDate(earlier.createdAt)}. It can be requested again after ${REPEAT_DAYS} days, from ${formatDate(next)}.`;
}

/**
 * Runs `save` while no other request for the same doctor and product is being
 * saved. Returns null when one is.
 */
export async function withPaymentClaim<T>(
  doctorId: string,
  productId: string,
  save: () => Promise<T>
): Promise<T | null> {
  const _id = `${doctorId}|${productId}`;
  const at = new Date();
  try {
    // A claim left behind by a crash expires; a live one makes the upsert
    // collide on `_id`.
    await PaymentClaimModel.updateOne(
      { _id, at: { $lt: new Date(at.getTime() - CLAIM_MS) } },
      { $set: { at } },
      { upsert: true }
    );
  } catch (error) {
    if ((error as { code?: number }).code === 11000) return null;
    throw error;
  }
  try {
    return await save();
  } finally {
    await PaymentClaimModel.deleteOne({ _id, at });
  }
}
