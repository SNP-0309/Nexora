import { NextRequest } from "next/server";
import { errorResponse, successResponse } from "@/backend/lib/api-response";
import { requireAdminAuth } from "@/backend/lib/auth";
import { retryAllFailedNotifications } from "@/backend/services/notification.service";

export async function POST(request: NextRequest) {
  try {
    requireAdminAuth(request);

    const simulateFailure =
      request.headers.get("x-simulate-notification-failure") === "true";

    const result = await retryAllFailedNotifications({ simulateFailure });
    return successResponse(result, "Failed notifications retry completed");
  } catch (error) {
    return errorResponse(error);
  }
}
