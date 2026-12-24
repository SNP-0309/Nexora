import { beforeAll, beforeEach, afterAll, describe, expect, it } from "vitest";
import dotenv from "dotenv";

dotenv.config({ path: ".env.test" });
dotenv.config();

// Point Prisma at TEST_DATABASE_URL when provided for dedicated test DB isolation
if (process.env.TEST_DATABASE_URL) {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
}
if (!process.env.WEBHOOK_SECRET) {
  process.env.WEBHOOK_SECRET = "test-webhook-secret-key";
}
if (!process.env.ADMIN_API_TOKEN) {
  process.env.ADMIN_API_TOKEN = "test-admin-token";
}

import { prisma } from "@/backend/lib/db";
import { isAppError } from "@/backend/lib/errors";
import { computeWebhookSignature } from "@/backend/lib/webhook-security";
import {
  createAndDistributeLead,
  retryPendingLeadAllocation,
} from "@/backend/services/lead.service";
import {
  createSubscriptionPayment,
  processPaymentWebhook,
} from "@/backend/services/payment.service";
import {
  getFailedNotifications,
  retryNotificationById,
} from "@/backend/services/notification.service";
import {
  runDatabaseIntegrityChecks,
  testDuplicateLeadsConcurrency,
} from "@/backend/services/test.service";
import { seedDatabase } from "../../prisma/seed";

const hasDatabaseUrl = Boolean(process.env.DATABASE_URL);

async function resetTestDatabase() {
  await prisma.$transaction([
    prisma.notification.deleteMany(),
    prisma.leadAssignment.deleteMany(),
    prisma.lead.deleteMany(),
    prisma.paymentEvent.deleteMany(),
    prisma.subscription.deleteMany(),
    prisma.providerQuotaPeriod.deleteMany(),
    prisma.payment.deleteMany(),
    prisma.allocationRotation.deleteMany(),
    prisma.providerService.deleteMany(),
    prisma.provider.deleteMany(),
    prisma.service.deleteMany(),
  ]);
  await seedDatabase(prisma);
}

