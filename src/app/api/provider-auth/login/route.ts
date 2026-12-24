import { NextRequest } from "next/server";
import { z } from "zod";
import { errorResponse, successResponse } from "@/backend/lib/api-response";
import { createProviderSessionToken } from "@/backend/lib/auth";
import { prisma } from "@/backend/lib/db";
import { AppError } from "@/backend/lib/errors";

const providerLoginSchema = z.object({
  email: z
    .string({ required_error: "Email is required" })
    .trim()
    .email("Enter a valid provider email"),
});

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { email } = providerLoginSchema.parse(body);

    const provider = await prisma.provider.findUnique({
      where: { email: email.toLowerCase() },
      select: {
        id: true,
        name: true,
        email: true,
        isActive: true,
      },
    });

    if (!provider) {
      throw new AppError(
        404,
        "PROVIDER_NOT_FOUND",
        "No provider found with that email"
      );
    }

    const token = createProviderSessionToken(provider.id, provider.email);

    return successResponse(
      {
        token,
        provider,
      },
      `Signed in as ${provider.name}`
    );
  } catch (error) {
    return errorResponse(error);
  }
}
