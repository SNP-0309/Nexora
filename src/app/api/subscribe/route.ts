import { NextRequest } from "next/server";
import { errorResponse, successResponse } from "@/backend/lib/api-response";
import { requireProviderOrAdminAuth } from "@/backend/lib/auth";
import { subscribeSchema } from "@/backend/lib/validators/payment.schema";
import { createSubscriptionPayment } from "@/backend/services/payment.service";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { providerId } = subscribeSchema.parse(body);

    requireProviderOrAdminAuth(request, providerId);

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
