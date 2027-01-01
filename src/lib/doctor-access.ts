/**
 * Which employee works with which doctor, in the Racer and Survey apps.
 *
 * The admin sets a doctor's "Assigned Employee" (`assignedEmployees`, employee
 * names). When it is set, ONLY those employees see the doctor: in the Racer
 * directory, Plan Visit, New Visit and check-in, and in the Survey app.
 * Reassigning a doctor moves it: the new employee gets it, the old one loses
 * it everywhere.
 *
 * A doctor nobody is assigned to keeps the older rules: in Racer, everyone in
 * the doctor's zone; in Survey, the employee who added it.
 */

/** No employee assigned: the list is missing, empty, or holds only blanks. */
export const UNASSIGNED = {
  assignedEmployees: { $not: { $elemMatch: { $regex: /\S/ } } },
};

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Matches the employee's name in `assignedEmployees`, ignoring case and stray spaces. */
export function assignedTo(employeeName: string) {
  return { assignedEmployees: new RegExp(`^\\s*${escapeRegex(employeeName.trim())}\\s*$`, "i") };
}

/** Racer: the doctors this employee may see and visit. */
export function racerDoctorScope(employee: { name: string; zone?: string }) {
  const scope: Record<string, unknown>[] = [assignedTo(employee.name)];
  if (employee.zone) scope.push({ $and: [UNASSIGNED, { zone: employee.zone }] });
  return { $or: scope };
}

/**
 * Racer, on an admin-assigned outstation route: every doctor in the
 * destination taluka except those assigned to someone else.
 */
export function racerRouteDoctorScope(employee: { name: string }) {
  return { $or: [assignedTo(employee.name), UNASSIGNED] };
}

/** Survey: the doctors this field employee may see and request payments for. */
export function surveyDoctorScope(session: { name: string; username: string }) {
  return {
    $or: [assignedTo(session.name), { $and: [UNASSIGNED, { "createdBy.username": session.username }] }],
  };
}

/** True when the doctor is assigned to employees and [employeeName] is not one of them. */
export function assignedElsewhere(doctor: { assignedEmployees?: string[] | null }, employeeName: string) {
  const list = (doctor.assignedEmployees ?? []).map((n) => String(n).trim().toLowerCase()).filter(Boolean);
  return list.length > 0 && !list.includes(employeeName.trim().toLowerCase());
}

export const NOT_YOUR_DOCTOR = "This doctor is assigned to another employee. Ask the office if you need to visit them.";
