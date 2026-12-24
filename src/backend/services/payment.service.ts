import crypto from "crypto";
import {
  PaymentEventStatus,
  PaymentStatus,
  SubscriptionStatus,
} from "@prisma/client";
import { prisma } from "@/backend/lib/db";
import { AppError } from "@/backend/lib/errors";
import { acquireAllocationQuotaLock } from "@/backend/lib/utils/locks";
import { verifyWebhookSignature } from "@/backend/lib/webhook-security";
import { paymentWebhookSchema } from "@/backend/lib/validators/payment.schema";

export async function createSubscriptionPayment(providerId: number) {
  const provider = await prisma.provider.findUnique({
    where: { id: providerId },
  });

  if (!provider) {
    throw new AppError(404, "PROVIDER_NOT_FOUND", "Provider not found");
  }

  const existingPending = await prisma.payment.findFirst({
    where: {
      providerId,
      status: PaymentStatus.PENDING,
    },
    orderBy: { createdAt: "desc" },
  });

  if (existingPending) {
    throw new AppError(
      409,
      "PENDING_PAYMENT_EXISTS",
      "A pending payment already exists for this provider",
      {
        paymentId: existingPending.id,
        paymentReference: existingPending.paymentReference,
        status: existingPending.status,
      }
    );
  }

  const paymentReference = `PAY_${providerId}_${Date.now()}_${crypto
    .randomBytes(4)
    .toString("hex")
    .toUpperCase()}`;

  const payment = await prisma.payment.create({
    data: {
      providerId,
      paymentReference,
      amount: 99900,
      currency: "INR",
      status: PaymentStatus.PENDING,
    },
  });

  return {
    paymentId: payment.id,
    paymentReference: payment.paymentReference,
    providerId: payment.providerId,
    amount: payment.amount,
    currency: payment.currency,
    status: payment.status,
    createdAt: payment.createdAt,
  };
}

