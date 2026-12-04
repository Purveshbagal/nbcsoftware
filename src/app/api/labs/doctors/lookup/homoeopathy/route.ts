import { NextResponse } from "next/server";

import { lookupHomoeopathy, RegisterUnavailable } from "@/lib/doctor-lookup";
import { requireEmployee } from "@/lib/labs-auth";

/**
 * BHMS doctor by Maharashtra Council of Homoeopathy registration number, for
 * the Add Doctor form in the app: `GET ?regNo=74165` → `{ results, existing }`.
 * Reads the council's list, loaded into the database automatically when the
 * server starts (see `homoeopathy-register-sync.ts`).
 */
export async function GET(request: Request) {
  const auth = await requireEmployee(request);
  if (auth.error) return auth.error;

  const regNo = (new URL(request.url).searchParams.get("regNo") ?? "").trim();
  if (!/\d/.test(regNo) || regNo.replace(/\D/g, "").length > 9) {
    return NextResponse.json({ error: "Enter the homoeopathy registration number (digits only)" }, { status: 400 });
  }

  try {
    return NextResponse.json(await lookupHomoeopathy(regNo));
  } catch (error) {
    if (error instanceof RegisterUnavailable) {
      return NextResponse.json({ error: error.message }, { status: 503 });
    }
    throw error;
  }
}
