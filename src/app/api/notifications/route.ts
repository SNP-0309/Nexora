import { NextRequest } from "next/server";
import { NotificationStatus } from "@prisma/client";
import { errorResponse, successResponse } from "@/backend/lib/api-response";
import { requireAdminAuth } from "@/backend/lib/auth";
import { AppError } from "@/backend/lib/errors";
import { listNotifications } from "@/backend/services/notification.service";

export async function GET(request: NextRequest) {
  try {
    requireAdminAuth(request);

    const { searchParams } = new URL(request.url);
    const statusParam = searchParams.get("status")?.toUpperCase();

    let statusFilter: NotificationStatus | undefined;
    if (statusParam) {
      if (
        !Object.values(NotificationStatus).includes(
          statusParam as NotificationStatus
        )
      ) {
        throw new AppError(
          400,
          "INVALID_STATUS",
          "status must be PENDING, PROCESSING, SENT, or FAILED"
        );
      }
      statusFilter = statusParam as NotificationStatus;
    }

    const notifications = await listNotifications(statusFilter);
    return successResponse(
      { count: notifications.length, notifications },
      "Notifications fetched successfully"
    );
  } catch (error) {
    return errorResponse(error);
  }
}