export async function processPaymentWebhook(
  rawBody: string,
  signatureHeader: string | null
) {
  const webhookSecret = process.env.WEBHOOK_SECRET;
  if (!webhookSecret) {
    throw new AppError(
      500,
      "SERVER_CONFIG_ERROR",
      "Webhook secret is not configured"
    );
  }

  const isValidSignature = verifyWebhookSignature(
    rawBody,
    signatureHeader,
    webhookSecret
  );

  if (!isValidSignature) {
    throw new AppError(
      401,
      "INVALID_SIGNATURE",
      "Invalid webhook signature"
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawBody);
  } catch {
    throw new AppError(400, "INVALID_JSON", "Invalid JSON webhook payload");
  }

  const payload = paymentWebhookSchema.parse(parsedJson);
  const paymentReference = (payload.paymentReference ?? payload.paymentId)!;

  return prisma.$transaction(
    async (tx) => {
      await acquireAllocationQuotaLock(tx);

    // 1. Idempotency check on eventId
    const existingEvent = await tx.paymentEvent.findUnique({
      where: { eventId: payload.eventId },
    });

    if (existingEvent) {
      if (
        existingEvent.paymentReference !== paymentReference ||
        existingEvent.status !== payload.status
      ) {
        throw new AppError(
          409,
          "CONFLICTING_EVENT_PAYLOAD",
          "Event ID has already been used with a different payload"
        );
      }

      return {
        processed: false,
        duplicateEvent: true,
        eventId: existingEvent.eventId,
        paymentReference: existingEvent.paymentReference,
        status: existingEvent.status,
        message: "Duplicate webhook event ignored",
      };
    }

    // 2. Validate payment reference
    const payment = await tx.payment.findUnique({
      where: { paymentReference },
    });

    if (!payment) {
      throw new AppError(
        404,
        "PAYMENT_NOT_FOUND",
        "Payment reference not found"
      );
    }

    const eventStatus =
      payload.status === "SUCCESS"
        ? PaymentEventStatus.SUCCESS
        : PaymentEventStatus.FAILED;

    // 3. Record verified payment event
    await tx.paymentEvent.create({
      data: {
        eventId: payload.eventId,
        paymentId: payment.id,
        paymentReference: payment.paymentReference,
        status: eventStatus,
        rawPayload: rawBody,
        signature: signatureHeader ?? "",
      },
    });

    // 4. Prevent late failed events or duplicate success events from modifying an already-succeeded payment
    if (payment.status === PaymentStatus.SUCCESS) {
      return {
        processed: false,
        duplicateEvent: false,
        alreadySucceeded: true,
        paymentReference: payment.paymentReference,
        paymentStatus: payment.status,
        quotaReset: false,
        subscriptionActivated: false,
        message:
          "Payment already succeeded; ignoring subsequent event without resetting quota or reversing payment",
      };
    }

    // 5. Handle FAILED payment without activating subscription or resetting quota
    if (payload.status === "FAILED") {
      const updatedPayment = await tx.payment.update({
        where: { id: payment.id },
        data: { status: PaymentStatus.FAILED },
      });

      return {
        processed: true,
        duplicateEvent: false,
        paymentReference: updatedPayment.paymentReference,
        paymentStatus: updatedPayment.status,
        quotaReset: false,
        subscriptionActivated: false,
        message: "Failed payment recorded; subscription not activated",
      };
    }

    // 6. Handle SUCCESS payment: activate subscription & start a new 10-lead quota period
    const now = new Date();
    const periodEnd = new Date(now);
    periodEnd.setMonth(periodEnd.getMonth() + 1);

    const updatedPayment = await tx.payment.update({
      where: { id: payment.id },
      data: {
        status: PaymentStatus.SUCCESS,
        paidAt: now,
      },
    });

    // Deactivate previous active quota periods for this provider
    await tx.providerQuotaPeriod.updateMany({
      where: {
        providerId: payment.providerId,
        isActive: true,
      },
      data: {
        isActive: false,
        periodEnd: now,
      },
    });

    // Create new active quota period linked uniquely to this paymentId
    const newQuotaPeriod = await tx.providerQuotaPeriod.create({
      data: {
        providerId: payment.providerId,
        paymentId: payment.id,
        quotaLimit: 10,
        usedLeads: 0,
        isActive: true,
        periodStart: now,
        periodEnd,
      },
    });

    // Activate or update provider's subscription
    const existingSub = await tx.subscription.findFirst({
      where: { providerId: payment.providerId },
      orderBy: { createdAt: "desc" },
    });

    const subscription = existingSub
      ? await tx.subscription.update({
          where: { id: existingSub.id },
          data: {
            status: SubscriptionStatus.ACTIVE,
            currentPeriodStart: now,
            currentPeriodEnd: periodEnd,
            lastPaymentId: payment.id,
          },
        })
      : await tx.subscription.create({
          data: {
            providerId: payment.providerId,
            status: SubscriptionStatus.ACTIVE,
            currentPeriodStart: now,
            currentPeriodEnd: periodEnd,
            lastPaymentId: payment.id,
          },
        });

    return {
      processed: true,
      duplicateEvent: false,
      paymentReference: updatedPayment.paymentReference,
      paymentStatus: updatedPayment.status,
      subscriptionActivated: true,
      quotaReset: true,
      subscription,
      quotaPeriod: newQuotaPeriod,
      message:
        "Payment verified, subscription activated, and new 10-lead quota period started",
    };
    },
    { maxWait: 30000, timeout: 60000 }
  );
}

export async function listPayments() {
  return prisma.payment.findMany({
    orderBy: { createdAt: "desc" },
    include: {
      provider: {
        select: { id: true, name: true, email: true, isActive: true },
      },
      _count: {
        select: { events: true },
      },
    },
  });
}

export async function getPaymentById(paymentId: number) {
  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
    include: {
      provider: {
        select: { id: true, name: true, email: true, isActive: true },
      },
      events: {
        orderBy: { createdAt: "desc" },
      },
      quotaPeriod: true,
    },
  });

  if (!payment) {
    throw new AppError(404, "PAYMENT_NOT_FOUND", "Payment not found");
  }

  return payment;
}

export async function getPaymentEvents(paymentId: number) {
  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
    select: {
      id: true,
      paymentReference: true,
      status: true,
      providerId: true,
    },
  });

  if (!payment) {
    throw new AppError(404, "PAYMENT_NOT_FOUND", "Payment not found");
  }

  const events = await prisma.paymentEvent.findMany({
    where: { paymentId },
    orderBy: { createdAt: "desc" },
  });

  return { payment, events };
}
