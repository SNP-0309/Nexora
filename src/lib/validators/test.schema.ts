import { z } from "zod";

export const generateLeadsSchema = z.object({
  count: z.union([z.literal(1), z.literal(10), z.literal(20)], {
    errorMap: () => ({ message: "count must be 1, 10, or 20" }),
  }),
  serviceId: z.coerce
    .number({ invalid_type_error: "serviceId must be a number" })
    .int("serviceId must be an integer")
    .positive("serviceId must be positive"),
  simulateNotificationFailure: z.boolean().optional().default(false),
});

export const simulatePaymentSchema = z.object({
  providerId: z.coerce.number().int().positive().optional(),
  paymentId: z.string().trim().min(1).optional(),
  scenario: z.enum([
    "SUCCESS",
    "FAILED",
    "DUPLICATE_WEBHOOK",
    "INVALID_SIGNATURE",
  ]),
});

export type GenerateLeadsInput = z.infer<typeof generateLeadsSchema>;
export type SimulatePaymentInput = z.infer<typeof simulatePaymentSchema>;
