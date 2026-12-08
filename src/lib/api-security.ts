import { cleanCookie } from "@/lib/roblox-server";
import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);
export const SESSION_COOKIE_NAME = "roblox_session";
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7; // 7 days

const globalForSecret = globalThis as typeof globalThis & {
  __robloxSessionSecret?: Buffer;
};

function getSessionKey(): Buffer {
  const envSecret = process.env.SESSION_SECRET;
  if (envSecret && envSecret.length >= 16) {
    return crypto.createHash("sha256").update(envSecret).digest();
  }
  if (!globalForSecret.__robloxSessionSecret) {
    globalForSecret.__robloxSessionSecret = crypto.randomBytes(32);
  }
  return globalForSecret.__robloxSessionSecret;
}

function encryptCookieValue(plaintext: string): string {
  const key = getSessionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("base64url")}.${tag.toString("base64url")}.${encrypted.toString("base64url")}`;
}

function decryptCookieValue(token: string): string {
  const parts = token.split(".");
  if (parts.length !== 3) return "";
  const [ivB64, tagB64, dataB64] = parts;
  try {
    const key = getSessionKey();
    const iv = Buffer.from(ivB64, "base64url");
    const tag = Buffer.from(tagB64, "base64url");
    const encrypted = Buffer.from(dataB64, "base64url");
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
    return cleanCookie(decrypted.toString("utf8"));
  } catch {
    return "";
  }
}

function isHttpsRequest(req: NextRequest): boolean {
  const forwardedProto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  return forwardedProto === "https" || req.nextUrl.protocol === "https:";
}

export function setSessionCookie(res: NextResponse, req: NextRequest, robloxCookie: string): void {
  const sanitized = cleanCookie(robloxCookie);
  if (!sanitized) return;
  res.cookies.set(SESSION_COOKIE_NAME, encryptCookieValue(sanitized), {
    httpOnly: true,
    sameSite: "strict",
    secure: isHttpsRequest(req),
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export function clearSessionCookie(res: NextResponse, req: NextRequest): void {
  res.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "strict",
    secure: isHttpsRequest(req),
    path: "/",
    maxAge: 0,
  });
}

export function getSessionCookie(req: NextRequest): string {
  const raw = req.cookies.get(SESSION_COOKIE_NAME)?.value;
  if (!raw) return "";
  return decryptCookieValue(raw);
}

function extractHostname(hostHeader: string | null): string {
  if (!hostHeader) return "";
  const trimmed = hostHeader.trim().toLowerCase();
  if (trimmed.startsWith("[")) {
    const endIdx = trimmed.indexOf("]");
    return endIdx !== -1 ? trimmed.slice(0, endIdx + 1) : trimmed;
  }
  return trimmed.split(":")[0] || "";
}

export function isLoopbackRequest(req: NextRequest): boolean {
  const host = extractHostname(req.headers.get("host"));
  return LOOPBACK_HOSTS.has(host);
}

export function isEnvCookieAllowed(req: NextRequest): boolean {
  if (process.env.ALLOW_ENV_COOKIE === "true") {
    return true;
  }
  return process.env.NODE_ENV !== "production" && isLoopbackRequest(req);
}

export function validateSameOrigin(req: NextRequest): NextResponse | null {
  const secFetchSite = req.headers.get("sec-fetch-site");
  if (secFetchSite && secFetchSite !== "same-origin" && secFetchSite !== "none") {
    return NextResponse.json({ error: "Cross-site requests are not allowed." }, { status: 403 });
  }

  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
  if (origin && host) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      if (originHost !== host.toLowerCase()) {
        return NextResponse.json({ error: "Origin mismatch." }, { status: 403 });
      }
    } catch {
      return NextResponse.json({ error: "Invalid Origin header." }, { status: 403 });
    }
  }

  return null;
}

export async function parseJsonRequest(
  req: NextRequest
): Promise<{ data: Record<string, unknown>; response?: never } | { data?: never; response: NextResponse }> {
  const originError = validateSameOrigin(req);
  if (originError) {
    return { response: originError };
  }

  const contentType = req.headers.get("content-type")?.toLowerCase() || "";
  if (!contentType.includes("application/json")) {
    return {
      response: NextResponse.json(
        { error: "Content-Type must be application/json." },
        { status: 415 }
      ),
    };
  }

  try {
    const parsed: unknown = await req.json();
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return {
        response: NextResponse.json({ error: "JSON body must be an object." }, { status: 400 }),
      };
    }
    return { data: parsed as Record<string, unknown> };
  } catch {
    return {
      response: NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 }),
    };
  }
}

export function resolveRequestCookie(req: NextRequest, rawCookie: unknown): string {
  if (
    typeof rawCookie === "string" &&
    rawCookie.trim().length > 0 &&
    rawCookie.trim() !== "__session__"
  ) {
    return cleanCookie(rawCookie);
  }
  const sessionCookie = getSessionCookie(req);
  if (sessionCookie) {
    return sessionCookie;
  }
  if (isEnvCookieAllowed(req)) {
    return cleanCookie();
  }
  return "";
}

export function parsePositiveInt(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isSafeInteger(value) && value > 0 ? value : null;
  }
  if (typeof value === "string" && /^\d+$/.test(value.trim())) {
    const num = Number(value.trim());
    return Number.isSafeInteger(num) && num > 0 ? num : null;
  }
  return null;
}

export function parsePositiveIntArray(
  value: unknown,
  maxLength: number
): { ids: number[]; error?: never } | { ids?: never; error: string } {
  if (!Array.isArray(value)) {
    return { error: "Expected an array of numeric IDs." };
  }
  if (value.length > maxLength) {
    return { error: `Too many IDs requested (max ${maxLength}).` };
  }
  const ids: number[] = [];
  for (const item of value) {
    const parsed = parsePositiveInt(item);
    if (parsed === null) {
      return { error: "All IDs must be positive integers." };
    }
    ids.push(parsed);
  }
  return { ids };
}
