import { NextRequest } from "next/server";
import { errorResponse, successResponse } from "@/backend/lib/api-response";
import { requireAdminAuth } from "@/backend/lib/auth";
import { getFailedNotifications } from "@/backend/services/notification.service";

export async function GET(request: NextRequest) {
  try {
    requireAdminAuth(request);

    const notifications = await getFailedNotifications();
    return successResponse(
      { count: notifications.length, notifications },
      "Failed notifications fetched successfully"
    );
  } catch (error) {
    return errorResponse(error);
  }
}
