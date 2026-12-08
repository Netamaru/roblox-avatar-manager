import { parseJsonRequest, parsePositiveIntArray, resolveRequestCookie } from "@/lib/api-security";
import { getErrorMessage } from "@/lib/error-message";
import { assetIdOf } from "@/lib/outfit-json";
import { extractOutfitColors } from "@/lib/roblox-colors";
import { createOutfit } from "@/lib/roblox-server";
import { OutfitWritePayload } from "@/types/roblox";
import { NextRequest, NextResponse } from "next/server";

const MAX_ASSETS_PER_OUTFIT = 100;

export async function POST(req: NextRequest) {
  try {
    const parsed = await parseJsonRequest(req);
    if (parsed.response) return parsed.response;

    const body = parsed.data;
    const outfit = body.outfit;
    const csrfToken = typeof body.csrfToken === "string" ? body.csrfToken : undefined;
    const cookie = resolveRequestCookie(req, body.cookie);

    if (!cookie || typeof outfit !== "object" || outfit === null || Array.isArray(outfit)) {
      return NextResponse.json(
        { error: "cookie and valid outfit payload are required." },
        { status: 400 }
      );
    }

    const typedOutfit = outfit as OutfitWritePayload & { assetIds?: unknown };
    const { bodyColors, bodyColor3s } = extractOutfitColors(typedOutfit);
    const assets = Array.isArray(typedOutfit.assets) ? typedOutfit.assets : undefined;
    const rawAssetIds =
      typedOutfit.assetIds !== undefined
        ? typedOutfit.assetIds
        : assets
          ? assets.map((asset) => assetIdOf(asset)).filter((id): id is number => id !== undefined)
          : [];

    const validatedAssetIds = parsePositiveIntArray(rawAssetIds, MAX_ASSETS_PER_OUTFIT);
    if (validatedAssetIds.error || !validatedAssetIds.ids) {
      return NextResponse.json(
        { error: validatedAssetIds.error || "Invalid assetIds." },
        { status: 400 }
      );
    }

    const outfitName =
      typeof typedOutfit.name === "string" && typedOutfit.name.trim()
        ? typedOutfit.name.trim().slice(0, 100)
        : "Avatar";

    const payload = {
      name: outfitName,
      bodyColors,
      bodyColor3s,
      assetIds: validatedAssetIds.ids,
      assets,
      scale: typedOutfit.scale || {
        height: 1,
        width: 1,
        head: 1,
        depth: 1,
        proportion: 0,
        bodyType: 0,
      },
      playerAvatarType: typedOutfit.playerAvatarType || "R15",
    };

    const result = await createOutfit(cookie, payload, csrfToken);
    return NextResponse.json({ ...result });
  } catch (err) {
    return NextResponse.json(
      { error: getErrorMessage(err, "Failed to create new outfit.") },
      { status: 500 }
    );
  }
}
