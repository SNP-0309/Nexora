import { LeadStatus, PaymentStatus } from "@prisma/client";
import { prisma } from "@/backend/lib/db";
import { AppError, isAppError } from "@/backend/lib/errors";
import { computeWebhookSignature } from "@/backend/lib/webhook-security";
import { SimulatePaymentInput } from "@/backend/lib/validators/test.schema";
import { createAndDistributeLead } from "./lead.service";
import {
  createSubscriptionPayment,
  processPaymentWebhook,
} from "./payment.service";

export async function generateConcurrentLeads(
  count: 1 | 10 | 20,
  serviceId: number,
  simulateNotificationFailure = false
) {
  const startedAt = Date.now();
  const baseBatch = Math.floor(Date.now() / 1000) % 100000;
  const randomPrefix = Math.floor(100 + Math.random() * 900);

  const tasks = Array.from({ length: count }, (_, idx) => {
    const suffix = String((baseBatch * 100 + idx) % 1000000).padStart(6, "0");
    const mobileNumber = `9${randomPrefix}${suffix}`;

    return createAndDistributeLead(
      {
        customerName: `LoadTest Customer ${idx + 1}`,
        mobileNumber,
        city: ["Mangalore", "Bengaluru", "Udupi", "Mysuru"][idx % 4],
        serviceId,
        description: `Concurrent test enquiry #${idx + 1} for service ${serviceId}`,
      },
      { simulateFailure: simulateNotificationFailure }
    );
  });

  const settled = await Promise.allSettled(tasks);

  const results = settled.map((item, idx) => {
    if (item.status === "fulfilled") {
      return {
        index: idx + 1,
        ok: true as const,
        leadId: item.value.lead.id,
        status: item.value.allocationStatus,
        pendingReason: item.value.pendingReason,
        assignedProviderIds: item.value.assignedProviders.map(
          (p) => p.providerId
        ),
      };
    }
    return {
      index: idx + 1,
      ok: false as const,
      error:
        item.reason instanceof Error ? item.reason.message : "Unknown error",
    };
  });

  const successfulCreations = results.filter((r) => r.ok).length;
  const allocatedCount = results.filter(
    (r) => r.ok && r.status === "ALLOCATED"
  ).length;
  const pendingCount = results.filter(
    (r) => r.ok && r.status === "PENDING"
  ).length;
  const failedRequests = results.filter((r) => !r.ok).length;

  return {
    totalRequests: count,
    serviceId,
    successfulCreations,
    allocatedCount,
    pendingCount,
    failedRequests,
    executionDurationMs: Date.now() - startedAt,
    results,
  };
}

export async function testDuplicateLeadsConcurrency(
  serviceId: number,
  attempts: number
) {
  const randomDigits = String(
    Math.floor(100000000 + Math.random() * 899999999)
  );
  const sharedMobile = `9${randomDigits}`;
  const alternateServiceId = serviceId === 1 ? 2 : 1;

  const sameServiceTasks = Array.from({ length: attempts }, (_, idx) =>
    createAndDistributeLead({
      customerName: `DupTest Customer ${idx + 1}`,
      mobileNumber: sharedMobile,
      city: "Mangalore",
      serviceId,
      description: `Simultaneous duplicate test attempt #${idx + 1}`,
    })
  );

  const sameServiceSettled = await Promise.allSettled(sameServiceTasks);
  const createdForSameService = sameServiceSettled.filter(
    (r) => r.status === "fulfilled"
  );
  const rejectedDuplicates = sameServiceSettled.filter(
    (r) =>
      r.status === "rejected" &&
      isAppError(r.reason) &&
      r.reason.code === "DUPLICATE_LEAD"
  );

  // Verify same mobile number works for a different service
  let differentServiceResult: { ok: boolean; leadId?: number; error?: string };
  try {
    const alt = await createAndDistributeLead({
      customerName: "DupTest Alternate Service",
      mobileNumber: sharedMobile,
      city: "Mangalore",
      serviceId: alternateServiceId,
      description: `Same mobile different service (${alternateServiceId})`,
    });
    differentServiceResult = { ok: true, leadId: alt.lead.id };
  } catch (err) {
    differentServiceResult = {
      ok: false,
      error: err instanceof Error ? err.message : "Unknown error",
    };
  }

  return {
    mobileNumber: sharedMobile,
    serviceId,
    attempts,
    createdCount: createdForSameService.length,
    duplicateRejectedCount: rejectedDuplicates.length,
    differentServiceId: alternateServiceId,
    differentServiceAllowed: differentServiceResult.ok,
    differentServiceResult,
  };
}

