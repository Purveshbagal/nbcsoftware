import { NextResponse } from "next/server";

import { createSession } from "@/lib/auth";
import { readJsonBody } from "@/lib/read-json";
import { normalizeIndianMobile, verifyOtp } from "@/lib/fast2sms";
import { findSurveyLogin } from "@/lib/survey-auth";

/**
 * Step 2 of Survey app login (Racer employee credentials): Verifies OTP and completes user sign-in.
 * User enters OTP → System verifies with Fast2SMS → Creates session token.
 */
export async function POST(request: Request) {
  const body = await readJsonBody(request);
  const username = String(body?.username ?? "").toLowerCase().trim();
  const password = String(body?.password ?? "");
  const otp = String(body?.otp ?? "").trim();

  if (!username || !password || !otp) {
    return NextResponse.json(
      { error: "Username, password, and OTP are required" },
      { status: 400 }
    );
  }

  const user = await findSurveyLogin(username, password);

  if (!user) {
    return NextResponse.json({ error: "Invalid username or password" }, { status: 401 });
  }

  if (!user.enabled) {
    return NextResponse.json(
      { error: "App access is switched off for this account. Contact your administrator." },
      { status: 403 }
    );
  }

  // Get user's mobile number
  const mobile = normalizeIndianMobile(user.mobileNumber);
  if (!mobile) {
    return NextResponse.json(
      { error: "No valid mobile number registered. Contact your administrator." },
      { status: 400 }
    );
  }

  // Verify OTP with Fast2SMS
  const otpValid = await verifyOtp(mobile, otp);
  if (!otpValid) {
    return NextResponse.json(
      { error: "Invalid or expired OTP" },
      { status: 401 }
    );
  }

  // Create session token
  const token = await createSession({
    userId: user.userId,
    username: user.username,
    name: user.name,
    role: user.role,
  });

  return NextResponse.json({
    ok: true,
    token,
    user: {
      username: user.username,
      name: user.name,
      role: user.role,
    },
  });
}
