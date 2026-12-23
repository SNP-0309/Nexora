import { errorResponse, successResponse } from "@/lib/api-response";
import { prisma } from "@/lib/db";

export async function GET() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return successResponse({ status: "ok", database: "connected" }, "Healthy");
  } catch (error) {
    return errorResponse(error);
  }
}
