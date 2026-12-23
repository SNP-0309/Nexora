import { errorResponse, successResponse } from "@/lib/api-response";
import { listServices } from "@/services/dashboard.service";

export async function GET() {
  try {
    const services = await listServices();
    return successResponse(services, "Services fetched successfully");
  } catch (error) {
    return errorResponse(error);
  }
}
