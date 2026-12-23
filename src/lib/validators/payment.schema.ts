import { z } from "zod";

export const subscribeSchema = z.object({
  providerId: z.coerce
    .number({ invalid_type_error: "providerId must be a number" })
    .int("providerId must be an integer")
    .positive("providerId must be positive"),
});

export const paymentWebhookSchema = z.object({
  eventId: z
    .string({ required_error: "eventId is required" })
    .trim()
    .min(1, "eventId cannot be empty")
    .max(128, "eventId is too long"),
  paymentId: z
    .string({ required_error: "paymentId is required" })
    .trim()
    .min(1, "paymentId cannot be empty")
    .max(128, "paymentId is too long"),
  status: z.enum(["SUCCESS", "FAILED"], {
    required_error: "status is required",
    invalid_type_error: "status must be SUCCESS or FAILED",
  }),
});

export type SubscribeInput = z.infer<typeof subscribeSchema>;
export type PaymentWebhookInput = z.infer<typeof paymentWebhookSchema>;
