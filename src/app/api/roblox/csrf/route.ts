import { parseJsonRequest, resolveRequestCookie } from "@/lib/api-security";
import { getErrorMessage } from "@/lib/error-message";
import { getCsrfToken } from "@/lib/roblox-server";
import { NextRequest, NextResponse } from "next/server";

export async function POST(req: NextRequest) {
  try {
    const parsed = await parseJsonRequest(req);
    if (parsed.response) return parsed.response;

    const cookie = resolveRequestCookie(req, parsed.data.cookie);

    if (!cookie) {
      return NextResponse.json(
        { error: ".ROBLOSECURITY cookie is required." },
        { status: 400 }
      );
    }

    const csrfToken = await getCsrfToken(cookie);
    return NextResponse.json({ success: true, csrfToken });
  } catch (err) {
    return NextResponse.json(
      { error: getErrorMessage(err, "Failed to obtain CSRF token.") },
      { status: 500 }
    );
  }
}