describe.skipIf(!hasDatabaseUrl)(
  "Prowider Backend Integration Tests (PostgreSQL)",
  () => {
    beforeAll(async () => {
      await prisma.$connect();
    });

    beforeEach(async () => {
      await resetTestDatabase();
    });

    afterAll(async () => {
      await prisma.$disconnect();
    });

    it("1. Valid lead creation allocates to exactly 3 distinct providers", async () => {
      const result = await createAndDistributeLead({
        customerName: "Asha Rao",
        mobileNumber: "+91 98765 43210",
        city: "Mangalore",
        serviceId: 1,
        description: "Need plumbing service",
      });

      expect(result.allocationStatus).toBe("ALLOCATED");
      expect(result.assignedProviders).toHaveLength(3);
      const providerIds = result.assignedProviders.map((p) => p.providerId);
      expect(new Set(providerIds).size).toBe(3);
      expect(providerIds).toContain(1); // Mandatory for Service 1
    });

    it("2. Duplicate mobile number and service throws 409 DUPLICATE_LEAD", async () => {
      await createAndDistributeLead({
        customerName: "Ravi",
        mobileNumber: "9876543210",
        city: "Mangalore",
        serviceId: 1,
        description: "First enquiry",
      });

      await expect(
        createAndDistributeLead({
          customerName: "Ravi Again",
          mobileNumber: "+91 98765-43210",
          city: "Mangalore",
          serviceId: 1,
          description: "Duplicate enquiry",
        })
      ).rejects.toSatisfy(
        (err: unknown) =>
          isAppError(err) && err.statusCode === 409 && err.code === "DUPLICATE_LEAD"
      );
    });

    it("3. Same mobile number can submit enquiries for different services", async () => {
      const lead1 = await createAndDistributeLead({
        customerName: "Kiran",
        mobileNumber: "9876543211",
        city: "Udupi",
        serviceId: 1,
        description: "Service 1 enquiry",
      });

      const lead2 = await createAndDistributeLead({
        customerName: "Kiran",
        mobileNumber: "9876543211",
        city: "Udupi",
        serviceId: 2,
        description: "Service 2 enquiry",
      });

      expect(lead1.allocationStatus).toBe("ALLOCATED");
      expect(lead2.allocationStatus).toBe("ALLOCATED");
      expect(lead1.lead.id).not.toBe(lead2.lead.id);
    });

    it("4. Mandatory provider allocation rules for Services 1, 2, and 3", async () => {
      const s1 = await createAndDistributeLead({
        customerName: "C1",
        mobileNumber: "9000000101",
        city: "Mangalore",
        serviceId: 1,
        description: "S1 test",
      });
      expect(s1.assignedProviders.map((p) => p.providerId)).toContain(1);

      const s2 = await createAndDistributeLead({
        customerName: "C2",
        mobileNumber: "9000000102",
        city: "Mangalore",
        serviceId: 2,
        description: "S2 test",
      });
      expect(s2.assignedProviders.map((p) => p.providerId)).toContain(5);

      const s3 = await createAndDistributeLead({
        customerName: "C3",
        mobileNumber: "9000000103",
        city: "Mangalore",
        serviceId: 3,
        description: "S3 test",
      });
      const s3Ids = s3.assignedProviders.map((p) => p.providerId);
      expect(s3Ids).toContain(1);
      expect(s3Ids).toContain(4);
      expect(s3Ids).toHaveLength(3);
    });

    it("5. Fair provider round-robin rotation persists in PostgreSQL", async () => {
      const l1 = await createAndDistributeLead({
        customerName: "R1",
        mobileNumber: "9000000201",
        city: "Mangalore",
        serviceId: 1,
        description: "Round robin 1",
      });
      const l2 = await createAndDistributeLead({
        customerName: "R2",
        mobileNumber: "9000000202",
        city: "Mangalore",
        serviceId: 1,
        description: "Round robin 2",
      });
      const l3 = await createAndDistributeLead({
        customerName: "R3",
        mobileNumber: "9000000203",
        city: "Mangalore",
        serviceId: 1,
        description: "Round robin 3",
      });

      const opt1 = l1.assignedProviders
        .filter((p) => !p.isMandatory)
        .map((p) => p.providerId)
        .sort((a, b) => a - b);
      const opt2 = l2.assignedProviders
        .filter((p) => !p.isMandatory)
        .map((p) => p.providerId)
        .sort((a, b) => a - b);
      const opt3 = l3.assignedProviders
        .filter((p) => !p.isMandatory)
        .map((p) => p.providerId)
        .sort((a, b) => a - b);

      expect(opt1).toEqual([2, 3]);
      expect(opt2).toEqual([2, 4]);
      expect(opt3).toEqual([3, 4]);

      const rotation = await prisma.allocationRotation.findUnique({
        where: { serviceId: 1 },
      });
      expect(rotation?.lastProviderId).toBe(4);
    });

    it("6. Quota exhaustion saves lead as PENDING with no partial allocations", async () => {
      // Exhaust Provider 1 (mandatory for Service 1)
      await prisma.providerQuotaPeriod.updateMany({
        where: { providerId: 1, isActive: true },
        data: { usedLeads: 10 },
      });

      const res = await createAndDistributeLead({
        customerName: "Exhausted Test",
        mobileNumber: "9000000301",
        city: "Mangalore",
        serviceId: 1,
        description: "Should be pending",
      });

      expect(res.allocationStatus).toBe("PENDING");
      expect(res.pendingReason).toContain("exhausted their quota");
      expect(res.assignedProviders).toHaveLength(0);
    });

    it("7. Inactive mandatory provider saves lead as PENDING and never substitutes", async () => {
      await prisma.provider.update({
        where: { id: 5 },
        data: { isActive: false },
      });

      const res = await createAndDistributeLead({
        customerName: "Inactive Mandatory",
        mobileNumber: "9000000401",
        city: "Mangalore",
        serviceId: 2,
        description: "Mandatory provider 5 is inactive",
      });

      expect(res.allocationStatus).toBe("PENDING");
      expect(res.pendingReason).toContain("inactive");
      expect(res.assignedProviders).toHaveLength(0);
    });

    it("8 & 9. 20 simultaneous lead submissions maintain quota integrity with no duplicate or partial assignments", async () => {
      const requests = Array.from({ length: 20 }, (_, i) =>
        createAndDistributeLead({
          customerName: `Concurrent ${i + 1}`,
          mobileNumber: `98888000${String(i + 1).padStart(2, "0")}`,
          city: "Mangalore",
          serviceId: 1,
          description: `Concurrent lead ${i + 1}`,
        })
      );

      const settled = await Promise.allSettled(requests);
      const failures = settled.filter((r) => r.status === "rejected");
      expect(failures).toHaveLength(0);
      const results = settled
        .filter((r): r is PromiseFulfilledResult<Awaited<ReturnType<typeof createAndDistributeLead>>> => r.status === "fulfilled")
        .map((r) => r.value);
      const allocated = results.filter((r) => r.allocationStatus === "ALLOCATED");
      const pending = results.filter((r) => r.allocationStatus === "PENDING");

      // Provider 1 has quota 10, so at most 10 Service 1 leads can be allocated!
      expect(allocated).toHaveLength(10);
      expect(pending).toHaveLength(10);

      for (const item of allocated) {
        expect(item.assignedProviders).toHaveLength(3);
        const ids = item.assignedProviders.map((p) => p.providerId);
        expect(new Set(ids).size).toBe(3);
      }

      for (const item of pending) {
        expect(item.assignedProviders).toHaveLength(0);
      }

      const periods = await prisma.providerQuotaPeriod.findMany({
        where: { isActive: true, providerId: { in: [1, 2, 3, 4] } },
      });
      for (const p of periods) {
        expect(p.usedLeads).toBeLessThanOrEqual(p.quotaLimit);
      }
    });

    it("10. Valid payment webhook activates subscription and starts new 10-lead quota period", async () => {
      // Simulate Provider 1 having used 10 leads
      await prisma.providerQuotaPeriod.updateMany({
        where: { providerId: 1, isActive: true },
        data: { usedLeads: 10 },
      });

      const payment = await createSubscriptionPayment(1);
      const payload = JSON.stringify({
        eventId: "evt_valid_001",
        paymentId: payment.paymentReference,
        status: "SUCCESS",
      });
      const sig = computeWebhookSignature(payload, process.env.WEBHOOK_SECRET!);

      const webhookRes = await processPaymentWebhook(payload, sig);
      expect(webhookRes.processed).toBe(true);
      expect(webhookRes.subscriptionActivated).toBe(true);
      expect(webhookRes.quotaReset).toBe(true);

      const activeQuota = await prisma.providerQuotaPeriod.findFirst({
        where: { providerId: 1, isActive: true },
      });
      expect(activeQuota?.quotaLimit).toBe(10);
      expect(activeQuota?.usedLeads).toBe(0);
    });

    it("11. Invalid webhook signature is rejected with 401 INVALID_SIGNATURE", async () => {
      const payment = await createSubscriptionPayment(1);
      const payload = JSON.stringify({
        eventId: "evt_bad_sig",
        paymentId: payment.paymentReference,
        status: "SUCCESS",
      });

      await expect(
        processPaymentWebhook(payload, "deadbeef")
      ).rejects.toSatisfy(
        (err: unknown) =>
          isAppError(err) &&
          err.statusCode === 401 &&
          err.code === "INVALID_SIGNATURE"
      );
    });

    it("12. Duplicate webhook event is ignored idempotently", async () => {
      const payment = await createSubscriptionPayment(1);
      const payload = JSON.stringify({
        eventId: "evt_dup_001",
        paymentId: payment.paymentReference,
        status: "SUCCESS",
      });
      const sig = computeWebhookSignature(payload, process.env.WEBHOOK_SECRET!);

      const first = await processPaymentWebhook(payload, sig);
      const second = await processPaymentWebhook(payload, sig);

      expect(first.processed).toBe(true);
      expect(second.duplicateEvent).toBe(true);

      // Conflicting payload reusing the same eventId must be rejected with 409
      const conflictingPayload = JSON.stringify({
        eventId: "evt_dup_001",
        paymentReference: payment.paymentReference,
        status: "FAILED",
      });
      const conflictingSig = computeWebhookSignature(
        conflictingPayload,
        process.env.WEBHOOK_SECRET!
      );

      await expect(
        processPaymentWebhook(conflictingPayload, conflictingSig)
      ).rejects.toSatisfy(
        (err: unknown) =>
          isAppError(err) &&
          err.statusCode === 409 &&
          err.code === "CONFLICTING_EVENT_PAYLOAD"
      );
    });

    it("12b. Concurrent duplicate webhooks are processed once and prevent multiple pending payments", async () => {
      const payment = await createSubscriptionPayment(1);

      // Second pending payment for same provider is rejected
      await expect(createSubscriptionPayment(1)).rejects.toSatisfy(
        (err: unknown) =>
          isAppError(err) &&
          err.statusCode === 409 &&
          err.code === "PENDING_PAYMENT_EXISTS"
      );

      const payload = JSON.stringify({
        eventId: "evt_concurrent_dup",
        paymentReference: payment.paymentReference,
        status: "SUCCESS",
      });
      const sig = computeWebhookSignature(payload, process.env.WEBHOOK_SECRET!);

      const results = await Promise.all([
        processPaymentWebhook(payload, sig),
        processPaymentWebhook(payload, sig),
        processPaymentWebhook(payload, sig),
      ]);

      expect(results.filter((r) => r.processed === true)).toHaveLength(1);
      expect(results.filter((r) => r.duplicateEvent === true)).toHaveLength(2);

      const quotaPeriodsForPayment = await prisma.providerQuotaPeriod.count({
        where: { paymentId: payment.paymentId },
      });
      expect(quotaPeriodsForPayment).toBe(1);
    });

    it("13. Same payment with different event IDs never resets quota twice and late FAILED never reverses SUCCESS", async () => {
      const payment = await createSubscriptionPayment(1);

      const payload1 = JSON.stringify({
        eventId: "evt_diff_1",
        paymentId: payment.paymentReference,
        status: "SUCCESS",
      });
      const sig1 = computeWebhookSignature(payload1, process.env.WEBHOOK_SECRET!);
      const res1 = await processPaymentWebhook(payload1, sig1);
      expect(res1.quotaReset).toBe(true);

      const payload2 = JSON.stringify({
        eventId: "evt_diff_2",
        paymentId: payment.paymentReference,
        status: "SUCCESS",
      });
      const sig2 = computeWebhookSignature(payload2, process.env.WEBHOOK_SECRET!);
      const res2 = await processPaymentWebhook(payload2, sig2);
      expect(res2.quotaReset).toBe(false);

      // Late FAILED event
      const payload3 = JSON.stringify({
        eventId: "evt_late_fail",
        paymentId: payment.paymentReference,
        status: "FAILED",
      });
      const sig3 = computeWebhookSignature(payload3, process.env.WEBHOOK_SECRET!);
      const res3 = await processPaymentWebhook(payload3, sig3);
      expect(res3.paymentStatus).toBe("SUCCESS");

      const dbPayment = await prisma.payment.findUnique({
        where: { paymentReference: payment.paymentReference },
      });
      expect(dbPayment?.status).toBe("SUCCESS");
    });

    it("14. Failed payment does not activate subscription or reset quota", async () => {
      const payment = await createSubscriptionPayment(2);
      const payload = JSON.stringify({
        eventId: "evt_fail_001",
        paymentId: payment.paymentReference,
        status: "FAILED",
      });
      const sig = computeWebhookSignature(payload, process.env.WEBHOOK_SECRET!);

      const res = await processPaymentWebhook(payload, sig);
      expect(res.paymentStatus).toBe("FAILED");
      expect(res.subscriptionActivated).toBe(false);
      expect(res.quotaReset).toBe(false);

      const sub = await prisma.subscription.findFirst({
        where: { providerId: 2 },
      });
      expect(sub?.status).toBe("INACTIVE");
    });

    it("15. Notification failure preserves lead/assignments and retry succeeds without duplicates", async () => {
      const created = await createAndDistributeLead(
        {
          customerName: "Notif Fail Customer",
          mobileNumber: "9000000501",
          city: "Mangalore",
          serviceId: 1,
          description: "Test notification failure",
        },
        { simulateFailure: true }
      );

      expect(created.allocationStatus).toBe("ALLOCATED");
      expect(created.assignedProviders).toHaveLength(3);

      const failed = await getFailedNotifications();
      expect(failed).toHaveLength(3);

      for (const notif of failed) {
        const retried = await retryNotificationById(notif.id, {
          simulateFailure: false,
        });
        expect(retried.alreadySent).toBe(false);
        expect(retried.notification.status).toBe("SENT");
      }

      // Retrying an already SENT notification does not send again or increment retryCount
      const alreadySentRetry = await retryNotificationById(failed[0].id, {
        simulateFailure: false,
      });
      expect(alreadySentRetry.alreadySent).toBe(true);
      expect(alreadySentRetry.notification.status).toBe("SENT");
      expect(alreadySentRetry.notification.retryCount).toBe(2);

      // Concurrent retry protection on a FAILED notification
      const created2 = await createAndDistributeLead(
        {
          customerName: "Notif Concurrent Customer",
          mobileNumber: "9000000502",
          city: "Mangalore",
          serviceId: 2,
          description: "Test concurrent notification retry",
        },
        { simulateFailure: true }
      );
      const targetNotifId = created2.lead.notifications[0].id;
      const concurrentRetries = await Promise.allSettled([
        retryNotificationById(targetNotifId, { simulateFailure: false }),
        retryNotificationById(targetNotifId, { simulateFailure: false }),
      ]);
      const fulfilled = concurrentRetries.filter((r) => r.status === "fulfilled");
      expect(fulfilled.length).toBeGreaterThanOrEqual(1);

      const finalNotif = await prisma.notification.findUniqueOrThrow({
        where: { id: targetNotifId },
      });
      expect(finalNotif.status).toBe("SENT");
      expect(finalNotif.retryCount).toBe(2);

      // Remove failed[0..2] check is now only 2 failed from created2 (remaining 2 notifications)
      const afterRetryFailed = await getFailedNotifications();
      expect(afterRetryFailed).toHaveLength(2);

      const totalNotifications = await prisma.notification.count({
        where: { leadId: created.lead.id },
      });
      expect(totalNotifications).toBe(3);
    });

    it("16. Pending lead allocation retry succeeds once mandatory provider has quota", async () => {
      await prisma.providerQuotaPeriod.updateMany({
        where: { providerId: 1, isActive: true },
        data: { usedLeads: 10 },
      });

      const pendingLead = await createAndDistributeLead({
        customerName: "Retry Customer",
        mobileNumber: "9000000601",
        city: "Mangalore",
        serviceId: 1,
        description: "Should allocate on retry",
      });
      expect(pendingLead.allocationStatus).toBe("PENDING");

      // Restore quota via successful payment webhook
      const payment = await createSubscriptionPayment(1);
      const payload = JSON.stringify({
        eventId: "evt_restore_quota",
        paymentId: payment.paymentReference,
        status: "SUCCESS",
      });
      const sig = computeWebhookSignature(payload, process.env.WEBHOOK_SECRET!);
      await processPaymentWebhook(payload, sig);

      const retried = await retryPendingLeadAllocation(pendingLead.lead.id);
      expect(retried.lead.status).toBe("ALLOCATED");
      expect(retried.lead.leadAssignments).toHaveLength(3);

      // Idempotent second retry creates no duplicate assignments
      const secondRetry = await retryPendingLeadAllocation(pendingLead.lead.id);
      expect(secondRetry.alreadyAllocated).toBe(true);
      expect(secondRetry.lead.leadAssignments).toHaveLength(3);
    });

    it("17. Simultaneous duplicate leads test and read-only database integrity check pass", async () => {
      const dupResult = await testDuplicateLeadsConcurrency(1, 5);
      expect(dupResult.createdCount).toBe(1);
      expect(dupResult.duplicateRejectedCount).toBe(4);
      expect(dupResult.differentServiceAllowed).toBe(true);

      const integrity = await runDatabaseIntegrityChecks();
      expect(integrity.overallStatus).toBe("PASS");
      for (const check of integrity.checks) {
        expect(check.status).toBe("PASS");
      }
    });
  }
);
