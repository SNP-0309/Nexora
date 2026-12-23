import { Prisma } from "@prisma/client";

/**
 * Shared transaction-level PostgreSQL advisory lock ID used across:
 * - Lead allocation
 * - Quota consumption
 * - Payment webhook quota resets
 * - Pending lead allocation retries
 *
 * `pg_advisory_xact_lock` automatically releases on COMMIT or ROLLBACK.
 */
export const ALLOCATION_QUOTA_LOCK_ID = 918273645;

export async function acquireAllocationQuotaLock(
  tx: Prisma.TransactionClient
): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(${ALLOCATION_QUOTA_LOCK_ID})`;
}
