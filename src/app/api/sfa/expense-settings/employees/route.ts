import { NextResponse } from "next/server";

import { requireAdmin } from "@/lib/sfa-auth";
import { connectToDatabase } from "@/lib/mongodb";
import EmployeeModel from "@/models/Employee";

/**
 * GET /api/sfa/expense-settings/employees
 * Active employees, for assigning expense routes.
 */
export async function GET(request: Request) {
  const auth = await requireAdmin(request);
  if (auth.error) return auth.error;

  await connectToDatabase();

  const employees = await EmployeeModel.find({ isActive: { $ne: false } })
    .select("name code designation")
    .sort({ name: 1 })
    .lean<{ _id: unknown; name: string; code?: string; designation?: string }[]>();

  return NextResponse.json({
    employees: employees.map((e) => ({
      _id: String(e._id),
      name: e.name,
      code: e.code ?? "",
      designation: e.designation ?? "",
    })),
  });
}
