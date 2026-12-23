import { NextRequest } from "next/server";
import { errorResponse, successResponse } from "@/lib/api-response";
import { createLeadSchema } from "@/lib/validators/lead.schema";
import { createAndDistributeLead } from "@/services/lead.service";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const validated = createLeadSchema.parse(body);

    const simulateFailure =
      request.headers.get("x-simulate-notification-failure") === "true";

    const result = await createAndDistributeLead(validated, {
      simulateFailure,
    });

    const message =
      result.allocationStatus === "ALLOCATED"
        ? "Lead created and allocated successfully"
        : "Lead created with PENDING status";

    return successResponse(result, message, 201);
  } catch (error) {
    return errorResponse(error);
  }
}
