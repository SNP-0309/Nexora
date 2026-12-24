import { NextRequest } from "next/server";
import { errorResponse, successResponse } from "@/backend/lib/api-response";
import { requireAdminAuth } from "@/backend/lib/auth";
import { getQuotaSnapshot } from "@/backend/services/test.service";

export async function GET(request: NextRequest) {
  try {
    requireAdminAuth(request);

    const snapshot = await getQuotaSnapshot();
    return successResponse(snapshot, "Quota snapshot fetched successfully");
  } catch (error) {
    return errorResponse(error);
  }
}
