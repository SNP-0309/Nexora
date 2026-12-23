import {
  LeadStatus,
  NotificationChannel,
  NotificationStatus,
  Prisma,
} from "@prisma/client";

export interface AllocationResult {
  allocated: boolean;
  pendingReason: string | null;
  assignedProviders: Array<{
    id: number;
    name: string;
    email: string;
    isMandatory: boolean;
  }>;
  notificationIds: number[];
}

interface CandidateProvider {
  providerId: number;
  name: string;
  email: string;
  isActive: boolean;
  isMandatory: boolean;
  activeQuotaPeriod: {
    id: number;
    quotaLimit: number;
    usedLeads: number;
  } | null;
}

function hasAvailableQuota(candidate: CandidateProvider): boolean {
  if (!candidate.isActive || !candidate.activeQuotaPeriod) {
    return false;
  }
  return (
    candidate.activeQuotaPeriod.usedLeads < candidate.activeQuotaPeriod.quotaLimit
  );
}

/**
 * Selects `count` providers from `optionalCandidates` using persistent round-robin
 * starting strictly after `lastProviderId`.
 */
function selectRoundRobinProviders(
  optionalCandidates: CandidateProvider[],
  lastProviderId: number | null,
  count: number
): CandidateProvider[] {
  if (count <= 0) return [];

  const sorted = [...optionalCandidates].sort(
    (a, b) => a.providerId - b.providerId
  );
  const n = sorted.length;
  if (n === 0) return [];

  let startIndex = 0;
  if (lastProviderId !== null) {
    const lastIdx = sorted.findIndex((c) => c.providerId > lastProviderId);
    startIndex = lastIdx === -1 ? 0 : lastIdx;
  }

  const selected: CandidateProvider[] = [];
  for (let offset = 0; offset < n && selected.length < count; offset++) {
    const candidate = sorted[(startIndex + offset) % n];
    if (hasAvailableQuota(candidate)) {
      selected.push(candidate);
    }
  }

  return selected;
}

/**
 * Executes the exact lead distribution rules inside an active Prisma transaction
 * that already holds `pg_advisory_xact_lock`.
 */
