import { errorResponse, successResponse } from "@/backend/lib/api-response";
import { prisma } from "@/backend/lib/db";

export async function GET() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return successResponse({ status: "ok", database: "connected" }, "Healthy");
  } catch (error) {
    return errorResponse(error);
  }
}
