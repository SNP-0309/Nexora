import { NotificationStatus, Prisma } from "@prisma/client";
import { prisma } from "@/backend/lib/db";
import { AppError } from "@/backend/lib/errors";

export interface NotificationDispatchOptions {
  simulateFailure?: boolean;
}

const PROCESSING_LEASE_MS = 30_000;
const ADAPTER_TIMEOUT_MS = 5_000;

/**
 * Simulated Email Notification Adapter for the assessment.
 * Simulates email delivery rather than sending real emails over SMTP/API.
 * Note: Real external email providers should be called with an idempotency key
 * (e.g. `notification-${id}`) to prevent duplicate delivery if a crash occurs after sending.
 */
async function simulatedEmailAdapter(
  recipient: string,
  subject: string,
  _body: string,
  simulateFailure: boolean
): Promise<void> {
  const deliveryPromise = new Promise<void>((resolve, reject) => {
    if (simulateFailure) {
      reject(
        new Error(
          `Simulated email delivery failure for recipient ${recipient} (${subject})`
        )
      );
      return;
    }
    resolve();
  });

  const timeoutPromise = new Promise<never>((_, reject) => {
    setTimeout(
      () => reject(new Error("Notification adapter timed out")),
      ADAPTER_TIMEOUT_MS
    );
  });

  await Promise.race([deliveryPromise, timeoutPromise]);
}

async function claimAndDeliverNotification(
  id: number,
  options: NotificationDispatchOptions = {}
) {
  const now = new Date();
  const leaseUntil = new Date(now.getTime() + PROCESSING_LEASE_MS);

  // Atomically claim PENDING, FAILED, or expired PROCESSING notifications
  const claim = await prisma.notification.updateMany({
    where: {
      id,
      OR: [
        {
          status: {
            in: [NotificationStatus.PENDING, NotificationStatus.FAILED],
          },
        },
        {
          status: NotificationStatus.PROCESSING,
          processingUntil: { lt: now },
        },
      ],
    },
    data: {
      status: NotificationStatus.PROCESSING,
      processingUntil: leaseUntil,
      lastAttemptAt: now,
      retryCount: { increment: 1 },
    },
  });

  if (claim.count === 0) {
    const existing = await prisma.notification.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError(404, "NOTIFICATION_NOT_FOUND", "Notification not found");
    }
    if (existing.status === NotificationStatus.SENT) {
      return {
        alreadySent: true,
        inProgress: false,
        notification: existing,
      };
    }
    return {
      alreadySent: false,
      inProgress: true,
      notification: existing,
    };
  }

  const claimedRecord = await prisma.notification.findUniqueOrThrow({
    where: { id },
  });

  const shouldFail =
    options.simulateFailure === true ||
    process.env.SIMULATE_NOTIFICATION_FAILURE === "true";

  try {
    await simulatedEmailAdapter(
      claimedRecord.recipient,
      claimedRecord.subject,
      claimedRecord.body,
      shouldFail
    );

    const sentAt = new Date();
    const updated = await prisma.notification.update({
      where: { id },
      data: {
        status: NotificationStatus.SENT,
        sentAt,
        lastError: null,
        processingUntil: null,
      },
    });

    return {
      alreadySent: false,
      inProgress: false,
      notification: updated,
    };
  } catch (err) {
    const errorMessage =
      err instanceof Error ? err.message : "Unknown notification error";

    const updated = await prisma.notification.update({
      where: { id },
      data: {
        status: NotificationStatus.FAILED,
        lastError: errorMessage,
        processingUntil: null,
      },
    });

    return {
      alreadySent: false,
      inProgress: false,
      notification: updated,
    };
  }
}

export async function dispatchPendingNotifications(
  notificationIds: number[],
  options: NotificationDispatchOptions = {}
) {
  if (notificationIds.length === 0) {
    return [];
  }

  const results = [];
  for (const id of notificationIds) {
    const res = await claimAndDeliverNotification(id, options);
    results.push(res.notification);
  }
  return results;
}

export async function listNotifications(status?: NotificationStatus) {
  const where: Prisma.NotificationWhereInput = status ? { status } : {};
  return prisma.notification.findMany({
    where,
    include: {
      provider: {
        select: { id: true, name: true, email: true },
      },
      lead: {
        select: {
          id: true,
          customerName: true,
          city: true,
          serviceId: true,
          status: true,
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });
}

export async function getFailedNotifications() {
  return listNotifications(NotificationStatus.FAILED);
}

export async function retryNotificationById(
  notificationId: number,
  options: NotificationDispatchOptions = {}
) {
  const result = await claimAndDeliverNotification(notificationId, options);
  if (result.inProgress) {
    throw new AppError(
      409,
      "NOTIFICATION_IN_PROGRESS",
      "Notification is currently being processed by another worker"
    );
  }
  return result;
}

export async function retryAllFailedNotifications(
  options: NotificationDispatchOptions = {}
) {
  const failed = await prisma.notification.findMany({
    where: { status: NotificationStatus.FAILED },
    select: { id: true },
    orderBy: { createdAt: "asc" },
  });

  const ids = failed.map((n) => n.id);
  const results = await dispatchPendingNotifications(ids, options);

  return {
    totalAttempted: results.length,
    sentCount: results.filter((r) => r.status === NotificationStatus.SENT).length,
    failedCount: results.filter((r) => r.status === NotificationStatus.FAILED)
      .length,
    notifications: results,
  };
}
