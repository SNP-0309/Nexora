import { AppError } from "../errors";

/**
 * Normalizes mobile numbers consistently to a canonical 10-digit string.
 * Examples:
 *  - "+91 98765 43210" -> "9876543210"
 *  - "919876543210"    -> "9876543210"
 *  - "09876543210"     -> "9876543210"
 *  - "98765-43210"     -> "9876543210"
 */
export function normalizeMobileNumber(rawMobile: string): string {
  const digitsOnly = rawMobile.replace(/\D/g, "");

  let normalized = digitsOnly;
  if (normalized.length === 12 && normalized.startsWith("91")) {
    normalized = normalized.slice(2);
  } else if (normalized.length === 11 && normalized.startsWith("0")) {
    normalized = normalized.slice(1);
  }

  if (normalized.length !== 10) {
    throw new AppError(
      422,
      "INVALID_MOBILE_NUMBER",
      "Mobile number must normalize to a valid 10-digit number"
    );
  }

  return normalized;
}
