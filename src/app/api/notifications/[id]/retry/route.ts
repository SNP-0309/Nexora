import { NextRequest } from "next/server";
import { errorResponse, successResponse } from "@/lib/api-response";
import { requireAdminAuth } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { retryNotificationById } from "@/services/notification.service";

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

    const simulateFailure =
      request.headers.get("x-simulate-notification-failure") === "true";

    const updated = await retryNotificationById(notificationId, {
      simulateFailure,
    });

    return successResponse(
      updated,
      updated.status === "SENT"
        ? "Notification sent successfully"
        : "Notification retry failed"
    );
  } catch (error) {
    return errorResponse(error);
  }
}