async function getProviderQuotaState(providerId: number) {
  const activeQuota = await prisma.providerQuotaPeriod.findFirst({
    where: { providerId, isActive: true },
    orderBy: { createdAt: "desc" },
  });
  const sub = await prisma.subscription.findFirst({
    where: { providerId },
    orderBy: { createdAt: "desc" },
  });

  return {
    providerId,
    subscriptionStatus: sub?.status ?? "INACTIVE",
    quotaPeriodId: activeQuota?.id ?? null,
    quotaLimit: activeQuota?.quotaLimit ?? 0,
    usedLeads: activeQuota?.usedLeads ?? 0,
    remainingQuota: activeQuota
      ? Math.max(0, activeQuota.quotaLimit - activeQuota.usedLeads)
      : 0,
  };
}

export async function simulatePaymentScenario(input: SimulatePaymentInput) {
  const webhookSecret = process.env.WEBHOOK_SECRET;
  if (!webhookSecret) {
    throw new AppError(
      500,
      "SERVER_CONFIG_ERROR",
      "WEBHOOK_SECRET is not configured"
    );
  }

  const targetProviderId = input.providerId ?? 1;
  const beforeQuota = await getProviderQuotaState(targetProviderId);

  let paymentReference = input.paymentId;
  if (!paymentReference) {
    const existingPending = await prisma.payment.findFirst({
      where: {
        providerId: targetProviderId,
        status: PaymentStatus.PENDING,
      },
      orderBy: { createdAt: "desc" },
    });

    if (existingPending) {
      paymentReference = existingPending.paymentReference;
    } else {
      const created = await createSubscriptionPayment(targetProviderId);
      paymentReference = created.paymentReference;
    }
  }

  const baseEventId = `sim_evt_${Date.now()}_${Math.random()
    .toString(36)
    .slice(2, 8)}`;

  if (input.scenario === "INVALID_SIGNATURE") {
    const rawBody = JSON.stringify({
      eventId: baseEventId,
      paymentReference,
      status: "SUCCESS",
    });

    try {
      await processPaymentWebhook(rawBody, "invalid_hmac_signature");
      return {
        scenario: input.scenario,
        paymentReference,
        rejected: false,
        beforeQuota,
        afterQuota: await getProviderQuotaState(targetProviderId),
      };
    } catch (err) {
      if (isAppError(err)) {
        return {
          scenario: input.scenario,
          paymentReference,
          rejected: true,
          statusCode: err.statusCode,
          errorCode: err.code,
          message: err.message,
          beforeQuota,
          afterQuota: await getProviderQuotaState(targetProviderId),
        };
      }
      throw err;
    }
  }

  if (
    input.scenario === "DUPLICATE" ||
    input.scenario === "DUPLICATE_WEBHOOK"
  ) {
    const rawBody = JSON.stringify({
      eventId: baseEventId,
      paymentReference,
      status: "SUCCESS",
    });
    const signature = computeWebhookSignature(rawBody, webhookSecret);

    const firstAttempt = await processPaymentWebhook(rawBody, signature);
    const secondAttempt = await processPaymentWebhook(rawBody, signature);

    return {
      scenario: input.scenario,
      paymentReference,
      eventId: baseEventId,
      firstAttempt,
      secondAttempt,
      beforeQuota,
      afterQuota: await getProviderQuotaState(targetProviderId),
    };
  }

  if (input.scenario === "SAME_PAYMENT_DIFFERENT_EVENT") {
    const rawBody1 = JSON.stringify({
      eventId: `${baseEventId}_1`,
      paymentReference,
      status: "SUCCESS",
    });
    const sig1 = computeWebhookSignature(rawBody1, webhookSecret);
    const firstAttempt = await processPaymentWebhook(rawBody1, sig1);

    const rawBody2 = JSON.stringify({
      eventId: `${baseEventId}_2`,
      paymentReference,
      status: "SUCCESS",
    });
    const sig2 = computeWebhookSignature(rawBody2, webhookSecret);
    const secondAttempt = await processPaymentWebhook(rawBody2, sig2);

    return {
      scenario: input.scenario,
      paymentReference,
      firstEventId: `${baseEventId}_1`,
      secondEventId: `${baseEventId}_2`,
      firstAttempt,
      secondAttempt,
      beforeQuota,
      afterQuota: await getProviderQuotaState(targetProviderId),
    };
  }

  const status = input.scenario === "SUCCESS" ? "SUCCESS" : "FAILED";
  const rawBody = JSON.stringify({
    eventId: baseEventId,
    paymentReference,
    status,
  });
  const signature = computeWebhookSignature(rawBody, webhookSecret);
  const result = await processPaymentWebhook(rawBody, signature);

  return {
    scenario: input.scenario,
    paymentReference,
    eventId: baseEventId,
    result,
    beforeQuota,
    afterQuota: await getProviderQuotaState(targetProviderId),
  };
}

