import { LeadStatus } from "@prisma/client";
import { prisma } from "@/backend/lib/db";
import { AppError } from "@/backend/lib/errors";
import { acquireAllocationQuotaLock } from "@/backend/lib/utils/locks";
import { normalizeMobileNumber } from "@/backend/lib/utils/phone";
import { CreateLeadInput } from "@/backend/lib/validators/lead.schema";
import { allocateLeadInTransaction } from "./allocation.service";
import {
  dispatchPendingNotifications,
  NotificationDispatchOptions,
} from "./notification.service";

export async function createAndDistributeLead(
  input: CreateLeadInput,
  notificationOptions: NotificationDispatchOptions = {}
) {
  const normalizedMobile = normalizeMobileNumber(input.mobileNumber);

  const txResult = await prisma.$transaction(
    async (tx) => {
      await acquireAllocationQuotaLock(tx);

      const service = await tx.service.findUnique({
        where: { id: input.serviceId },
      });

      if (!service) {
        throw new AppError(404, "SERVICE_NOT_FOUND", "Selected service not found");
      }

      if (!service.isActive) {
        throw new AppError(
          422,
          "SERVICE_INACTIVE",
          "Selected service is currently inactive"
        );
      }

      const existingDuplicate = await tx.lead.findUnique({
        where: {
          normalizedMobile_serviceId: {
            normalizedMobile,
            serviceId: input.serviceId,
          },
        },
      });

      if (existingDuplicate) {
        throw new AppError(
          409,
          "DUPLICATE_LEAD",
          "Duplicate enquiry: this mobile number has already submitted an enquiry for the selected service"
        );
      }

      const lead = await tx.lead.create({
        data: {
          customerName: input.customerName,
          mobileNumber: input.mobileNumber,
          normalizedMobile,
          city: input.city,
          serviceId: input.serviceId,
          description: input.description,
          status: LeadStatus.PENDING,
        },
      });

      const allocation = await allocateLeadInTransaction(tx, lead, service.name);

      return {
        leadId: lead.id,
        allocation,
      };
    },
    { maxWait: 30000, timeout: 60000 }
  );

  // Dispatch notifications outside the allocation transaction so notification
  // failures never roll back a saved lead or its provider assignments.
  if (txResult.allocation.notificationIds.length > 0) {
    await dispatchPendingNotifications(
      txResult.allocation.notificationIds,
      notificationOptions
    );
  }

  const fullLead = await prisma.lead.findUniqueOrThrow({
    where: { id: txResult.leadId },
    include: {
      service: { select: { id: true, name: true } },
      leadAssignments: {
        include: {
          provider: { select: { id: true, name: true, email: true } },
        },
        orderBy: { providerId: "asc" },
      },
      notifications: {
        select: {
          id: true,
          providerId: true,
          status: true,
          retryCount: true,
          lastError: true,
        },
        orderBy: { providerId: "asc" },
      },
    },
  });

  return {
    lead: fullLead,
    allocationStatus: fullLead.status,
    pendingReason: fullLead.pendingReason,
    assignedProviders: fullLead.leadAssignments.map((a) => ({
      providerId: a.provider.id,
      name: a.provider.name,
      email: a.provider.email,
      isMandatory: a.isMandatory,
      assignedAt: a.assignedAt,
    })),
  };
}

export async function retryPendingLeadAllocation(
  leadId: number,
  notificationOptions: NotificationDispatchOptions = {}
) {
  const txResult = await prisma.$transaction(
    async (tx) => {
      await acquireAllocationQuotaLock(tx);

      const lead = await tx.lead.findUnique({
        where: { id: leadId },
        include: {
          service: true,
          leadAssignments: true,
        },
      });

      if (!lead) {
        throw new AppError(404, "LEAD_NOT_FOUND", "Lead not found");
      }

      if (
        lead.status === LeadStatus.ALLOCATED ||
        lead.leadAssignments.length > 0
      ) {
        return {
          alreadyAllocated: true,
          leadId: lead.id,
          allocation: null,
        };
      }

      const allocation = await allocateLeadInTransaction(
        tx,
        lead,
        lead.service.name
      );

      return {
        alreadyAllocated: false,
        leadId: lead.id,
        allocation,
      };
    },
    { maxWait: 30000, timeout: 60000 }
  );

  if (
    txResult.allocation &&
    txResult.allocation.notificationIds.length > 0
  ) {
    await dispatchPendingNotifications(
      txResult.allocation.notificationIds,
      notificationOptions
    );
  }

  const updatedLead = await prisma.lead.findUniqueOrThrow({
    where: { id: txResult.leadId },
    include: {
      service: { select: { id: true, name: true } },
      leadAssignments: {
        include: {
          provider: { select: { id: true, name: true, email: true } },
        },
        orderBy: { providerId: "asc" },
      },
    },
  });

  return {
    alreadyAllocated: txResult.alreadyAllocated,
    lead: updatedLead,
  };
}

export async function retryAllPendingAllocations(
  notificationOptions: NotificationDispatchOptions = {},
  limit = 20
) {
  const pendingLeads = await prisma.lead.findMany({
    where: { status: LeadStatus.PENDING },
    select: { id: true },
    orderBy: { createdAt: "asc" },
    take: limit,
  });

  const results = [];
  for (const item of pendingLeads) {
    const result = await retryPendingLeadAllocation(
      item.id,
      notificationOptions
    );
    results.push(result);
  }

  return {
    totalProcessed: results.length,
    allocatedCount: results.filter(
      (r) => r.lead.status === LeadStatus.ALLOCATED
    ).length,
    stillPendingCount: results.filter(
      (r) => r.lead.status === LeadStatus.PENDING
    ).length,
    results,
  };
}
