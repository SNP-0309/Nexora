import { NextRequest } from "next/server";
import { errorResponse, successResponse } from "@/lib/api-response";
import { requireAdminAuth } from "@/lib/auth";
import { AppError } from "@/lib/errors";
import { getPaymentEvents } from "@/services/payment.service";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    requireAdminAuth(request);

    const { id } = await context.params;
    const paymentId = Number(id);
    if (!Number.isInteger(paymentId) || paymentId <= 0) {
      throw new AppError(400, "INVALID_PAYMENT_ID", "Invalid payment ID");
    }

    const data = await getPaymentEvents(paymentId);
    return successResponse(data, "Payment events fetched successfully");
  } catch (error) {
    return errorResponse(error);
  }
}