export async function getQuotaSnapshot() {
  const [providers, rotations] = await Promise.all([
    prisma.provider.findMany({
      orderBy: { id: "asc" },
      include: {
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
    }),
    prisma.allocationRotation.findMany({
      orderBy: { serviceId: "asc" },
      include: {
        service: { select: { id: true, name: true } },
      },
    }),
  ]);

  return {
    providers: providers.map((p) => {
      const activeQuota = p.quotaPeriods[0] ?? null;
      return {
        providerId: p.id,
        name: p.name,
        isActive: p.isActive,
        subscriptionStatus: p.subscriptions[0]?.status ?? "INACTIVE",
        quotaLimit: activeQuota?.quotaLimit ?? 0,
        usedLeads: activeQuota?.usedLeads ?? 0,
        remainingQuota: activeQuota
          ? Math.max(0, activeQuota.quotaLimit - activeQuota.usedLeads)
          : 0,
        currentQuotaPeriod: activeQuota
          ? {
              id: activeQuota.id,
              periodStart: activeQuota.periodStart,
              periodEnd: activeQuota.periodEnd,
            }
          : null,
        totalHistoricalLeads: p._count.leadAssignments,
      };
    }),
    rotations: rotations.map((r) => ({
      serviceId: r.serviceId,
      serviceName: r.service.name,
      lastProviderId: r.lastProviderId,
      updatedAt: r.updatedAt,
    })),
  };
}

export async function runDatabaseIntegrityChecks() {
  const [
    leads,
    providerServices,
    quotaPeriods,
    assignments,
    notifications,
  ] = await Promise.all([
    prisma.lead.findMany({
      include: {
        leadAssignments: true,
      },
    }),
    prisma.providerService.findMany(),
    prisma.providerQuotaPeriod.findMany({
      include: {
        _count: { select: { leadAssignments: true } },
      },
    }),
    prisma.leadAssignment.findMany({
      include: {
        notification: { select: { id: true } },
      },
    }),
    prisma.notification.findMany({
      select: { id: true, leadAssignmentId: true },
    }),
  ]);

  // 1. Duplicate enquiries (normalizedMobile + serviceId)
  const leadKeys = new Set<string>();
  let duplicateEnquiries = 0;
  for (const l of leads) {
    const key = `${l.normalizedMobile}:${l.serviceId}`;
    if (leadKeys.has(key)) duplicateEnquiries++;
    leadKeys.add(key);
  }

  // 2. Duplicate provider assignments (leadId + providerId)
  const assignmentKeys = new Set<string>();
  let duplicateAssignments = 0;
  for (const a of assignments) {
    const key = `${a.leadId}:${a.providerId}`;
    if (assignmentKeys.has(key)) duplicateAssignments++;
    assignmentKeys.add(key);
  }

  // 3. Allocated leads with != 3 assignments
  const invalidAllocatedLeads = leads.filter(
    (l) => l.status === LeadStatus.ALLOCATED && l.leadAssignments.length !== 3
  ).length;

  // 4. Pending leads with partial assignments (> 0)
  const partialPendingLeads = leads.filter(
    (l) => l.status === LeadStatus.PENDING && l.leadAssignments.length > 0
  ).length;

  // 5. Missing mandatory providers & 6. Unsupported service types
  const mandatoryByService = new Map<number, number[]>();
  const supportedByService = new Map<number, Set<number>>();
  for (const ps of providerServices) {
    if (!supportedByService.has(ps.serviceId)) {
      supportedByService.set(ps.serviceId, new Set());
    }
    supportedByService.get(ps.serviceId)!.add(ps.providerId);

    if (ps.isMandatory) {
      if (!mandatoryByService.has(ps.serviceId)) {
        mandatoryByService.set(ps.serviceId, []);
      }
      mandatoryByService.get(ps.serviceId)!.push(ps.providerId);
    }
  }

  let missingMandatoryProviders = 0;
  let unsupportedServiceAssignments = 0;
  for (const l of leads) {
    if (l.status !== LeadStatus.ALLOCATED) continue;
    const assignedIds = new Set(l.leadAssignments.map((a) => a.providerId));
    const required = mandatoryByService.get(l.serviceId) ?? [];
    for (const reqId of required) {
      if (!assignedIds.has(reqId)) missingMandatoryProviders++;
    }
    const supported = supportedByService.get(l.serviceId) ?? new Set();
    for (const a of l.leadAssignments) {
      if (!supported.has(a.providerId)) unsupportedServiceAssignments++;
    }
  }

  // 7. Quota usage exceeding limit or < 0
  const quotaOutOfRange = quotaPeriods.filter(
    (q) => q.usedLeads < 0 || q.usedLeads > q.quotaLimit
  ).length;

  // 8. Inconsistent usedLeads vs actual LeadAssignment count for that quotaPeriod
  const inconsistentQuotaPeriods = quotaPeriods.filter(
    (q) => q.usedLeads !== q._count.leadAssignments
  ).length;

  // 9. Duplicate quota resets for a payment
  const seenPaymentIds = new Set<number>();
  let duplicatePaymentQuotaResets = 0;
  for (const q of quotaPeriods) {
    if (q.paymentId !== null) {
      if (seenPaymentIds.has(q.paymentId)) duplicatePaymentQuotaResets++;
      seenPaymentIds.add(q.paymentId);
    }
  }

  // 10. Missing or duplicate notification records
  const missingNotifications = assignments.filter((a) => !a.notification).length;
  const notifAssignmentIds = new Set<number>();
  let duplicateNotifications = 0;
  for (const n of notifications) {
    if (notifAssignmentIds.has(n.leadAssignmentId)) duplicateNotifications++;
    notifAssignmentIds.add(n.leadAssignmentId);
  }

  const checks = [
    {
      name: "no_duplicate_enquiries",
      status: duplicateEnquiries === 0 ? "PASS" : "FAIL",
      count: duplicateEnquiries,
    },
    {
      name: "no_duplicate_assignments",
      status: duplicateAssignments === 0 ? "PASS" : "FAIL",
      count: duplicateAssignments,
    },
    {
      name: "allocated_leads_have_three_assignments",
      status: invalidAllocatedLeads === 0 ? "PASS" : "FAIL",
      count: invalidAllocatedLeads,
    },
    {
      name: "pending_leads_have_zero_assignments",
      status: partialPendingLeads === 0 ? "PASS" : "FAIL",
      count: partialPendingLeads,
    },
    {
      name: "mandatory_providers_present",
      status: missingMandatoryProviders === 0 ? "PASS" : "FAIL",
      count: missingMandatoryProviders,
    },
    {
      name: "only_supported_service_providers_assigned",
      status: unsupportedServiceAssignments === 0 ? "PASS" : "FAIL",
      count: unsupportedServiceAssignments,
    },
    {
      name: "quota_usage_within_bounds",
      status: quotaOutOfRange === 0 ? "PASS" : "FAIL",
      count: quotaOutOfRange,
    },
    {
      name: "quota_usage_matches_assignments",
      status: inconsistentQuotaPeriods === 0 ? "PASS" : "FAIL",
      count: inconsistentQuotaPeriods,
    },
    {
      name: "no_duplicate_payment_quota_resets",
      status: duplicatePaymentQuotaResets === 0 ? "PASS" : "FAIL",
      count: duplicatePaymentQuotaResets,
    },
    {
      name: "notifications_match_assignments",
      status:
        missingNotifications === 0 && duplicateNotifications === 0
          ? "PASS"
          : "FAIL",
      count: missingNotifications + duplicateNotifications,
    },
  ];

  const allPassed = checks.every((c) => c.status === "PASS");

  return {
    overallStatus: allPassed ? "PASS" : "FAIL",
    checkedAt: new Date().toISOString(),
    checks,
  };
}
