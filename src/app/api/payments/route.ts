import { NextRequest } from "next/server";
import { errorResponse, successResponse } from "@/lib/api-response";
import { requireAdminAuth } from "@/lib/auth";
import { listPayments } from "@/services/payment.service";

export async function GET(request: NextRequest) {
  try {
    requireAdminAuth(request);

    const payments = await listPayments();
    return successResponse(payments, "Payments fetched successfully");
  } catch (error) {
    return errorResponse(error);
  }
}
