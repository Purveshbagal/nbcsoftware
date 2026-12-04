import mongoose from "mongoose";
import { NextResponse } from "next/server";

import { requireEmployee } from "@/lib/labs-auth";
import { readJsonBody } from "@/lib/read-json";
import { uppercaseFirmFields } from "@/lib/sfa-entities";
import DoctorModel from "@/models/Doctor";
import FirmModel from "@/models/Firm";

const LIST_FIELDS =
  "firmCode name firmType firmCategory contactPerson contactNo city address zone assignedEmployees doctors";

const WRITABLE = [
  "name",
  "firmType",
  "firmCategory",
  "contactPerson",
  "contactNo",
  "email",
  "state",
  "district",
  "taluka",
  "village",
  "city",
  "pincode",
  "address",
  "gstin",
  "drugLicenseNumber",
] as const;

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Firms — chemists, hospitals, stockists — the employee covers: assigned to
 * them or in their zone. `?q=` searches by name, contact or city. Ones still
 * waiting for (or refused) admin approval are left out.
 */
export async function GET(request: Request) {
  const auth = await requireEmployee(request);
  if (auth.error) return auth.error;
  const { employee } = auth;

  const search = new URL(request.url).searchParams.get("q")?.trim();
  const scope: Record<string, unknown>[] = [{ assignedEmployees: employee.name }];
  if (employee.zone) scope.push({ zone: employee.zone });

  const and: Record<string, unknown>[] = [
    { $or: scope },
    { $or: [{ approvalStatus: { $in: ["approved", ""] } }, { approvalStatus: { $exists: false } }] },
  ];
  if (search) {
    const pattern = { $regex: escapeRegex(search), $options: "i" };
    and.push({ $or: [{ name: pattern }, { contactPerson: pattern }, { city: pattern }] });
  }
  const query: Record<string, unknown> = { isActive: { $ne: false }, $and: and };

  const items = await FirmModel.find(query).select(LIST_FIELDS).sort({ name: 1 }).limit(500).lean();
  return NextResponse.json({ items });
}

/**
 * A new chemist, hospital or stockist met in the field. Saved in capital
 * letters and kept pending until the admin approves it (Chemist / Hospital
 * Approvals); the picked doctors are linked on approval.
 */
export async function POST(request: Request) {
  const auth = await requireEmployee(request);
  if (auth.error) return auth.error;
  const { employee } = auth;

  const body = await readJsonBody(request);
  if (!body) {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const doc: Record<string, string> = {};
  for (const field of WRITABLE) doc[field] = String(body[field] ?? "").trim();
  // The app picks state / district / taluka / village from the masters and
  // no longer asks for a city; use the village (or taluka) so list searches
  // and the city shown everywhere keep working.
  if (!doc.city) doc.city = doc.village || doc.taluka || "";
  if (!doc.state) delete doc.state; // keep the model default (Maharashtra)
  Object.assign(doc, uppercaseFirmFields(doc));
  if (!doc.name) {
    return NextResponse.json({ error: "Firm name is required" }, { status: 400 });
  }

  // Doctors picked in "Select doctor" are linked both ways: on the firm, and
  // the firm's name is added to each doctor's `firms`.
  const doctorIds = Array.isArray(body.doctorIds)
    ? [...new Set((body.doctorIds as unknown[]).map(String))].filter((id) => mongoose.isValidObjectId(id))
    : [];
  const doctors = doctorIds.length
    ? await DoctorModel.find({ _id: { $in: doctorIds }, isActive: { $ne: false } })
        .select("name")
        .lean<{ _id: unknown; name: string }[]>()
    : [];

  const item = await FirmModel.create({
    ...doc,
    doctors: doctors.map((d) => d.name),
    doctorIds: doctors.map((d) => String(d._id)),
    zone: employee.zone,
    division: employee.division,
    assignedEmployees: [employee.name],
    createdBy: { username: employee.username, name: employee.name },
    source: "racer",
    approvalStatus: "pending",
  });

  return NextResponse.json({ item }, { status: 201 });
}
