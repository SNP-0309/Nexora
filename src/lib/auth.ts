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
