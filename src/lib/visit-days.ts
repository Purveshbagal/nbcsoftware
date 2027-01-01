import VisitModel from "@/models/Visit";

/**
 * The calendar day (YYYY-MM-DD) of a stored date: older builds saved an ISO
 * timestamp, newer ones save YYYY-MM-DD.
 */
export function dateKey(value: unknown) {
  return String(value ?? "").slice(0, 10);
}

/** A planned date sent by the app: `YYYY-MM-DD`, or an ISO time read in IST. */
export function plannedDayKey(value: unknown, istDateKey: (d: Date) => string): string | null {
  const text = String(value ?? "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? null : istDateKey(date);
}

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * The doctors this employee already has a visit with on [day] — planned for
 * that day, or (visits logged without planning) visited that day. Any status
 * counts: a doctor is visited at most once a day.
 * Returns doctor ids and lower-cased names (older visits have only a name).
 */
export async function doctorsVisitedOn(employeeName: string, day: string) {
  const rows = await VisitModel.find({
    employeeName,
    visitType: "doctor",
    $or: [
      { plannedDate: { $regex: `^${escapeRegex(day)}` } },
      { plannedDate: { $in: ["", null] }, visitDate: day },
    ],
  })
    .select("doctor doctorId plannedDate visitDate")
    .lean<{ doctor?: string; doctorId?: unknown }[]>();
  return {
    ids: new Set(rows.map((r) => (r.doctorId ? String(r.doctorId) : "")).filter(Boolean)),
    names: new Set(rows.map((r) => (r.doctor ?? "").trim().toLowerCase()).filter(Boolean)),
  };
}
