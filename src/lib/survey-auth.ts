import bcrypt from "bcryptjs";
import { isValidObjectId } from "mongoose";

import { getSessionFromRequest, verifySessionToken, type SessionPayload } from "@/lib/auth";
import { connectToDatabase } from "@/lib/mongodb";
import EmployeeModel from "@/models/Employee";
import UserModel from "@/models/User";

/**
 * Sign-in for the Survey app. Field staff use the login ID and password of
 * their Racer app; there are no separate Survey accounts. Signing in here does
 * not touch the Racer app's one-device lock, so both apps work side by side.
 */

type EmployeeLogin = {
  _id: { toString(): string };
  name: string;
  contactNo?: string;
  appUsername?: string;
  appPasswordHash?: string;
  isActive?: boolean;
  appAccessEnabled?: boolean;
};

export type SurveyLogin = SessionPayload & { mobileNumber?: string; enabled: boolean };

/** The account these credentials belong to, or null when they are wrong. */
export async function findSurveyLogin(username: string, password: string): Promise<SurveyLogin | null> {
  await connectToDatabase();

  const employee = await EmployeeModel.findOne({ appUsername: username })
    .select("+appPasswordHash name contactNo appUsername isActive appAccessEnabled")
    .lean<EmployeeLogin | null>();
  if (employee?.appPasswordHash && (await bcrypt.compare(password, employee.appPasswordHash))) {
    return {
      userId: employee._id.toString(),
      username: employee.appUsername ?? username,
      name: employee.name,
      role: "field",
      mobileNumber: employee.contactNo,
      enabled: employee.isActive !== false && Boolean(employee.appAccessEnabled),
    };
  }

  // Administrators can open the app with their own account.
  const admin = await UserModel.findOne({ username, role: { $ne: "field" } });
  if (admin && (await bcrypt.compare(password, admin.password))) {
    return {
      userId: admin._id.toString(),
      username: admin.username,
      name: admin.name,
      role: "admin",
      mobileNumber: admin.mobileNumber ?? undefined,
      enabled: admin.isActive !== false,
    };
  }
  return null;
}

/**
 * The admin or employee behind a Survey request. The employee is re-read every
 * time, so switching off their app access signs them out of Survey as well.
 */
export async function getSurveySession(request: Request): Promise<SessionPayload | null> {
  const admin = await getSessionFromRequest(request);
  if (admin) return admin;

  const header = request.headers.get("authorization");
  if (!header?.startsWith("Bearer ")) return null;
  const payload = await verifySessionToken(header.slice("Bearer ".length));
  if (payload?.role !== "field" || !isValidObjectId(payload.userId)) return null;

  await connectToDatabase();
  const employee = await EmployeeModel.findById(payload.userId)
    .select("name appUsername isActive appAccessEnabled")
    .lean<EmployeeLogin | null>();
  if (!employee?.appUsername || employee.isActive === false || !employee.appAccessEnabled) return null;

  return { ...payload, username: employee.appUsername, name: employee.name };
}
