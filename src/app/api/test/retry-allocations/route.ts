import { NextRequest } from "next/server";
import { errorResponse, successResponse } from "@/lib/api-response";
import { requireAdminAuth } from "@/lib/auth";
import { retryAllPendingAllocations } from "@/services/lead.service";

export async function POST(request: NextRequest) {
  try {
    requireAdminAuth(request);

    const simulateFailure =
      request.headers.get("x-simulate-notification-failure") === "true";

    const result = await retryAllPendingAllocations({ simulateFailure });
    return successResponse(result, "Pending lead allocations retry completed");
  } catch (error) {
    return errorResponse(error);
  }
}
