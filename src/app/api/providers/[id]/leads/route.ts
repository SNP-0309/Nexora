import { NextRequest } from "next/server";
import { errorResponse, successResponse } from "@/backend/lib/api-response";
import { requireProviderOrAdminAuth } from "@/backend/lib/auth";
import { AppError } from "@/backend/lib/errors";
import { paginationSearchSchema } from "@/backend/lib/validators/lead.schema";
import { getProviderLeads } from "@/backend/services/dashboard.service";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const providerId = Number(id);
    if (!Number.isInteger(providerId) || providerId <= 0) {
      throw new AppError(400, "INVALID_PROVIDER_ID", "Invalid provider ID");
    }

    requireProviderOrAdminAuth(request, providerId);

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
