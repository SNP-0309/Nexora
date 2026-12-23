import { NextRequest } from "next/server";
import { errorResponse, successResponse } from "@/lib/api-response";
import { requireAdminAuth } from "@/lib/auth";
import { generateLeadsSchema } from "@/lib/validators/test.schema";
import { generateConcurrentLeads } from "@/services/test.service";

export async function POST(request: NextRequest) {
  try {
    requireAdminAuth(request);

    const body = await request.json();
    const { count, serviceId, simulateNotificationFailure } =
      generateLeadsSchema.parse(body);

    const result = await generateConcurrentLeads(
      count,
      serviceId,
      simulateNotificationFailure
    );

    return successResponse(
      result,
      `Generated ${count} concurrent lead submissions for service ${serviceId}`
    );
  } catch (error) {
    return errorResponse(error);
  }
}
