import { isValidObjectId } from "mongoose";
import { NextResponse } from "next/server";

import { connectToDatabase } from "@/lib/mongodb";
import { readJsonBody } from "@/lib/read-json";
import { requireAdmin } from "@/lib/sfa-auth";
import EmployeeModel from "@/models/Employee";

const MAX_LIMIT = 1_000_000_000;

/**
 * Change an employee's Survey payment limit. Body: `{ kind, amount }` where
 * `raise` adds the amount to the limit and `set` replaces the limit with it
 * (0 removes the limit).
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireAdmin(request);
  if (auth.error) return auth.error;

  const { id } = await params;
  if (!isValidObjectId(id)) {
    return NextResponse.json({ error: "Employee not found" }, { status: 404 });
  }

  const body = await readJsonBody(request);
  const kind = body?.kind;
  if (kind !== "raise" && kind !== "set") {
    return NextResponse.json({ error: "kind must be 'raise' or 'set'" }, { status: 400 });
  }
  const amount = body?.amount;
  if (
    typeof amount !== "number" ||
    !Number.isFinite(amount) ||
    amount > MAX_LIMIT ||
    (kind === "raise" ? amount <= 0 : amount < 0)
  ) {
    return NextResponse.json({ error: "Enter a valid amount" }, { status: 400 });
  }

  await connectToDatabase();
  const by = { username: auth.session.username, name: auth.session.name };
  const employee = await EmployeeModel.findByIdAndUpdate(
    id,
    {
      ...(kind === "raise"
        ? { $inc: { "surveyLimit.totalLimit": amount } }
        : { $set: { "surveyLimit.totalLimit": amount } }),
      $push: { "surveyLimit.history": { kind, amount, at: new Date(), by } },
    },
    { new: true, projection: { surveyLimit: 1 } }
  ).lean<{ surveyLimit?: { totalLimit?: number } } | null>();
  if (!employee) {
    return NextResponse.json({ error: "Employee not found" }, { status: 404 });
  }
  return NextResponse.json({ totalLimit: employee.surveyLimit?.totalLimit ?? 0 });
}
