import { NextRequest } from "next/server";
import { z } from "zod";
import { errorResponse, successResponse } from "@/backend/lib/api-response";
import { requireAdminAuth } from "@/backend/lib/auth";
import { prisma } from "@/backend/lib/db";
import { AppError } from "@/backend/lib/errors";
import { getProviderById } from "@/backend/services/dashboard.service";

const updateProviderStatusSchema = z.object({
  isActive: z.boolean({ required_error: "isActive boolean is required" }),
});

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const providerId = Number(id);
    if (!Number.isInteger(providerId) || providerId <= 0) {
      throw new AppError(400, "INVALID_PROVIDER_ID", "Invalid provider ID");
    }

    const provider = await getProviderById(providerId);
    return successResponse(provider, "Provider fetched successfully");
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    requireAdminAuth(request);

    const { id } = await context.params;
    const providerId = Number(id);
    if (!Number.isInteger(providerId) || providerId <= 0) {
      throw new AppError(400, "INVALID_PROVIDER_ID", "Invalid provider ID");
    }

    const body = await request.json();
    const { isActive } = updateProviderStatusSchema.parse(body);

    const existing = await prisma.provider.findUnique({
      where: { id: providerId },
    });
    if (!existing) {
      throw new AppError(404, "PROVIDER_NOT_FOUND", "Provider not found");
    }

    await prisma.provider.update({
      where: { id: providerId },
      data: { isActive },
    });

    const updated = await getProviderById(providerId);
    return successResponse(
      updated,
      `Provider ${updated.name} marked ${isActive ? "Active" : "Inactive"}`
    );
  } catch (error) {
    return errorResponse(error);
  }
}
