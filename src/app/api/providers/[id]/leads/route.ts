import { NextRequest } from "next/server";
import { errorResponse, successResponse } from "@/lib/api-response";
import { requireAdminAuth } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { paginationSearchSchema } from "@/lib/validators/lead.schema";
import { getProviderLeads } from "@/services/dashboard.service";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    requireAdminAuth(request);

    const { id } = await context.params;
    const providerId = Number(id);
    if (!Number.isInteger(providerId) || providerId <= 0) {
      throw new AppError(400, "INVALID_PROVIDER_ID", "Invalid provider ID");
    }

    const { searchParams } = new URL(request.url);
    const query = paginationSearchSchema.parse({
      search: searchParams.get("search") ?? undefined,
      serviceId: searchParams.get("serviceId") ?? undefined,
      page: searchParams.get("page") ?? undefined,
      limit: searchParams.get("limit") ?? undefined,
      sortOrder: searchParams.get("sortOrder") ?? undefined,
    });

    const data = await getProviderLeads(providerId, query);
    return successResponse(data, "Provider leads fetched successfully");
  } catch (error) {
    return errorResponse(error);
  }
}
