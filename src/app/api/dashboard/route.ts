import { NextRequest } from "next/server";
import { errorResponse, successResponse } from "@/backend/lib/api-response";
import { requireAdminAuth } from "@/backend/lib/auth";
import { paginationSearchSchema } from "@/backend/lib/validators/lead.schema";
import { getDashboardSummary } from "@/backend/services/dashboard.service";

export async function GET(request: NextRequest) {
  try {
    requireAdminAuth(request);

    const { searchParams } = new URL(request.url);
    const query = paginationSearchSchema.parse({
      search: searchParams.get("search") ?? undefined,
      serviceId: searchParams.get("serviceId") ?? undefined,
      page: searchParams.get("page") ?? undefined,
      limit: searchParams.get("limit") ?? undefined,
      sortOrder: searchParams.get("sortOrder") ?? undefined,
    });

    const dashboard = await getDashboardSummary(query);
    return successResponse(dashboard, "Dashboard data fetched successfully");
  } catch (error) {
    return errorResponse(error, "Failed to fetch dashboard data - try again");
  }
}
