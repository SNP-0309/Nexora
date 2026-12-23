import { z } from "zod";

export const createLeadSchema = z.object({
  customerName: z
    .string({ required_error: "Customer name is required" })
    .trim()
    .min(2, "Customer name must be at least 2 characters")
    .max(120, "Customer name must not exceed 120 characters"),
  mobileNumber: z
    .string({ required_error: "Mobile number is required" })
    .trim()
    .min(10, "Mobile number must be at least 10 characters")
    .max(20, "Mobile number must not exceed 20 characters"),
  city: z
    .string({ required_error: "City is required" })
    .trim()
    .min(2, "City must be at least 2 characters")
    .max(80, "City must not exceed 80 characters"),
  serviceId: z.coerce
    .number({ invalid_type_error: "serviceId must be a number" })
    .int("serviceId must be an integer")
    .positive("serviceId must be positive"),
  description: z
    .string({ required_error: "Description is required" })
    .trim()
    .min(5, "Description must be at least 5 characters")
    .max(1000, "Description must not exceed 1000 characters"),
});

export const paginationSearchSchema = z.object({
  search: z.string().trim().optional(),
  serviceId: z.coerce.number().int().positive().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});

export type CreateLeadInput = z.infer<typeof createLeadSchema>;
export type PaginationSearchInput = z.infer<typeof paginationSearchSchema>;
