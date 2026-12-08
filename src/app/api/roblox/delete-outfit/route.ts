import { parseJsonRequest, parsePositiveInt, resolveRequestCookie } from "@/lib/api-security";
import { getErrorMessage } from "@/lib/error-message";
import { deleteOutfit } from "@/lib/roblox-server";
import { NextRequest, NextResponse } from "next/server";

export async function POST(req: NextRequest) {
  try {
    const parsed = await parseJsonRequest(req);
    if (parsed.response) return parsed.response;

    const body = parsed.data;
    const csrfToken = typeof body.csrfToken === "string" ? body.csrfToken : undefined;
    const cookie = resolveRequestCookie(req, body.cookie);
    const numericOutfitId = parsePositiveInt(body.outfitId);

    if (!cookie || !numericOutfitId) {
      return NextResponse.json(
        { error: "cookie and valid outfitId are required." },
        { status: 400 }
      );
    }

    const result = await deleteOutfit(cookie, numericOutfitId, csrfToken);
    return NextResponse.json({ ...result });
  } catch (err) {
    return NextResponse.json(
      { error: getErrorMessage(err, "Failed to delete outfit.") },
      { status: 500 }
    );
  }
}
