import { parseJsonRequest, parsePositiveIntArray } from "@/lib/api-security";
import { getErrorMessage } from "@/lib/error-message";
import { getAssetThumbnails } from "@/lib/roblox-server";
import { NextRequest, NextResponse } from "next/server";

const MAX_ASSET_BATCH = 100;

export async function POST(req: NextRequest) {
  try {
    const parsed = await parseJsonRequest(req);
    if (parsed.response) return parsed.response;

    const rawIds = parsed.data.assetIds;
    if (!Array.isArray(rawIds) || rawIds.length === 0) {
      return NextResponse.json({ success: true, thumbnails: {} });
    }

    const batch = parsePositiveIntArray(rawIds, MAX_ASSET_BATCH);
    if (batch.error || !batch.ids) {
      return NextResponse.json({ error: batch.error || "Invalid assetIds." }, { status: 400 });
    }

    const thumbnails = await getAssetThumbnails(batch.ids);
    return NextResponse.json({ success: true, thumbnails });
  } catch (err) {
    return NextResponse.json(
      { error: getErrorMessage(err, "Failed to fetch asset thumbnails.") },
      { status: 500 }
    );
  }
}
