import DoctorModel from "@/models/Doctor";

/** The 10-digit Indian mobile number in [value] (drops +91, 0, spaces, dashes), or null. */
export function mobileDigits(value: unknown): string | null {
  let digits = String(value ?? "").replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  return digits.length === 10 ? digits : null;
}

/**
 * A doctor — any doctor in the system, whoever added them — whose contact
 * number is [mobile], however it was typed (`+91 98765 43210`,
 * `098765-43210`, …). Null when the number is free.
 */
export async function doctorWithMobile(mobile: string, exceptId?: string) {
  const digits = mobileDigits(mobile);
  if (!digits) return null;
  // The ten digits in order, anything but digits allowed between them, and
  // only a country code / leading zero allowed before.
  const pattern = `^\\D*(\\+?\\D*9\\D*1|0)?\\D*${digits.split("").join("\\D*")}\\D*$`;
  return DoctorModel.findOne({
    contactNo: { $regex: pattern },
    ...(exceptId ? { _id: { $ne: exceptId } } : {}),
  })
    .select("name prefix uinId")
    .lean<{ name?: string; prefix?: string; uinId?: string } | null>();
}

export function mobileTakenMessage(doctor: { name?: string; prefix?: string }) {
  const name = [doctor.prefix || "Dr", doctor.name].filter(Boolean).join(" ");
  return `This mobile number already exists (${name}). A doctor cannot be added twice with the same number.`;
}
