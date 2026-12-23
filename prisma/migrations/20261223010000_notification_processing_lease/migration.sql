-- Add PROCESSING value to NotificationStatus enum
ALTER TYPE "NotificationStatus" ADD VALUE IF NOT EXISTS 'PROCESSING';

-- Add processingUntil column for atomic claim lease
ALTER TABLE "Notification"
ADD COLUMN IF NOT EXISTS "processingUntil" TIMESTAMP(3);

-- Backfill any existing LeadAssignment records that lack a Notification row
INSERT INTO "Notification" (
  "leadId",
  "providerId",
  "leadAssignmentId",
  "channel",
  "recipient",
  "subject",
  "body",
  "status",
  "retryCount",
  "createdAt",
  "updatedAt"
)
SELECT
  la."leadId",
  la."providerId",
  la."id",
  'EMAIL'::"NotificationChannel",
  p."email",
  'New Lead Assigned: ' || s."name" || ' - ' || l."city",
  'Hello ' || p."name" || ', a new lead (#' || l."id" || ') from ' || l."customerName" || ' (' || l."mobileNumber" || ') in ' || l."city" || ' has been assigned to you: "' || l."description" || '".',
  'PENDING'::"NotificationStatus",
  0,
  NOW(),
  NOW()
FROM "LeadAssignment" la
JOIN "Lead" l ON l."id" = la."leadId"
JOIN "Service" s ON s."id" = l."serviceId"
JOIN "Provider" p ON p."id" = la."providerId"
LEFT JOIN "Notification" n ON n."leadAssignmentId" = la."id"
WHERE n."id" IS NULL;
