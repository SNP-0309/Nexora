import { prisma } from "@/lib/db";
import { AppError, isAppError } from "@/lib/errors";
import { computeWebhookSignature } from "@/lib/webhook-security";
import { SimulatePaymentInput } from "@/lib/validators/test.schema";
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
  const baseBatch = Math.floor(Date.now() / 1000) % 100000;
  const randomPrefix = Math.floor(100 + Math.random() * 900); // 3 digits

  const tasks = Array.from({ length: count }, (_, idx) => {
    // Construct a unique 10-digit mobile number starting with 9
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
    )
      .then((res) => ({
        ok: true as const,
        leadId: res.lead.id,
        status: res.allocationStatus,
        pendingReason: res.pendingReason,
        assignedProviderIds: res.assignedProviders.map((p) => p.providerId),
      }))
      .catch((err) => ({
        ok: false as const,
        error: err instanceof Error ? err.message : "Unknown error",
      }));
  });

  const results = await Promise.all(tasks);

  const allocatedCount = results.filter(
    (r) => r.ok && r.status === "ALLOCATED"
  ).length;
  const pendingCount = results.filter(
    (r) => r.ok && r.status === "PENDING"
  ).length;
  const errorCount = results.filter((r) => !r.ok).length;

  return {
    requestedCount: count,
    serviceId,
    allocatedCount,
    pendingCount,
    errorCount,
    results,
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

  let paymentReference = input.paymentId;
  if (!paymentReference) {
    const created = await createSubscriptionPayment(input.providerId ?? 1);
    paymentReference = created.paymentReference;
  }

  const baseEventId = `sim_evt_${Date.now()}_${Math.random()
    .toString(36)
    .slice(2, 8)}`;

  if (input.scenario === "INVALID_SIGNATURE") {
    const rawBody = JSON.stringify({
      eventId: baseEventId,
      paymentId: paymentReference,
      status: "SUCCESS",
    });

    try {
      await processPaymentWebhook(rawBody, "invalid_hmac_signature");
      return {
        scenario: input.scenario,
        paymentReference,
        rejected: false,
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
        };
      }
      throw err;
    }
  }

  if (input.scenario === "DUPLICATE_WEBHOOK") {
    const rawBody = JSON.stringify({
      eventId: baseEventId,
      paymentId: paymentReference,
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
    };
  }

  const status = input.scenario === "SUCCESS" ? "SUCCESS" : "FAILED";
  const rawBody = JSON.stringify({
    eventId: baseEventId,
    paymentId: paymentReference,
    status,
  });
  const signature = computeWebhookSignature(rawBody, webhookSecret);
  const result = await processPaymentWebhook(rawBody, signature);

  return {
    scenario: input.scenario,
    paymentReference,
    eventId: baseEventId,
    result,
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
