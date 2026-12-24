import crypto from "crypto";

/**
 * Computes HMAC-SHA256 hex signature for a raw request payload.
 */
export function computeWebhookSignature(
  rawBody: string,
  secret: string
): string {
  return crypto
    .createHmac("sha256", secret)
    .update(rawBody, "utf8")
    .digest("hex");
}

/**
 * Validates `x-webhook-signature` using timing-safe comparison.
 * Accepts either raw hex digest or `sha256=<hex>` format.
 */
export function verifyWebhookSignature(
  rawBody: string,
  signatureHeader: string | null,
  secret: string
): boolean {
  if (!signatureHeader || !secret) {
    return false;
  }

  const normalizedProvided = signatureHeader.startsWith("sha256=")
    ? signatureHeader.slice("sha256=".length).trim().toLowerCase()
    : signatureHeader.trim().toLowerCase();

  const expected = computeWebhookSignature(rawBody, secret).toLowerCase();

  const providedBuf = Buffer.from(normalizedProvided, "utf8");
  const expectedBuf = Buffer.from(expected, "utf8");

  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(providedBuf, expectedBuf);
}
