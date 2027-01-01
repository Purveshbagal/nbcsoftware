import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { isValidObjectId } from "mongoose";

import { connectToDatabase } from "@/lib/mongodb";
import { readJsonBody } from "@/lib/read-json";
import { requireAdmin } from "@/lib/sfa-crud";
import DoctorModel from "@/models/Doctor";
import DoctorExpenseModel from "@/models/DoctorExpense";
import EmployeeModel from "@/models/Employee";
import PaymentModel from "@/models/Payment";

const USERNAME_PATTERN = /^[a-z0-9._-]{3,40}$/;

/**
 * Set an employee's NBC Labs app login.
 * Body: `{ username?, password?, enabled?, loginLocked? }`.
 *
 * `loginLocked: false` unlocks sign-in: the employee may then sign in to the
 * app once, after which it locks itself again.
 * A password is required the first time a login is created; afterwards it is
 * only changed when sent.
 */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin(request);
  if (auth.error) return auth.error;

  const { id } = await params;
  if (!isValidObjectId(id)) {
    return NextResponse.json({ error: "Employee not found" }, { status: 404 });
  }

  const body = await readJsonBody(request);
  if (!body) {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  await connectToDatabase();
  const employee = await EmployeeModel.findById(id).select("+appPasswordHash");
  if (!employee) {
    return NextResponse.json({ error: "Employee not found" }, { status: 404 });
  }

  const previousUsername = employee.appUsername;
  if ("username" in body) {
    const username = String(body.username ?? "").toLowerCase().trim();
    if (!USERNAME_PATTERN.test(username)) {
      return NextResponse.json(
        { error: "Login ID must be 3–40 characters: letters, numbers, dot, dash or underscore" },
        { status: 400 }
      );
    }
    const taken = await EmployeeModel.exists({ appUsername: username, _id: { $ne: employee._id } });
    if (taken) {
      return NextResponse.json({ error: `Login ID "${username}" is already in use` }, { status: 409 });
    }
    employee.appUsername = username;
  }

  const password = String(body.password ?? "");
  if (password) {
    if (password.length < 6) {
      return NextResponse.json({ error: "Password must be at least 6 characters" }, { status: 400 });
    }
    employee.appPasswordHash = await bcrypt.hash(password, 10);
  }

  if ("enabled" in body) employee.appAccessEnabled = Boolean(body.enabled);

  if ("loginLocked" in body) {
    employee.appLoginLocked = Boolean(body.loginLocked);
    if (employee.appLoginLocked) employee.appLoginLockedAt = new Date();
  }

  if (employee.appAccessEnabled && (!employee.appUsername || !employee.appPasswordHash)) {
    return NextResponse.json(
      { error: "Set a login ID and password before switching app access on" },
      { status: 400 }
    );
  }

  await employee.save();

  // Doctors and payments belong to the employee through their login ID, so a
  // changed ID has to be carried over or they would lose sight of them.
  if (previousUsername && employee.appUsername && previousUsername !== employee.appUsername) {
    const username = employee.appUsername;
    await Promise.all([
      DoctorModel.updateMany({ "createdBy.username": previousUsername }, { "createdBy.username": username }),
      PaymentModel.updateMany({ "requestedBy.username": previousUsername }, { "requestedBy.username": username }),
      DoctorExpenseModel.updateMany({ "requestedBy.username": previousUsername }, { "requestedBy.username": username }),
    ]);
  }

  return NextResponse.json({
    item: {
      _id: employee._id.toString(),
      appUsername: employee.appUsername ?? "",
      appAccessEnabled: employee.appAccessEnabled,
      hasPassword: Boolean(employee.appPasswordHash),
      appLoginLocked: Boolean(employee.appLoginLocked),
    },
  });
}
