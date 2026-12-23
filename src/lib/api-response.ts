import { NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { ZodError } from "zod";
import { isAppError } from "./errors";

export function successResponse<T>(
  data: T,
  message = "Success",
  status = 200
) {
  return NextResponse.json(
    {
      success: true,
      message,
      data,
    },
    { status }
  );
}

export function errorResponse(
  error: unknown,
  fallbackMessage = "Internal server error"
) {
  if (isAppError(error)) {
    const payload: Record<string, unknown> = {
      success: false,
      message: error.message,
      code: error.code,
    };
    if (error.details !== undefined) {
      payload.details = error.details;
    }
    return NextResponse.json(payload, { status: error.statusCode });
  }

  if (error instanceof ZodError) {
    return NextResponse.json(
      {
        success: false,
        message: "Validation failed",
        code: "VALIDATION_ERROR",
        details: error.errors.map((e) => ({
          path: e.path.join("."),
          message: e.message,
        })),
      },
      { status: 422 }
    );
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") {
      return NextResponse.json(
        {
          success: false,
          message: "Resource already exists",
          code: "CONFLICT",
        },
        { status: 409 }
      );
    }
    if (error.code === "P2025") {
      return NextResponse.json(
        {
          success: false,
          message: "Requested resource was not found",
          code: "NOT_FOUND",
        },
        { status: 404 }
      );
    }
  }

  if (error instanceof SyntaxError) {
    return NextResponse.json(
      {
        success: false,
        message: "Invalid JSON request body",
        code: "INVALID_JSON",
      },
      { status: 400 }
    );
  }

  // Never expose internal stack traces, DB credentials, or secrets
  console.error("Unhandled API error:", error instanceof Error ? error.message : "Unknown error");
  return NextResponse.json(
    {
      success: false,
      message: fallbackMessage,
      code: "INTERNAL_SERVER_ERROR",
    },
    { status: 500 }
  );
}
