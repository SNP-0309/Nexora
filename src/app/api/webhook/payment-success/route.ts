import { NextRequest } from "next/server";
import { errorResponse, successResponse } from "@/backend/lib/api-response";
import { processPaymentWebhook } from "@/backend/services/payment.service";

export async function POST(request: NextRequest) {
  try {
    const rawBody = await request.text();
    const signature = request.headers.get("x-webhook-signature");

    const result = await processPaymentWebhook(rawBody, signature);
    return successResponse(result, result.message);
  } catch (error) {
    return errorResponse(error);
  }
}
