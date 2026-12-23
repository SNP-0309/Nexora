import { NextRequest } from "next/server";
import { errorResponse, successResponse } from "@/lib/api-response";
import { requireAdminAuth } from "@/lib/auth";
import { runDatabaseIntegrityChecks } from "@/services/test.service";

export async function GET(request: NextRequest) {
  try {
    requireAdminAuth(request);

    const report = await runDatabaseIntegrityChecks();
    return successResponse(report, "Database integrity check completed");
  } catch (error) {
    return errorResponse(error);
  }
}
