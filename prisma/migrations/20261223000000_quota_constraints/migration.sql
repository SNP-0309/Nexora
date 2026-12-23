-- Enforce usedLeads between 0 and quotaLimit at the database level
ALTER TABLE "ProviderQuotaPeriod"
ADD CONSTRAINT "ProviderQuotaPeriod_usedLeads_range_check"
CHECK ("usedLeads" >= 0 AND "usedLeads" <= "quotaLimit");

-- Prevent overlapping active quota periods for the same provider
CREATE UNIQUE INDEX "ProviderQuotaPeriod_one_active_per_provider_idx"
ON "ProviderQuotaPeriod" ("providerId")
WHERE "isActive" = true;