export async function allocateLeadInTransaction(
  tx: Prisma.TransactionClient,
  lead: {
    id: number;
    customerName: string;
    mobileNumber: string;
    city: string;
    serviceId: number;
    description: string;
  },
  serviceName: string
): Promise<AllocationResult> {
  const providerServices = await tx.providerService.findMany({
    where: { serviceId: lead.serviceId },
    orderBy: { providerId: "asc" },
    include: {
      provider: {
        include: {
          quotaPeriods: {
            where: { isActive: true },
            orderBy: { createdAt: "desc" },
            take: 1,
          },
        },
      },
    },
  });

  const candidates: CandidateProvider[] = providerServices.map((ps) => ({
    providerId: ps.provider.id,
    name: ps.provider.name,
    email: ps.provider.email,
    isActive: ps.provider.isActive,
    isMandatory: ps.isMandatory,
    activeQuotaPeriod: ps.provider.quotaPeriods[0]
      ? {
          id: ps.provider.quotaPeriods[0].id,
          quotaLimit: ps.provider.quotaPeriods[0].quotaLimit,
          usedLeads: ps.provider.quotaPeriods[0].usedLeads,
        }
      : null,
  }));

  const mandatoryCandidates = candidates.filter((c) => c.isMandatory);
  const optionalCandidates = candidates.filter((c) => !c.isMandatory);

  // 1. Validate all mandatory providers (never substitute an unavailable mandatory provider)
  for (const mandatory of mandatoryCandidates) {
    if (!mandatory.isActive) {
      const reason = `Mandatory provider ${mandatory.name} (ID ${mandatory.providerId}) is inactive`;
      await tx.lead.update({
        where: { id: lead.id },
        data: { status: LeadStatus.PENDING, pendingReason: reason },
      });
      return {
        allocated: false,
        pendingReason: reason,
        assignedProviders: [],
        notificationIds: [],
      };
    }

    if (
      !mandatory.activeQuotaPeriod ||
      mandatory.activeQuotaPeriod.usedLeads >=
        mandatory.activeQuotaPeriod.quotaLimit
    ) {
      const reason = `Mandatory provider ${mandatory.name} (ID ${mandatory.providerId}) has exhausted their quota`;
      await tx.lead.update({
        where: { id: lead.id },
        data: { status: LeadStatus.PENDING, pendingReason: reason },
      });
      return {
        allocated: false,
        pendingReason: reason,
        assignedProviders: [],
        notificationIds: [],
      };
    }
  }

  // 2. Select remaining providers to reach exactly 3 distinct providers
  const TOTAL_REQUIRED = 3;
  const additionalNeeded = TOTAL_REQUIRED - mandatoryCandidates.length;

  const rotation = await tx.allocationRotation.findUnique({
    where: { serviceId: lead.serviceId },
  });

  const selectedOptional = selectRoundRobinProviders(
    optionalCandidates,
    rotation?.lastProviderId ?? null,
    additionalNeeded
  );

  if (selectedOptional.length < additionalNeeded) {
    const reason = `Insufficient eligible providers with available quota for ${serviceName} (required ${TOTAL_REQUIRED}, available ${
      mandatoryCandidates.length + selectedOptional.length
    })`;
    await tx.lead.update({
      where: { id: lead.id },
      data: { status: LeadStatus.PENDING, pendingReason: reason },
    });
    return {
      allocated: false,
      pendingReason: reason,
      assignedProviders: [],
      notificationIds: [],
    };
  }

  const finalSelection = [...mandatoryCandidates, ...selectedOptional];

  // 3. Persist assignments, increment quota, update rotation, update lead, create notification outbox
  const assignments = await tx.leadAssignment.createManyAndReturn({
    data: finalSelection.map((selected) => ({
      leadId: lead.id,
      providerId: selected.providerId,
      quotaPeriodId: selected.activeQuotaPeriod!.id,
      isMandatory: selected.isMandatory,
    })),
  });

  const quotaPeriodIds = finalSelection.map((s) => s.activeQuotaPeriod!.id);
  const assignmentByProviderId = new Map(
    assignments.map((a) => [a.providerId, a.id])
  );

  const [, createdNotifications] = await Promise.all([
    tx.providerQuotaPeriod.updateMany({
      where: { id: { in: quotaPeriodIds } },
      data: { usedLeads: { increment: 1 } },
    }),
    tx.notification.createManyAndReturn({
      data: finalSelection.map((selected) => ({
        leadId: lead.id,
        providerId: selected.providerId,
        leadAssignmentId: assignmentByProviderId.get(selected.providerId)!,
        channel: NotificationChannel.EMAIL,
        recipient: selected.email,
        subject: `New Lead Assigned: ${serviceName} - ${lead.city}`,
        body: `Hello ${selected.name}, a new lead (#${lead.id}) from ${lead.customerName} (${lead.mobileNumber}) in ${lead.city} has been assigned to you: "${lead.description}".`,
        status: NotificationStatus.PENDING,
      })),
      select: { id: true },
    }),
    selectedOptional.length > 0
      ? tx.allocationRotation.upsert({
          where: { serviceId: lead.serviceId },
          update: {
            lastProviderId:
              selectedOptional[selectedOptional.length - 1].providerId,
          },
          create: {
            serviceId: lead.serviceId,
            lastProviderId:
              selectedOptional[selectedOptional.length - 1].providerId,
          },
        })
      : Promise.resolve(),
    tx.lead.update({
      where: { id: lead.id },
      data: {
        status: LeadStatus.ALLOCATED,
        pendingReason: null,
        allocatedAt: new Date(),
      },
    }),
  ]);

  const notificationIds = createdNotifications.map((n) => n.id);

  return {
    allocated: true,
    pendingReason: null,
    assignedProviders: finalSelection.map((p) => ({
      id: p.providerId,
      name: p.name,
      email: p.email,
      isMandatory: p.isMandatory,
    })),
    notificationIds,
  };
}
