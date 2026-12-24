import { LeadStatus, Prisma } from "@prisma/client";
import { prisma } from "@/backend/lib/db";
import { AppError } from "@/backend/lib/errors";
import { PaginationSearchInput } from "@/backend/lib/validators/lead.schema";

export async function listServices() {
  return prisma.service.findMany({
    orderBy: { id: "asc" },
    include: {
      providerServices: {
        include: {
          provider: {
            select: { id: true, name: true, isActive: true },
          },
        },
        orderBy: { providerId: "asc" },
      },
    },
  });
}

export async function listProviders() {
  const providers = await prisma.provider.findMany({
    orderBy: { id: "asc" },
    include: {
      providerServices: {
        include: {
          service: { select: { id: true, name: true } },
        },
        orderBy: { serviceId: "asc" },
      },
      quotaPeriods: {
        where: { isActive: true },
        orderBy: { createdAt: "desc" },
        take: 1,
      },
      subscriptions: {
        orderBy: { createdAt: "desc" },
        take: 1,
      },
      _count: {
        select: { leadAssignments: true },
      },
    },
  });

  return providers.map((p) => {
    const activeQuota = p.quotaPeriods[0] ?? null;
    const subscription = p.subscriptions[0] ?? null;
    return {
      id: p.id,
      name: p.name,
      email: p.email,
      phone: p.phone,
      isActive: p.isActive,
      servicesOffered: p.providerServices.map((ps) => ({
        serviceId: ps.service.id,
        serviceName: ps.service.name,
        isMandatory: ps.isMandatory,
      })),
      monthlyQuota: activeQuota?.quotaLimit ?? 0,
      usedQuota: activeQuota?.usedLeads ?? 0,
      remainingQuota: activeQuota
        ? Math.max(0, activeQuota.quotaLimit - activeQuota.usedLeads)
        : 0,
      totalLeadsReceived: p._count.leadAssignments,
      subscriptionStatus: subscription?.status ?? "INACTIVE",
      currentPeriodStart: activeQuota?.periodStart ?? null,
      currentPeriodEnd: activeQuota?.periodEnd ?? null,
    };
  });
}

export async function getProviderById(providerId: number) {
  const provider = await prisma.provider.findUnique({
    where: { id: providerId },
    include: {
      providerServices: {
        include: {
          service: { select: { id: true, name: true } },
        },
        orderBy: { serviceId: "asc" },
      },
      quotaPeriods: {
        where: { isActive: true },
        orderBy: { createdAt: "desc" },
        take: 1,
      },
      subscriptions: {
        orderBy: { createdAt: "desc" },
        take: 1,
      },
      _count: {
        select: { leadAssignments: true },
      },
    },
  });

  if (!provider) {
    throw new AppError(404, "PROVIDER_NOT_FOUND", "Provider not found");
  }

  const activeQuota = provider.quotaPeriods[0] ?? null;
  const subscription = provider.subscriptions[0] ?? null;

  return {
    id: provider.id,
    name: provider.name,
    email: provider.email,
    phone: provider.phone,
    isActive: provider.isActive,
    servicesOffered: provider.providerServices.map((ps) => ({
      serviceId: ps.service.id,
      serviceName: ps.service.name,
      isMandatory: ps.isMandatory,
    })),
    monthlyQuota: activeQuota?.quotaLimit ?? 0,
    usedQuota: activeQuota?.usedLeads ?? 0,
    remainingQuota: activeQuota
      ? Math.max(0, activeQuota.quotaLimit - activeQuota.usedLeads)
      : 0,
    totalLeadsReceived: provider._count.leadAssignments,
    subscriptionStatus: subscription?.status ?? "INACTIVE",
    currentPeriodStart: activeQuota?.periodStart ?? null,
    currentPeriodEnd: activeQuota?.periodEnd ?? null,
    createdAt: provider.createdAt,
  };
}

function buildLeadSearchFilter(
  search?: string,
  serviceId?: number
): Prisma.LeadWhereInput {
  const where: Prisma.LeadWhereInput = {};

  if (serviceId) {
    where.serviceId = serviceId;
  }

  if (search && search.trim().length > 0) {
    const term = search.trim();
    where.OR = [
      { customerName: { contains: term, mode: "insensitive" } },
      { mobileNumber: { contains: term, mode: "insensitive" } },
      { normalizedMobile: { contains: term, mode: "insensitive" } },
      { city: { contains: term, mode: "insensitive" } },
    ];
  }

  return where;
}

