import { istDateKey } from "@/lib/labs-auth";
import VisitModel from "@/models/Visit";

export type DoctorAssignment = {
  _id: unknown;
  name?: string;
  assignedEmployees?: string[] | null;
};

const norm = (names?: string[] | null) =>
  (names ?? []).map((n) => String(n).trim()).filter(Boolean);

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * After the admin changes a doctor's assigned employees: visits to this
 * doctor that other employees had planned for today or later, and not yet
 * started (still "planned"), are removed — the doctor is no longer theirs.
 * Visits already checked in to or done stay, as history.
 *
 * Clearing the assignment removes nothing: the doctor goes back to the zone.
 */
export async function removePlansOfUnassignedEmployees(before: DoctorAssignment, after: DoctorAssignment) {
  const now = norm(after.assignedEmployees);
  if (!now.length) return 0;
  const was = norm(before.assignedEmployees);
  if (was.length === now.length && was.every((n) => now.some((m) => m.toLowerCase() === n.toLowerCase()))) {
    return 0; // Unchanged.
  }

  const name = String(after.name ?? before.name ?? "").trim();
  const sameDoctor: Record<string, unknown>[] = [{ doctorId: after._id }];
  if (name) sameDoctor.push({ doctorId: { $exists: false }, doctor: new RegExp(`^\\s*${escapeRegex(name)}\\s*$`, "i") });

  const result = await VisitModel.deleteMany({
    visitType: "doctor",
    status: "planned",
    checkInAt: { $exists: false },
    plannedDate: { $gte: istDateKey(new Date()) },
    employeeName: { $nin: now.map((n) => new RegExp(`^\\s*${escapeRegex(n)}\\s*$`, "i")) },
    $or: sameDoctor,
  });
  return result.deletedCount ?? 0;
}
