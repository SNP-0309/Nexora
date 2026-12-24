import { NextRequest } from "next/server";
import { errorResponse, successResponse } from "@/backend/lib/api-response";
import { requireAdminAuth } from "@/backend/lib/auth";
import { duplicateLeadsTestSchema } from "@/backend/lib/validators/test.schema";
import { testDuplicateLeadsConcurrency } from "@/backend/services/test.service";

export async function POST(request: NextRequest) {
  try {
    requireAdminAuth(request);

    const body = await request.json().catch(() => ({}));
    const { serviceId, attempts } = duplicateLeadsTestSchema.parse(body);

    const result = await testDuplicateLeadsConcurrency(serviceId, attempts);
    return successResponse(
      result,
      "Duplicate enquiry concurrency test completed"
    );
  } catch (error) {
    return errorResponse(error);
  }
}