export async function getProviderLeads(
  providerId: number,
  query: PaginationSearchInput
) {
  const provider = await prisma.provider.findUnique({
    where: { id: providerId },
    select: { id: true, name: true },
  });

  if (!provider) {
    throw new AppError(404, "PROVIDER_NOT_FOUND", "Provider not found");
  }

  const leadFilter = buildLeadSearchFilter(query.search, query.serviceId);
  const where: Prisma.LeadAssignmentWhereInput = {
    providerId,
    lead: leadFilter,
  };

  const skip = (query.page - 1) * query.limit;

  const [total, assignments] = await Promise.all([
    prisma.leadAssignment.count({ where }),
    prisma.leadAssignment.findMany({
      where,
      skip,
      take: query.limit,
      orderBy: { assignedAt: query.sortOrder },
      include: {
        lead: {
          include: {
            service: { select: { id: true, name: true } },
          },
        },
      },
    }),
  ]);

  return {
    provider,
    leads: assignments.map((a) => ({
      assignmentId: a.id,
      isMandatory: a.isMandatory,
      assignedAt: a.assignedAt,
      leadId: a.lead.id,
      customerName: a.lead.customerName,
      mobileNumber: a.lead.mobileNumber,
      city: a.lead.city,
      serviceId: a.lead.serviceId,
      serviceName: a.lead.service.name,
      description: a.lead.description,
      status: a.lead.status,
      createdAt: a.lead.createdAt,
    })),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    },
  };
}

export async function getDashboardSummary(query: PaginationSearchInput) {
  const providers = await listProviders();
  const leadWhere = buildLeadSearchFilter(query.search, query.serviceId);
  const skip = (query.page - 1) * query.limit;

  const [totalLeads, leads, pendingCount, allocatedCount] = await Promise.all([
    prisma.lead.count({ where: leadWhere }),
    prisma.lead.findMany({
      where: leadWhere,
      skip,
      take: query.limit,
      orderBy: { createdAt: query.sortOrder },
      include: {
        service: { select: { id: true, name: true } },
        leadAssignments: {
          include: {
            provider: { select: { id: true, name: true } },
          },
          orderBy: { providerId: "asc" },
        },
      },
    }),
    prisma.lead.count({ where: { status: LeadStatus.PENDING } }),
    prisma.lead.count({ where: { status: LeadStatus.ALLOCATED } }),
  ]);

  return {
    generatedAt: new Date().toISOString(),
    summary: {
      totalProviders: providers.length,
      totalAllocatedLeads: allocatedCount,
      totalPendingLeads: pendingCount,
    },
    providers,
    leads: leads.map((l) => ({
      id: l.id,
      customerName: l.customerName,
      mobileNumber: l.mobileNumber,
      city: l.city,
      serviceId: l.serviceId,
      serviceName: l.service.name,
      description: l.description,
      status: l.status,
      pendingReason: l.pendingReason,
      allocatedAt: l.allocatedAt,
      createdAt: l.createdAt,
      assignedProviders: l.leadAssignments.map((a) => ({
        providerId: a.provider.id,
        providerName: a.provider.name,
        isMandatory: a.isMandatory,
        assignedAt: a.assignedAt,
      })),
    })),
    pagination: {
      page: query.page,
      limit: query.limit,
      total: totalLeads,
      totalPages: Math.ceil(totalLeads / query.limit),
    },
  };
}

export async function getPendingLeads(query: PaginationSearchInput) {
  const baseWhere = buildLeadSearchFilter(query.search, query.serviceId);
  const where: Prisma.LeadWhereInput = {
    ...baseWhere,
    status: LeadStatus.PENDING,
  };

  const skip = (query.page - 1) * query.limit;

  const [total, leads] = await Promise.all([
    prisma.lead.count({ where }),
    prisma.lead.findMany({
      where,
      skip,
      take: query.limit,
      orderBy: { createdAt: query.sortOrder },
      include: {
        service: { select: { id: true, name: true } },
      },
    }),
  ]);

  return {
    leads,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit),
    },
  };
}
