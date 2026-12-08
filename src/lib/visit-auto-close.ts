import { istDateKey } from "@/lib/labs-auth";
import { connectToDatabase } from "@/lib/mongodb";
import VisitModel from "@/models/Visit";

/**
 * Planned / open visits whose day is over (India time) are closed as
 * "skipped" at midnight. The employee then gives the reason from the app.
 *
 * Dates are stored as `YYYY-MM-DD` (older builds: an ISO timestamp), so a
 * plain string compare with today's key finds every earlier day.
 * `filter` narrows the sweep, e.g. to one employee.
 */
export async function autoCloseMissedVisits(filter: Record<string, unknown> = {}) {
  const today = istDateKey(new Date());
  await connectToDatabase();
  const result = await VisitModel.updateMany(
    {
      ...filter,
      status: { $in: ["planned", "open"] },
      $or: [
        { plannedDate: { $gt: "", $lt: today } },
        { plannedDate: { $in: [null, ""] }, visitDate: { $gt: "", $lt: today } },
      ],
    },
    { $set: { status: "skipped", autoClosed: true, autoClosedAt: new Date() } }
  );
  return result.modifiedCount;
}

const TICK_MS = 5 * 60_000;

/**
 * Runs the sweep every few minutes on the production server, so visits close
 * within minutes of midnight even when nobody opens the app. The app and the
 * admin pages also sweep before they list visits.
 */
export function startVisitAutoClose() {
  const g = globalThis as { __visitAutoCloseStarted?: boolean };
  if (g.__visitAutoCloseStarted) return;
  g.__visitAutoCloseStarted = true;
  const run = async () => {
    try {
      const closed = await autoCloseMissedVisits();
      if (closed) console.log(`[visit-auto-close] closed ${closed} missed visit(s)`);
    } catch (error) {
      console.error("[visit-auto-close] failed", error);
    }
  };
  setInterval(run, TICK_MS).unref?.();
  void run();
}
