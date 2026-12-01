import { NextResponse } from "next/server";

import { requireEmployee } from "@/lib/labs-auth";
import { connectToDatabase } from "@/lib/mongodb";
import { orderSpecialities } from "@/lib/doctor-specialities";
import DoctorSpecialityModel from "@/models/DoctorSpeciality";

// GET all specialities for mobile apps
export async function GET(request: Request) {
  const auth = await requireEmployee(request);
  if (auth.error) {
    return auth.error;
  }

  await connectToDatabase();
  const specialities = await DoctorSpecialityModel.find({ isActive: true })
    .select("name")
    .lean<{ name: string }[]>();

  // Most-used specialities first, then the rest A–Z. The app keeps this order.
  return NextResponse.json({ specialities: orderSpecialities(specialities.map((s) => s.name)) });
}
