import { NextRequest } from "next/server";
import { errorResponse, successResponse } from "@/backend/lib/api-response";
import { requireAdminAuth } from "@/backend/lib/auth";
import { AppError } from "@/backend/lib/errors";
import { retryPendingLeadAllocation } from "@/backend/services/lead.service";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    requireAdminAuth(request);

    const { id } = await context.params;
    const leadId = Number(id);
    if (!Number.isInteger(leadId) || leadId <= 0) {
      throw new AppError(400, "INVALID_LEAD_ID", "Invalid lead ID");
    }

    const simulateFailure =
      request.headers.get("x-simulate-notification-failure") === "true";

    const result = await retryPendingLeadAllocation(leadId, {
      simulateFailure,
    });

    return successResponse(
      result,
      result.alreadyAllocated
        ? "Lead is already allocated"
        : result.lead.status === "ALLOCATED"
          ? "Lead allocated successfully on retry"
          : "Lead remains PENDING after retry"
    );
  } catch (error) {
    return errorResponse(error);
  }
}
