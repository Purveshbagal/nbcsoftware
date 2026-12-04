import DoctorModel from "@/models/Doctor";

/** Registration numbers compared without spaces, punctuation or leading zeros. */
export function sameRegNo(a: string, b: string) {
  const n = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/^0+/, "");
  return n(a) !== "" && n(a) === n(b);
}

function nameWords(name: string) {
  return name
    .toUpperCase()
    .replace(/^DR\.?\s+/, "")
    .split(/[^A-Z]+/)
    .filter((w) => w.length > 1);
}

/**
 * The same person, written in any order ("NAGDEV VIJAY P" / "Vijay Premchand
 * Nagdev"): at least two words in common, or all of a one-word name.
 */
export function sameDoctorName(a: string, b: string) {
  const wa = new Set(nameWords(a));
  const wb = nameWords(b);
  const shared = wb.filter((w) => wa.has(w)).length;
  return shared >= Math.min(2, wa.size, wb.length) && shared > 0;
}

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * A doctor already in our directory under this registration number *and* one
 * of these names. Different councils reuse the same numbers (an MBBS and a
 * BHMS doctor can both be "56653"), so the number alone is not enough.
 */
export async function findExistingDoctor(regNo: string, names: string[]) {
  const digits = regNo.trim().replace(/^0+/, "");
  if (!digits || !names.length) return null;
  const candidates = await DoctorModel.find({
    registrationNumber: new RegExp(`^\\s*0*${escapeRegex(digits)}\\s*$`, "i"),
    isActive: { $ne: false },
  })
    .select("name uinId approvalStatus")
    .limit(10)
    .lean<{ name?: string; uinId?: string; approvalStatus?: string }[]>();
  const match = candidates.find((d) => names.some((n) => sameDoctorName(d.name ?? "", n)));
  return match
    ? { name: match.name ?? "", uinId: match.uinId ?? "", approvalStatus: match.approvalStatus ?? "" }
    : null;
}
