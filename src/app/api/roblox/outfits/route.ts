import { parseJsonRequest, parsePositiveInt, resolveRequestCookie } from "@/lib/api-security";
import { getErrorMessage } from "@/lib/error-message";
import { getAuthenticatedUser, getOutfitThumbnails, getUserOutfits } from "@/lib/roblox-server";
import { NextRequest, NextResponse } from "next/server";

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

    let userId: number;
    if (body.userId !== undefined && body.userId !== null && body.userId !== "") {
      const parsedUserId = parsePositiveInt(body.userId);
      if (!parsedUserId) {
        return NextResponse.json({ error: "Invalid userId." }, { status: 400 });
      }
      userId = parsedUserId;
    } else {
      const user = await getAuthenticatedUser(cookie);
      userId = user.id;
    }

    const outfitSummaries = await getUserOutfits(cookie, userId);
    const outfitIds = outfitSummaries.map((o) => o.id);
    const thumbnailMap = await getOutfitThumbnails(outfitIds);

    const outfits = outfitSummaries.map((summary, index) => ({
      id: summary.id,
      name: summary.name,
      isEditable: summary.isEditable,
      thumbnailUrl: thumbnailMap[summary.id] || null,
      originalIndex: index,
      currentIndex: index,
    }));

    return NextResponse.json({ success: true, count: outfits.length, outfits });
  } catch (err) {
    return NextResponse.json(
      { error: getErrorMessage(err, "Failed to fetch Roblox outfits.") },
      { status: 500 }
    );
  }
}
