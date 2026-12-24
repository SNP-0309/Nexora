import crypto from "crypto";
import { NextRequest } from "next/server";
import { AppError } from "./errors";

function safeCompare(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

function getSigningSecret(): string {
  const secret = process.env.ADMIN_API_TOKEN || process.env.WEBHOOK_SECRET;
  if (!secret) {
    throw new AppError(
      500,
      "SERVER_CONFIG_ERROR",
      "Authentication secret is not configured"
    );
  }
  return secret;
}

export interface ProviderSessionPayload {
  role: "provider";
  providerId: number;
  email: string;
  exp: number;
}

export function createProviderSessionToken(
  providerId: number,
  email: string
): string {
  const payload: ProviderSessionPayload = {
    role: "provider",
    providerId,
    email,
    exp: Date.now() + 24 * 60 * 60 * 1000, // 24h
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const sig = crypto
    .createHmac("sha256", getSigningSecret())
    .update(encoded, "utf8")
    .digest("base64url");
  return `prov_${encoded}.${sig}`;
}

export function verifyProviderSessionToken(
  token: string
): ProviderSessionPayload | null {
  if (!token.startsWith("prov_")) return null;
  const body = token.slice("prov_".length);
  const dotIdx = body.indexOf(".");
  if (dotIdx === -1) return null;

  const encoded = body.slice(0, dotIdx);
  const providedSig = body.slice(dotIdx + 1);
  const expectedSig = crypto
    .createHmac("sha256", getSigningSecret())
    .update(encoded, "utf8")
    .digest("base64url");

  if (!safeCompare(providedSig, expectedSig)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as ProviderSessionPayload;
    if (
      parsed.role !== "provider" ||
      typeof parsed.providerId !== "number" ||
      typeof parsed.exp !== "number" ||
      parsed.exp < Date.now()
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Allows either an Admin Bearer token OR a Provider session token scoped
 * strictly to `targetProviderId`.
 */
export function requireProviderOrAdminAuth(
  request: NextRequest,
  targetProviderId: number
): { role: "admin" | "provider"; providerId?: number } {
  const authHeader = request.headers.get("authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    throw new AppError(
      401,
      "UNAUTHORIZED",
      "Missing or invalid Authorization header"
    );
  }

  const providedToken = authHeader.slice("Bearer ".length).trim();
  const adminToken = process.env.ADMIN_API_TOKEN;
  if (adminToken && providedToken && safeCompare(providedToken, adminToken)) {
    return { role: "admin" };
  }

  const providerSession = verifyProviderSessionToken(providedToken);
  if (providerSession) {
    if (providerSession.providerId !== targetProviderId) {
      throw new AppError(
        403,
        "FORBIDDEN",
        "You can only access your own provider leads"
      );
    }
    return { role: "provider", providerId: providerSession.providerId };
  }

  throw new AppError(401, "UNAUTHORIZED", "Invalid authentication token");
}

/**
 * Verifies the `Authorization: Bearer <ADMIN_API_TOKEN>` header.
 * Used to protect admin, testing, and PII-exposing dashboard/lead endpoints.
 */
export function requireAdminAuth(request: NextRequest): void {
  const expectedToken = process.env.ADMIN_API_TOKEN;
  if (!expectedToken) {
    throw new AppError(
      500,
      "SERVER_CONFIG_ERROR",
      "Admin authentication is not configured"
    );
  }

  const authHeader = request.headers.get("authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    throw new AppError(
      401,
      "UNAUTHORIZED",
      "Missing or invalid Authorization header"
    );
  }

  const providedToken = authHeader.slice("Bearer ".length).trim();
  if (!providedToken || !safeCompare(providedToken, expectedToken)) {
    throw new AppError(401, "UNAUTHORIZED", "Invalid admin token");
  }
}
