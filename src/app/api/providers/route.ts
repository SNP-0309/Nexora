import { errorResponse, successResponse } from "@/backend/lib/api-response";
import { listProviders } from "@/backend/services/dashboard.service";

export async function GET() {
  try {
    const providers = await listProviders();
    return successResponse(providers, "Providers fetched successfully");
  } catch (error) {
    return errorResponse(error);
  }
}
