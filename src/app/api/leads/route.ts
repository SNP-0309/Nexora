import { NextRequest } from "next/server";
import { errorResponse, successResponse } from "@/backend/lib/api-response";
import { createLeadSchema } from "@/backend/lib/validators/lead.schema";
import { createAndDistributeLead } from "@/backend/services/lead.service";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const validated = createLeadSchema.parse(body);

    const result = await createAndDistributeLead(validated);

    const message =
      result.allocationStatus === "ALLOCATED"
        ? "Lead created and allocated successfully"
        : "Lead created with PENDING status";

    return successResponse(result, message, 201);
  } catch (error) {
    return errorResponse(error);
  }
}
