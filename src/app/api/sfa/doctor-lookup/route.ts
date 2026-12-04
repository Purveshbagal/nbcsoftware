import { NextResponse } from "next/server";

import { lookupAllopathy, lookupHomoeopathy, REG_NO_PATTERN, RegisterUnavailable } from "@/lib/doctor-lookup";
import { requireAdmin } from "@/lib/sfa-crud";

/**
 * Admin "Check Doctor": look a doctor up in the register for their kind of
 * degree. `GET ?type=allopathy|homoeopathy|dental&regNo=…` → `{ results, existing }`.
 * Ayurveda / Unani (BAMS, BUMS) is two-step: `./mcim`.
 */
export async function GET(request: Request) {
  const auth = await requireAdmin(request);
  if (auth.error) return auth.error;

  const params = new URL(request.url).searchParams;
  const type = params.get("type") ?? "";
  const regNo = (params.get("regNo") ?? "").trim();
  if (!REG_NO_PATTERN.test(regNo)) {
    return NextResponse.json({ error: "Enter a valid registration number" }, { status: 400 });
  }

  try {
    switch (type) {
      case "allopathy":
        return NextResponse.json(await lookupAllopathy(regNo));
      case "homoeopathy":
        return NextResponse.json(await lookupHomoeopathy(regNo));
      case "dental":
        return NextResponse.json(
          { error: "The dental council has no online register to check." },
          { status: 422 }
        );
      default:
        return NextResponse.json({ error: "Choose the degree type" }, { status: 400 });
    }
  } catch (error) {
    if (error instanceof RegisterUnavailable) {
      return NextResponse.json({ error: error.message }, { status: 502 });
    }
    throw error;
  }
}
