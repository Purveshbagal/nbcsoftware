import { NextResponse } from "next/server";

import { lookupAllopathy, REG_NO_PATTERN, RegisterUnavailable } from "@/lib/doctor-lookup";
import { requireEmployee } from "@/lib/labs-auth";

/**
 * MBBS / MD / MS doctor by registration number, for the Add Doctor form in
 * the app: `GET ?regNo=2012072066` → `{ results, existing }`.
 * See `lookupAllopathy` (Maharashtra Medical Council + NMC). BHMS and
 * BAMS / BUMS doctors have their own routes (`./homoeopathy`, `./mcim`).
 */
export async function GET(request: Request) {
  const auth = await requireEmployee(request);
  if (auth.error) return auth.error;

  const regNo = (new URL(request.url).searchParams.get("regNo") ?? "").trim();
  if (!REG_NO_PATTERN.test(regNo)) {
    return NextResponse.json({ error: "Enter a valid registration number" }, { status: 400 });
  }

  try {
    return NextResponse.json(await lookupAllopathy(regNo));
  } catch (error) {
    if (error instanceof RegisterUnavailable) {
      return NextResponse.json(
        { error: "Could not reach the medical registers right now. Please fill in the details manually." },
        { status: 502 }
      );
    }
    throw error;
  }
}
