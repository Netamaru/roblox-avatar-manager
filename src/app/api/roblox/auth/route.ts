import {
  clearSessionCookie,
  getSessionCookie,
  isEnvCookieAllowed,
  parseJsonRequest,
  resolveRequestCookie,
  setSessionCookie,
  validateSameOrigin,
} from "@/lib/api-security";
import { getErrorMessage } from "@/lib/error-message";
import { cleanCookie, getAuthenticatedUser, hasConfiguredCookie } from "@/lib/roblox-server";
import { NextRequest, NextResponse } from "next/server";

export async function GET(req: NextRequest) {
  const envAllowed = isEnvCookieAllowed(req);
  const hasEnvCookie = envAllowed && hasConfiguredCookie();

  try {
    const sessionCookie = getSessionCookie(req);
    const cookie = sessionCookie || (envAllowed ? cleanCookie() : "");
    if (!cookie) {
      return NextResponse.json({ authenticated: false, hasEnvCookie });
    }
    const user = await getAuthenticatedUser(cookie);
    return NextResponse.json({ authenticated: true, hasEnvCookie, user });
  } catch (err) {
    return NextResponse.json({
      authenticated: false,
      hasEnvCookie,
      error: getErrorMessage(err, "Failed to verify Roblox account"),
    });
  }
}

export async function POST(req: NextRequest) {
  try {
    const parsed = await parseJsonRequest(req);
    if (parsed.response) return parsed.response;

    const body = parsed.data;
    const cookie = resolveRequestCookie(req, body.cookie);

    if (!cookie) {
      return NextResponse.json(
        { error: ".ROBLOSECURITY cookie is required." },
        { status: 400 }
      );
    }

    const user = await getAuthenticatedUser(cookie);
    const res = NextResponse.json({
      success: true,
      user,
      isFromEnv: !body.cookie && !getSessionCookie(req),
    });
    setSessionCookie(res, req, cookie);
    return res;
  } catch (err) {
    return NextResponse.json(
      { error: getErrorMessage(err, "Failed to verify Roblox account.") },
      { status: 401 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const originError = validateSameOrigin(req);
  if (originError) return originError;

  const res = NextResponse.json({ success: true });
  clearSessionCookie(res, req);
  return res;
}
