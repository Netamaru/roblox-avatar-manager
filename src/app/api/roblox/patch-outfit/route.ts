import {
  parseJsonRequest,
  parsePositiveInt,
  parsePositiveIntArray,
  resolveRequestCookie,
} from "@/lib/api-security";
import { getErrorMessage } from "@/lib/error-message";
import { assetIdOf } from "@/lib/outfit-json";
import { getOutfitDetails, getOutfitThumbnails, patchOutfit } from "@/lib/roblox-server";
import { OutfitWritePayload } from "@/types/roblox";
import { NextRequest, NextResponse } from "next/server";

const MAX_ASSETS_PER_OUTFIT = 100;

export async function POST(req: NextRequest) {
  try {
    const parsed = await parseJsonRequest(req);
    if (parsed.response) return parsed.response;

    const body = parsed.data;
    const cookie = resolveRequestCookie(req, body.cookie);
    const numericOutfitId = parsePositiveInt(body.outfitId);

    if (!cookie || !numericOutfitId) {
      return NextResponse.json(
        { error: "cookie and valid outfitId are required." },
        { status: 400 }
      );
    }

    const rawPayload = body.payload;
    if (!rawPayload || typeof rawPayload !== "object" || Array.isArray(rawPayload)) {
      return NextResponse.json(
        { error: "Valid payload object is required." },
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

    const typedPayload = rawPayload as OutfitWritePayload & { assetIds?: unknown };
    const customName = typeof body.name === "string" ? body.name : "";
    const payloadName = typeof typedPayload.name === "string" ? typedPayload.name : "";
    const finalName = (customName || payloadName || "Avatar").trim().slice(0, 100) || "Avatar";

    const rawAssetIds =
      typedPayload.assetIds !== undefined
        ? typedPayload.assetIds
        : typedPayload.assets
          ? typedPayload.assets
              .map((asset) => assetIdOf(asset))
              .filter((id): id is number => id !== undefined)
          : [];

    const validatedAssetIds = parsePositiveIntArray(rawAssetIds, MAX_ASSETS_PER_OUTFIT);
    if (validatedAssetIds.error || !validatedAssetIds.ids) {
      return NextResponse.json(
        { error: validatedAssetIds.error || "Invalid assetIds." },
        { status: 400 }
      );
    }

    const csrfToken = typeof body.csrfToken === "string" ? body.csrfToken : undefined;
    const patchPayload = {
      name: finalName,
      bodyColors: typedPayload.bodyColors,
      bodyColor3s: typedPayload.bodyColor3s,
      assetIds: validatedAssetIds.ids,
      assets: typedPayload.assets,
      scale: typedPayload.scale || {
        height: 1,
        width: 1,
        head: 1,
        depth: 1,
        proportion: 0,
        bodyType: 0,
      },
      playerAvatarType: typedPayload.playerAvatarType || "R15",
    };

    const result = await patchOutfit(cookie, numericOutfitId, patchPayload, csrfToken);

    let thumbnailUrl: string | undefined;
    try {
      const thumbnailMap = await getOutfitThumbnails([numericOutfitId]);
      thumbnailUrl = thumbnailMap[numericOutfitId];
    } catch {
      // ignore thumbnail error
    }

    let updatedDetails = null;
    try {
      updatedDetails = await getOutfitDetails(cookie, numericOutfitId, userId);
    } catch (e) {
      console.warn("Could not fetch updated outfit details after patch", e);
    }

    return NextResponse.json({
      success: true,
      newCsrfToken: result.newCsrfToken,
      removedAssets: result.removedAssets,
      renamedToDefault: result.renamedToDefault,
      data: result.data,
      thumbnailUrl,
      details: updatedDetails,
    });
  } catch (err) {
    return NextResponse.json(
      { error: getErrorMessage(err, "Failed to patch outfit.") },
      { status: 500 }
    );
  }
}
