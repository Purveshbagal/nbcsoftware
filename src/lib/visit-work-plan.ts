import mongoose from "mongoose";

import { istDateKey } from "@/lib/labs-auth";
import ExpenseModel from "@/models/Expense";

export const WORK_PLAN_LABELS: Record<string, string> = {
  headquarter: "Headquarter",
  "in-city": "Ex Station",
  outstation: "Outstation",
};

export type DayWorkPlan = {
  label: string;
  fromTaluka?: string;
  toTaluka?: string;
  travelMode?: string;
};

/**
 * The work plan (Headquarter / Ex Station / Outstation) is chosen at punch-in
 * and saved on that day's expense, not on the visit. This looks it up for a
 * set of visits, keyed by `${employeeId}|${YYYY-MM-DD}`.
 */
export async function loadWorkPlans(visits: { employeeId?: unknown; visitDate?: string | null }[]) {
  const employeeIds = [...new Set(visits.map((v) => (v.employeeId ? String(v.employeeId) : "")).filter(Boolean))].filter(
    (id) => mongoose.isValidObjectId(id)
  );
  const plans = new Map<string, DayWorkPlan>();
  if (employeeIds.length === 0) return plans;

  const expenses = await ExpenseModel.find({ employeeId: { $in: employeeIds } })
    .select("employeeId expenseDate workPlan fromTaluka toTaluka travelMode")
    .lean<{ employeeId: unknown; expenseDate: Date; workPlan: string; fromTaluka?: string; toTaluka?: string; travelMode?: string }[]>();

  for (const e of expenses) {
    plans.set(`${String(e.employeeId)}|${istDateKey(new Date(e.expenseDate))}`, {
      label: WORK_PLAN_LABELS[e.workPlan] ?? e.workPlan,
      fromTaluka: e.fromTaluka,
      toTaluka: e.toTaluka,
      travelMode: e.travelMode,
    });
  }
  return plans;
}

export function workPlanFor(plans: Map<string, DayWorkPlan>, visit: { employeeId?: unknown; visitDate?: string | null }) {
  if (!visit.employeeId || !visit.visitDate) return undefined;
  return plans.get(`${String(visit.employeeId)}|${visit.visitDate}`);
}
