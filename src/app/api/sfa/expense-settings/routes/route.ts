import mongoose from "mongoose";
import { NextResponse } from "next/server";

import { requireAdmin } from "@/lib/sfa-auth";
import { connectToDatabase } from "@/lib/mongodb";
import { readJsonBody } from "@/lib/read-json";
import EmployeeModel from "@/models/Employee";
import ExpenseRouteModel from "@/models/ExpenseRoute";
import MasterItemModel from "@/models/MasterItem";

type RouteLean = {
  _id: unknown;
  employeeId?: unknown;
  employeeName?: string;
  employeeCode?: string;
  fromTaluka: string;
  fromDistrict?: string;
  toTaluka: string;
  toDistrict?: string;
  distanceKm: number;
  createdAt?: Date;
};

function toJson(r: RouteLean) {
  return {
    _id: String(r._id),
    employeeId: r.employeeId ? String(r.employeeId) : "",
    employeeName: r.employeeName ?? "",
    employeeCode: r.employeeCode ?? "",
    fromTaluka: r.fromTaluka,
    fromDistrict: r.fromDistrict ?? "",
    toTaluka: r.toTaluka,
    toDistrict: r.toDistrict ?? "",
    distanceKm: r.distanceKm,
    createdAt: r.createdAt,
  };
}

/**
 * GET /api/sfa/expense-settings/routes[?employeeId=…]
 * All expense routes, or only one employee's.
 */
export async function GET(request: Request) {
  const auth = await requireAdmin(request);
  if (auth.error) return auth.error;

  await connectToDatabase();

  const employeeId = new URL(request.url).searchParams.get("employeeId") ?? "";
  const filter: Record<string, unknown> = { isActive: true };
  if (employeeId) {
    if (!mongoose.isValidObjectId(employeeId)) return NextResponse.json({ routes: [] });
    filter.employeeId = employeeId;
  }

  const routes = await ExpenseRouteModel.find(filter)
    .sort({ employeeName: 1, fromTaluka: 1, toTaluka: 1 })
    .lean<RouteLean[]>();

  return NextResponse.json({ routes: routes.map(toJson) });
}

/**
 * POST /api/sfa/expense-settings/routes
 * Create an expense route for one employee.
 */
export async function POST(request: Request) {
  const auth = await requireAdmin(request);
  if (auth.error) return auth.error;

  const body = await readJsonBody(request);
  if (!body) {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const employeeId = String(body.employeeId ?? "").trim();
  const fromTaluka = String(body.fromTaluka ?? "").trim();
  const toTaluka = String(body.toTaluka ?? "").trim();
  const distanceKm = Number(body.distanceKm);

  if (!employeeId || !mongoose.isValidObjectId(employeeId)) {
    return NextResponse.json({ error: "Select an employee" }, { status: 400 });
  }
  if (!fromTaluka || !toTaluka) {
    return NextResponse.json({ error: "From and To talukas are required" }, { status: 400 });
  }
  if (fromTaluka === toTaluka) {
    return NextResponse.json({ error: "From and To talukas cannot be the same" }, { status: 400 });
  }
  if (!Number.isFinite(distanceKm) || distanceKm <= 0) {
    return NextResponse.json({ error: "Valid distance is required" }, { status: 400 });
  }

  await connectToDatabase();

  const [employee, fromTalukaData, toTalukaData] = await Promise.all([
    EmployeeModel.findById(employeeId)
      .select("name code isActive")
      .lean<{ _id: unknown; name: string; code?: string; isActive?: boolean } | null>(),
    MasterItemModel.findOne({ type: "taluka", name: fromTaluka }).lean<{ parent?: string } | null>(),
    MasterItemModel.findOne({ type: "taluka", name: toTaluka }).lean<{ parent?: string } | null>(),
  ]);

  if (!employee || employee.isActive === false) {
    return NextResponse.json({ error: "Employee not found" }, { status: 400 });
  }
  if (!fromTalukaData || !toTalukaData) {
    return NextResponse.json({ error: "Invalid taluka selected" }, { status: 400 });
  }

  // The app offers a route in both directions, so A → B and B → A are the same route.
  const existing = await ExpenseRouteModel.findOne({
    employeeId,
    isActive: true,
    $or: [
      { fromTaluka, toTaluka },
      { fromTaluka: toTaluka, toTaluka: fromTaluka },
    ],
  });
  if (existing) {
    return NextResponse.json(
      { error: `${employee.name} already has a route between ${fromTaluka} and ${toTaluka}` },
      { status: 409 }
    );
  }

  const route = await ExpenseRouteModel.create({
    employeeId,
    employeeName: employee.name,
    employeeCode: employee.code ?? "",
    fromTaluka,
    fromDistrict: fromTalukaData.parent || "",
    toTaluka,
    toDistrict: toTalukaData.parent || "",
    distanceKm,
    createdBy: {
      username: auth.session.username,
      name: auth.session.name,
    },
  });

  return NextResponse.json({ route: toJson(route.toObject() as RouteLean) }, { status: 201 });
}
