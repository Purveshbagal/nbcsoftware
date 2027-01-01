import { NextResponse } from "next/server";

import { uppercaseDoctorFields } from "@/lib/sfa-entities";

import { doctorWithMobile, mobileDigits, mobileTakenMessage } from "@/lib/doctor-mobile";
import { racerDoctorScope, racerRouteDoctorScope } from "@/lib/doctor-access";
import { requireEmployee } from "@/lib/labs-auth";
import { readJsonBody } from "@/lib/read-json";
import DoctorModel from "@/models/Doctor";
import ExpenseRouteModel from "@/models/ExpenseRoute";
import MasterItemModel from "@/models/MasterItem";
import { generateDoctorUinId } from "@/utils/doctorUinGenerator";

const LIST_FIELDS =
  "doctorCode uinId prefix name hospitalName hospitalAddress speciality qualification registrationNumber category contactNo email district taluka village city pincode clinicAddress gender location bankDetails zone assignedEmployees approvalStatus";

const WRITABLE = [
  "prefix",
  "name",
  "hospitalName",
  "hospitalAddress",
  "speciality",
  "qualification",
  "registrationNumber",
  "category",
  "contactNo",
  "email",
  "state",
  "district",
  "taluka",
  "village",
  "city",
  "pincode",
  "clinicAddress",
  "gender",
  "bankDetails",
  "location",
  "documents",
] as const;

/** The area an "Ex Station" day covers in the punch-in doctor picker. */
const EX_STATION_AREA = "Ahilyanagar";

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Whole-value match, ignoring case and stray spaces. */
function exactly(value: string) {
  return new RegExp(`^\\s*${escapeRegex(value.trim())}\\s*$`, "i");
}

/**
 * Doctors in a taluka, including all of its villages. A doctor whose taluka was
 * never filled in still counts when their village or city is the taluka itself
 * or one of its villages. District is never compared: it covers many talukas.
 *
 * `city` is free text and often holds the district's name, so `trustCity: false`
 * ignores it for doctors who have a taluka.
 */
async function inTaluka(taluka: string, { trustCity = true } = {}) {
  const place = exactly(taluka);
  const villages = await MasterItemModel.find({ type: "village", parent: place })
    .select("name")
    .lean<{ name: string }[]>();
  const names = [place, ...villages.map((v) => exactly(v.name))];
  return {
    $or: [
      { taluka: place },
      { village: place },
      ...(trustCity ? [{ city: place }] : []),
      { taluka: { $in: ["", null] }, $or: [{ village: { $in: names } }, { city: { $in: names } }] },
    ],
  };
}

/**
 * Doctors the employee can call on: the ones assigned to them plus everyone
 * in their zone. `?q=` searches by name, hospital or city. For a route the
 * admin gave this employee, every doctor in the destination taluka is listed.
 * Only shows approved doctors (or doctors without approval status for backward compatibility).
 */
export async function GET(request: Request) {
  const auth = await requireEmployee(request);
  if (auth.error) return auth.error;
  const { employee } = auth;

  const params = new URL(request.url).searchParams;
  const search = params.get("q")?.trim();
  // Assigned to this employee, or nobody's and in their zone: a doctor the
  // admin assigned to someone else is never listed (see doctor-access.ts).
  const query: Record<string, unknown> = {
    isActive: { $ne: false },
    ...racerDoctorScope(employee),
    // Only show approved doctors or doctors without approval status (for backward compatibility)
    approvalStatus: { $in: ["approved", "", null] }
  };
  const and: Record<string, unknown>[] = [];
  if (search) {
    const pattern = { $regex: escapeRegex(search), $options: "i" };
    // Search by name, hospital, city, or UIN ID
    and.push({ $or: [{ name: pattern }, { hospitalName: pattern }, { city: pattern }, { uinId: pattern }] });
  }
  // Punch-in doctor picker: `?workPlan=outstation&place=Karjat` → every doctor
  // in that taluka; `?workPlan=in-city` (Ex Station) → only doctors in the
  // ex-station taluka/village, not the whole district of the same name.
  const workPlan = params.get("workPlan");
  const place = params.get("place")?.trim();
  if (workPlan === "in-city") {
    and.push(await inTaluka(EX_STATION_AREA, { trustCity: false }));
  } else if (workPlan === "outstation" && place) {
    and.push(await inTaluka(place));
    // The admin assigned this route, so zone does not limit it (doctors added
    // from the admin panel have no zone) — but a doctor the admin assigned to
    // another employee still stays with that employee.
    const assigned = await ExpenseRouteModel.exists({
      employeeId: employee.employeeId,
      isActive: true,
      $or: [{ toTaluka: place }, { fromTaluka: place }],
    });
    if (assigned) Object.assign(query, racerRouteDoctorScope(employee));
  }
  if (and.length) query.$and = and;

  const items = await DoctorModel.find(query).select(LIST_FIELDS).sort({ name: 1 }).limit(500).lean();
  return NextResponse.json({ items });
}

// UIN ID generation is now handled by centralized utility: @/utils/doctorUinGenerator

/** A new doctor met in the field. It is assigned to whoever added it. */
export async function POST(request: Request) {
  const auth = await requireEmployee(request);
  if (auth.error) return auth.error;
  const { employee } = auth;

  const body = await readJsonBody(request);
  if (!body) {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const source = body.source || "racer"; // racer or survey

  const doc: Record<string, unknown> = {};
  for (const field of WRITABLE) {
    if (field === "bankDetails" || field === "location") {
      doc[field] = body[field] || {};
    } else if (field === "documents") {
      doc[field] = body[field] || [];
    } else {
      doc[field] = String(body[field] ?? "").trim();
    }
  }

  Object.assign(doc, uppercaseDoctorFields(doc));
  if (!doc.state) delete doc.state; // fall back to the model's default

  if (!doc.name) {
    return NextResponse.json({ error: "Doctor name is required" }, { status: 400 });
  }

  // One doctor per mobile number, across every doctor in the system.
  if (doc.contactNo) {
    if (!mobileDigits(doc.contactNo)) {
      return NextResponse.json({ error: "Enter a valid 10-digit mobile number" }, { status: 400 });
    }
    const existing = await doctorWithMobile(doc.contactNo as string);
    if (existing) {
      return NextResponse.json({ error: mobileTakenMessage(existing), field: "contactNo" }, { status: 409 });
    }
  }
  if (!["male", "female", "other"].includes(doc.gender as string)) doc.gender = "";

  // The app sends `registerVerified` only when the name came from the
  // registration-number Check and was not changed afterwards.
  const verified = body.registerVerified === true && Boolean(doc.registrationNumber);

  // For Racer app: Generate UIN ID and set pending approval status
  let uinId;
  let approvalStatus = "";
  if (source === "racer") {
    uinId = await generateDoctorUinId({ source: "racer" });
    approvalStatus = "pending";
  }

  const item = await DoctorModel.create({
    ...doc,
    prefix: (doc.prefix as string) || "Dr",
    zone: employee.zone,
    division: employee.division,
    assignedEmployees: [employee.name],
    createdBy: { username: employee.username, name: employee.name },
    source,
    uinId,
    approvalStatus,
    ...(verified
      ? {
          registerVerified: true,
          verificationSource: "register-check",
          verifiedBy: { username: employee.username, name: employee.name },
          verifiedAt: new Date(),
        }
      : {}),
  });

  return NextResponse.json({ item }, { status: 201 });
}
