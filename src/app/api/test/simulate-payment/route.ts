import { NextRequest } from "next/server";
import { errorResponse, successResponse } from "@/lib/api-response";
import { requireAdminAuth } from "@/lib/auth";
import { simulatePaymentSchema } from "@/lib/validators/test.schema";
import { simulatePaymentScenario } from "@/services/test.service";

export async function POST(request: NextRequest) {
  try {
    requireAdminAuth(request);

    const body = await request.json();
    const validated = simulatePaymentSchema.parse(body);

    const result = await simulatePaymentScenario(validated);
    return successResponse(
      result,
      `Simulated payment scenario: ${validated.scenario}`
    );
  } catch (error) {
    return errorResponse(error);
  }
}
