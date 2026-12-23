import { NextRequest } from "next/server";
import { errorResponse, successResponse } from "@/lib/api-response";
import { AppError } from "@/lib/errors";
import { getProviderById } from "@/services/dashboard.service";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const providerId = Number(id);
    if (!Number.isInteger(providerId) || providerId <= 0) {
      throw new AppError(400, "INVALID_PROVIDER_ID", "Invalid provider ID");
    }

    const provider = await getProviderById(providerId);
    return successResponse(provider, "Provider fetched successfully");
  } catch (error) {
    return errorResponse(error);
  }
}
