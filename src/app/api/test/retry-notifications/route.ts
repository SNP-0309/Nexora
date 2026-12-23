import { NextRequest } from "next/server";
import { errorResponse, successResponse } from "@/lib/api-response";
import { requireAdminAuth } from "@/lib/auth";
import { retryAllFailedNotifications } from "@/services/notification.service";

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
