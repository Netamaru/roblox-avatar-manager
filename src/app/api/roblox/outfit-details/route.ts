import {
  parseJsonRequest,
  parsePositiveInt,
  parsePositiveIntArray,
  resolveRequestCookie,
} from "@/lib/api-security";
import { getErrorMessage } from "@/lib/error-message";
import { getOutfitDetails } from "@/lib/roblox-server";
import { RobloxOutfitDetail } from "@/types/roblox";
import { NextRequest, NextResponse } from "next/server";

const MAX_OUTFIT_BATCH = 50;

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

    let userId: number | undefined;
    if (body.userId !== undefined && body.userId !== null && body.userId !== "") {
      const parsedUserId = parsePositiveInt(body.userId);
      if (!parsedUserId) {
        return NextResponse.json({ error: "Invalid userId." }, { status: 400 });
      }
      userId = parsedUserId;
    }

    if (body.outfitId !== undefined && body.outfitId !== null && body.outfitId !== "") {
      const numericId = parsePositiveInt(body.outfitId);
      if (!numericId) {
        return NextResponse.json({ error: "Invalid outfitId." }, { status: 400 });
      }
      const details = await getOutfitDetails(cookie, numericId, userId);
      return NextResponse.json({ success: true, details });
    }

    if (body.outfitIds !== undefined) {
      const batch = parsePositiveIntArray(body.outfitIds, MAX_OUTFIT_BATCH);
      if (batch.error || !batch.ids) {
        return NextResponse.json({ error: batch.error || "Invalid outfitIds." }, { status: 400 });
      }

      const results: Record<number, RobloxOutfitDetail> = {};
      const errors: Record<number, string> = {};
      const chunkSize = 5;

      for (let i = 0; i < batch.ids.length; i += chunkSize) {
        const chunk = batch.ids.slice(i, i + chunkSize);
        await Promise.all(
          chunk.map(async (numericId) => {
            try {
              const detail = await getOutfitDetails(cookie, numericId, userId);
              results[numericId] = detail;
            } catch (err) {
              errors[numericId] = getErrorMessage(err, "Failed to fetch");
            }
          })
        );
      }

      return NextResponse.json({ success: true, details: results, errors });
    }

    return NextResponse.json({ error: "outfitId or outfitIds is required." }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: getErrorMessage(err, "Failed to fetch outfit details.") },
      { status: 500 }
    );
  }
}
