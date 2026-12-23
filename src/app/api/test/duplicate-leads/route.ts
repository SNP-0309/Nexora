import { NextRequest } from "next/server";
import { errorResponse, successResponse } from "@/lib/api-response";
import { requireAdminAuth } from "@/lib/auth";
import { duplicateLeadsTestSchema } from "@/lib/validators/test.schema";
import { testDuplicateLeadsConcurrency } from "@/services/test.service";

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
