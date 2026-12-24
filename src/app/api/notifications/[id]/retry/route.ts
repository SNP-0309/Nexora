import { NextRequest } from "next/server";
import { errorResponse, successResponse } from "@/backend/lib/api-response";
import { requireAdminAuth } from "@/backend/lib/auth";
import { AppError } from "@/backend/lib/errors";
import { retryNotificationById } from "@/backend/services/notification.service";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    requireAdminAuth(request);

    const { id } = await context.params;
    const notificationId = Number(id);
    if (!Number.isInteger(notificationId) || notificationId <= 0) {
      throw new AppError(
        400,
        "INVALID_NOTIFICATION_ID",
        "Invalid notification ID"
      );
    }

    const result = await retryNotificationById(notificationId);

    if (result.alreadySent) {
      return successResponse(
        result.notification,
        "Notification was already sent; no duplicate email dispatched"
      );
    }

    return successResponse(
      result.notification,
      result.notification.status === "SENT"
        ? "Notification sent successfully"
        : "Notification retry failed"
    );
  } catch (error) {
    return errorResponse(error);
  }
}
