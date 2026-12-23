# Prowider – Lead Generation & Automatic Distribution System (Backend)

A production-grade Next.js App Router + TypeScript + PostgreSQL (Neon) + Prisma ORM backend for lead generation, fair & concurrency-safe automatic lead distribution, subscription billing with HMAC-SHA256 webhook verification, and outbox-based notification recovery.

> **Phase 1 Scope**: Backend REST APIs only (no frontend UI). All endpoints are independently testable via Postman and verified with PostgreSQL integration tests.

---

## 1. Project Installation

```bash
npm install
npx prisma generate
```

---

## 2. PostgreSQL & Neon Database Setup

1. Create a PostgreSQL database on [Neon](https://neon.tech) (or use a local PostgreSQL 15+ instance).
2. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
3. Configure the environment variables in `.env`:
   - `DATABASE_URL`: Neon **pooled** connection string (`...-pooler...sslmode=require`) used by Prisma Client at runtime.
   - `DIRECT_URL`: Neon **direct** (non-pooled) connection string used by Prisma Migrate.
   - `TEST_DATABASE_URL`: Dedicated PostgreSQL test database URL used by Vitest integration tests.
   - `WEBHOOK_SECRET`: Strong random hex string for HMAC-SHA256 webhook signature verification.
   - `ADMIN_API_TOKEN`: Strong random bearer token for admin-protected endpoints (`/api/dashboard`, `/api/leads/pending`, `/api/providers/:id/leads`, `/api/notifications/*`, `/api/test/*`).

---

## 3. Database Migrations & Seeding

Run initial Prisma migration:
```bash
npx prisma migrate dev --name init
```

Seed the database (idempotent — safe to run repeatedly):
```bash
npm run db:seed
```

Seeded baseline:
- **3 Services**: Service 1, Service 2, Service 3
- **8 Active Providers**:
  - Providers 1, 2, 3, 4 offer **Service 1** (Provider 1 mandatory) & **Service 3** (Providers 1 & 4 mandatory)
  - Providers 5, 6, 7, 8 offer **Service 2** (Provider 5 mandatory) & **Service 3**
- **Initial Quota**: Each provider starts with an active `ProviderQuotaPeriod` of `10` leads.

---

## 4. Running the Development Server

```bash
npm run dev
```

The API server runs at `http://localhost:3000`. Verify database connectivity with:
```
GET http://localhost:3000/api/health
```

---

## 5. Testing APIs in Postman

1. Import `postman/Prowider_API.postman_collection.json` into Postman.
2. Import `postman/Prowider_Environment.postman_environment.json` and select it as the active environment.
3. Set `adminToken` and `webhookSecret` in the Postman environment to match your `.env` values.
4. The `Payment Webhook (Signed HMAC-SHA256)` request includes a Postman **Pre-request Script** that automatically computes `x-webhook-signature` over the raw request body using `CryptoJS.HmacSHA256`.

---

## 6. Automated Integration Tests

Run the integration test suite against `TEST_DATABASE_URL`:
```bash
npm test
```

The suite covers:
- Valid lead creation & mobile normalization
- Duplicate mobile + same service (`409 DUPLICATE_LEAD`)
- Same mobile + different services (allowed)
- Mandatory provider rules for Services 1, 2, and 3
- Persistent round-robin fairness
- Quota exhaustion & inactive mandatory provider (`PENDING` with no partial allocations)
- 20 simultaneous lead submissions under `pg_advisory_xact_lock`
- Valid payment webhook, invalid signature (`401`), duplicate `eventId`, same payment with different `eventId`s, late `FAILED` event protection, and failed payments
- Notification failure outbox & retry without duplicates
- Pending lead allocation retry

---

## 7. Architecture & Design Decisions

### Database Architecture
Normalized relational schema in `prisma/schema.prisma`:
- `Service`, `Provider`, `ProviderService` (with `isMandatory` flag and unique `(providerId, serviceId)`)
- `Lead` (composite unique `(normalizedMobile, serviceId)` prevents duplicate enquiries per service)
- `LeadAssignment` (composite unique `(leadId, providerId)` prevents duplicate assignments)
- `AllocationRotation` (persists `lastProviderId` per `serviceId` in PostgreSQL)
- `ProviderQuotaPeriod` (tracks `quotaLimit`, `usedLeads`, `isActive`, and unique `paymentId` to prevent multiple quota resets per payment)
- `Subscription`, `Payment`, `PaymentEvent` (unique `eventId` for webhook idempotency)
- `Notification` (unique `leadAssignmentId` outbox record per assignment)

### Lead Allocation Algorithm
- **Service 1**: Provider 1 (mandatory) + 2 from {2, 3, 4}
- **Service 2**: Provider 5 (mandatory) + 2 from {6, 7, 8}
- **Service 3**: Providers 1 & 4 (mandatory) + 1 from {2, 3, 5, 6, 7, 8}
- Every allocated lead is assigned to **exactly 3 distinct active providers** with available quota.
- Optional providers are chosen via circular round-robin starting strictly after `AllocationRotation.lastProviderId`.
- If a mandatory provider is inactive or out of quota, or fewer than 3 eligible providers exist, the lead is committed as `PENDING` with a `pendingReason` and zero assignments.

### Concurrency Protection
All allocation, quota consumption, payment quota resets, and allocation retries run inside PostgreSQL interactive transactions (`prisma.$transaction`) guarded by a shared transaction-level advisory lock:
```sql
SELECT pg_advisory_xact_lock(918273645)
```
This eliminates race conditions across 20+ concurrent requests without relying on JavaScript memory locks.

### Billing-Period Assumption (Explicit Documentation)
The assignment specifies a monthly subscription of 10 leads and payment-triggered quota resets without defining whether calendar-month boundaries override payment dates. This implementation uses **payment-based rolling monthly periods**:
- Each verified `SUCCESS` payment deactivates any prior active `ProviderQuotaPeriod`, starts a new active `ProviderQuotaPeriod` (`quotaLimit = 10`, `usedLeads = 0`, `periodStart = now`, `periodEnd = now + 1 month`), and activates `Subscription`.
- Historical leads received are tracked independently via `LeadAssignment` counts so resetting the current period's quota never erases historical totals.

### Webhook Security
- Reads raw request body (`request.text()`).
- Verifies `x-webhook-signature` using HMAC-SHA256 and `crypto.timingSafeEqual`.
- Rejects invalid or missing signatures with `HTTP 401`.
- Enforces `eventId` uniqueness in `PaymentEvent`, `paymentId` uniqueness in `ProviderQuotaPeriod`, and prevents late `FAILED` webhooks from reversing an already `SUCCESS` payment.

### Notification Outbox & Error Recovery
- One `Notification` (`PENDING`) record is created inside the allocation transaction per `LeadAssignment`.
- The simulated email adapter runs **after** the transaction commits so delivery failures mark the notification `FAILED` (with `retryCount`, `lastError`, `lastAttemptAt`) without rolling back the lead or its assignments.
- Controlled failure testing is supported via header `x-simulate-notification-failure: true` or `SIMULATE_NOTIFICATION_FAILURE=true`.

---

## 8. Complete API Endpoint List

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | Public | Database health check |
| `POST` | `/api/leads` | Public | Submit customer enquiry & auto-distribute |
| `GET` | `/api/services` | Public | List services & provider mappings |
| `GET` | `/api/providers` | Public | List providers with quotas & subscription status |
| `GET` | `/api/providers/:id` | Public | Get single provider details |
| `GET` | `/api/providers/:id/leads` | Admin | Paginated/searchable leads for a provider |
| `GET` | `/api/dashboard` | Admin | Polling-ready dashboard summary & leads |
| `GET` | `/api/leads/pending` | Admin | List pending leads with pagination/filters |
| `POST` | `/api/leads/:id/retry-allocation` | Admin | Retry allocation for a pending lead |
| `POST` | `/api/subscribe` | Admin | Initiate `PENDING` subscription payment |
| `POST` | `/api/webhook/payment-success` | HMAC | Process signed payment webhook (`SUCCESS`/`FAILED`) |
| `GET` | `/api/payments` | Admin | List all payments with provider & event counts |
| `GET` | `/api/payments/:id` | Admin | Get payment details, provider & event history |
| `GET` | `/api/payments/:id/events` | Admin | Get webhook event history for a payment |
| `GET` | `/api/notifications` | Admin | List notification outbox records (optional `?status=`) |
| `GET` | `/api/notifications/failed` | Admin | List failed notification outbox records |
| `POST` | `/api/notifications/:id/retry` | Admin | Atomically claim & retry a failed/pending notification |
| `POST` | `/api/test/generate-leads` | Admin | Generate 1, 10, or 20 concurrent leads |
| `POST` | `/api/test/duplicate-leads` | Admin | Test simultaneous duplicate enquiry rejection |
| `POST` | `/api/test/simulate-payment` | Admin | Simulate webhook scenarios |
| `POST` | `/api/test/retry-notifications` | Admin | Retry all failed notifications |
| `POST` | `/api/test/retry-allocations` | Admin | Retry up to 20 pending lead allocations |
| `GET` | `/api/test/quotas` | Admin | Snapshot of provider quotas & rotation state |
| `GET` | `/api/test/integrity` | Admin | Read-only database integrity verification |

---

## 9. Deployment Requirements

- **Runtime**: Node.js 20+ (Next.js App Router)
- **Database**: PostgreSQL 15+ (Neon recommended, with `DATABASE_URL` pooled & `DIRECT_URL` direct)
- **Build & Start**:
  ```bash
  npx prisma migrate deploy
  npm run build
  npm start
  ```
