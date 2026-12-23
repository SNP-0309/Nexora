import { NotificationStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";

export interface NotificationDispatchOptions {
  simulateFailure?: boolean;
}

/**
 * Simulated Email Notification Adapter for the assessment.
 * In production, this would integrate with an SMTP/SES/SendGrid client.
 */
async function simulatedEmailAdapter(
  recipient: string,
  subject: string,
  _body: string,
  simulateFailure: boolean
): Promise<void> {
  if (simulateFailure) {
    throw new Error(
      `Simulated email delivery failure for recipient ${recipient} (${subject})`
    );
  }
  // Simulated successful delivery
}

export async function dispatchPendingNotifications(
  notificationIds: number[],
  options: NotificationDispatchOptions = {}
) {
  if (notificationIds.length === 0) {
    return [];
  }

  const shouldFail =
    options.simulateFailure === true ||
    process.env.SIMULATE_NOTIFICATION_FAILURE === "true";

  const results = [];

  for (const id of notificationIds) {
    const existing = await prisma.notification.findUnique({
      where: { id },
    });

    if (!existing || existing.status === NotificationStatus.SENT) {
      if (existing) results.push(existing);
      continue;
    }

    const attemptTime = new Date();

    try {
      await simulatedEmailAdapter(
        existing.recipient,
        existing.subject,
        existing.body,
        shouldFail
      );

      const updated = await prisma.notification.update({
        where: { id },
        data: {
          status: NotificationStatus.SENT,
          retryCount: { increment: 1 },
          lastAttemptAt: attemptTime,
          sentAt: attemptTime,
          lastError: null,
        },
      });
      results.push(updated);
    } catch (err) {
      const errorMessage =
        err instanceof Error ? err.message : "Unknown notification error";

      const updated = await prisma.notification.update({
        where: { id },
        data: {
          status: NotificationStatus.FAILED,
          retryCount: { increment: 1 },
          lastAttemptAt: attemptTime,
          lastError: errorMessage,
        },
      });
      results.push(updated);
    }
  }

  return results;
}

export async function getFailedNotifications() {
  return prisma.notification.findMany({
    where: { status: NotificationStatus.FAILED },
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

export async function retryNotificationById(
  notificationId: number,
  options: NotificationDispatchOptions = {}
) {
  const existing = await prisma.notification.findUnique({
    where: { id: notificationId },
  });

  if (!existing) {
    throw new AppError(404, "NOTIFICATION_NOT_FOUND", "Notification not found");
  }

  if (existing.status === NotificationStatus.SENT) {
    return existing;
  }

  const [updated] = await dispatchPendingNotifications(
    [notificationId],
    options
  );
  return updated;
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
