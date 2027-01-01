import { NextResponse } from "next/server";

import { doctorWithMobile, mobileDigits, mobileTakenMessage } from "@/lib/doctor-mobile";
import { requireEmployee } from "@/lib/labs-auth";

/**
 * `?number=9876543210` → whether any doctor in the system (added by any
 * employee or the admin) already has this mobile number. Used by Add Doctor
 * while typing; POST /doctors checks again.
 */
export async function GET(request: Request) {
  const auth = await requireEmployee(request);
  if (auth.error) return auth.error;

  const number = new URL(request.url).searchParams.get("number") ?? "";
  if (!mobileDigits(number)) {
    return NextResponse.json({ valid: false, exists: false, error: "Enter a 10-digit mobile number" });
  }
  const doctor = await doctorWithMobile(number);
  return NextResponse.json(
    doctor
      ? { valid: true, exists: true, doctorName: doctor.name ?? "", error: mobileTakenMessage(doctor) }
      : { valid: true, exists: false }
  );
}
