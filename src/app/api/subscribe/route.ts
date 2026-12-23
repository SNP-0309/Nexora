import { NextRequest } from "next/server";
import { errorResponse, successResponse } from "@/lib/api-response";
import { requireAdminAuth } from "@/lib/auth";
import { subscribeSchema } from "@/lib/validators/payment.schema";
import { createSubscriptionPayment } from "@/services/payment.service";

export async function POST(request: NextRequest) {
  try {
    requireAdminAuth(request);

    const body = await request.json();
    const { providerId } = subscribeSchema.parse(body);

    const payment = await createSubscriptionPayment(providerId);
    return successResponse(
      payment,
      "Subscription payment initiated with PENDING status",
      201
    );
  } catch (error) {
    return errorResponse(error);
  }
}
