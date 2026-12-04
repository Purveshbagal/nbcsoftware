import { NextResponse } from "next/server";

import { findExistingDoctor } from "@/lib/doctor-register";
import { requireEmployee } from "@/lib/labs-auth";
import { finishMcimSearch, McimError, startMcimSearch } from "@/lib/mcim-lookup";
import { readJsonBody } from "@/lib/read-json";

const REG_NO_PATTERN = /^[A-Za-z0-9/.\-]{1,30}$/;

/**
 * Ayurveda / Unani (BAMS, BUMS) doctors from the Maharashtra Council of Indian
 * Medicine register. Two steps, because the council's page asks a question
 * that the employee answers in the app:
 *
 *   POST {}                              → { question, state }
 *   POST { state, regNo, answer }        → { results }
 */
export async function POST(request: Request) {
  const auth = await requireEmployee(request);
  if (auth.error) return auth.error;

  const body = (await readJsonBody(request)) ?? {};
  const state = typeof body.state === "string" ? body.state : "";

  try {
    if (!state) {
      return NextResponse.json(await startMcimSearch());
    }

    const regNo = String(body.regNo ?? "").trim();
    const answer = String(body.answer ?? "").trim();
    if (!REG_NO_PATTERN.test(regNo)) {
      return NextResponse.json({ error: "Enter a valid registration number" }, { status: 400 });
    }
    if (!/^-?\d{1,5}$/.test(answer)) {
      return NextResponse.json({ error: "Enter the answer as a number" }, { status: 400 });
    }

    const results = await finishMcimSearch(state, regNo, answer);
    const existing = await findExistingDoctor(
      regNo,
      results.map((r) => r.name)
    );
    return NextResponse.json({ results, existing });
  } catch (error) {
    if (error instanceof McimError) {
      return NextResponse.json({ error: error.message, retry: error.retryable }, { status: 422 });
    }
    console.error("MCIM lookup failed", error);
    return NextResponse.json(
      { error: "Could not check the MCIM register. Please fill in the details manually." },
      { status: 502 }
    );
  }
}
