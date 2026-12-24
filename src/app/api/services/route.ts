import { errorResponse, successResponse } from "@/backend/lib/api-response";
import { listServices } from "@/backend/services/dashboard.service";

export async function GET() {
  try {
    const services = await listServices();
    return successResponse(services, "Services fetched successfully");
  } catch (error) {
    return errorResponse(error);
  }
}
