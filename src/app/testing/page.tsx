"use client";

import React, { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Zap,
  ShieldCheck,
  CreditCard,
  CopyCheck,
  KeyRound,
  ChevronDown,
  ChevronUp,
  RotateCcw,
} from "lucide-react";
import { useApp } from "@/frontend/components/providers/AppContext";
import { ButtonSpinner } from "@/frontend/components/ui/Skeletons";

interface GenerateLeadsResponse {
  totalRequests: number;
  serviceId: number;
  successfulCreations: number;
  allocatedCount: number;
  pendingCount: number;
  failedRequests: number;
  executionDurationMs: number;
  results: Array<{
    index: number;
    ok: boolean;
    leadId?: number;
    status?: string;
    pendingReason?: string | null;
    assignedProviderIds?: number[];
    error?: string;
  }>;
}

interface PaymentSimResponse {
  scenario: string;
  paymentReference: string;
  rejected?: boolean;
  statusCode?: number;
  errorCode?: string;
  message?: string;
  beforeQuota?: {
    quotaLimit: number;
    usedLeads: number;
    remainingQuota: number;
    subscriptionStatus: string;
  };
  afterQuota?: {
    quotaLimit: number;
    usedLeads: number;
    remainingQuota: number;
    subscriptionStatus: string;
  };
}

interface IntegrityReport {
  overallStatus: "PASS" | "FAIL";
  checkedAt: string;
  checks: Array<{
    name: string;
    status: "PASS" | "FAIL";
    count: number;
  }>;
}

export default function TestingPanelPage() {
  const { adminToken, setAdminToken, addToast } = useApp();
  const [tokenDraft, setTokenDraft] = useState("");

  // 1. Concurrent Lead Generation
  const [serviceId, setServiceId] = useState(1);
  const [generatingCount, setGeneratingCount] = useState<1 | 10 | 20 | null>(
    null
  );
  const [genResult, setGenResult] = useState<GenerateLeadsResponse | null>(
    null
  );
  const [showIndividual, setShowIndividual] = useState(false);

  // 2. Duplicate Concurrency Test
  const [dupLoading, setDupLoading] = useState(false);
  const [dupResult, setDupResult] = useState<{
    mobileNumber: string;
    attempts: number;
    createdCount: number;
    duplicateRejectedCount: number;
    differentServiceAllowed: boolean;
  } | null>(null);

  // 3. Payment Webhook Simulation
  const [payProviderId, setPayProviderId] = useState(1);
  const [payScenario, setPayScenario] = useState<
    | "SUCCESS"
    | "FAILED"
    | "DUPLICATE"
    | "INVALID_SIGNATURE"
    | "SAME_PAYMENT_DIFFERENT_EVENT"
  >("SUCCESS");
  const [payLoading, setPayLoading] = useState(false);
  const [payResult, setPayResult] = useState<PaymentSimResponse | null>(null);

  // 4. Integrity & Recovery
  const [integrityLoading, setIntegrityLoading] = useState(false);
  const [integrityReport, setIntegrityReport] =
    useState<IntegrityReport | null>(null);
  const [recoveryLoading, setRecoveryLoading] = useState<
    "allocations" | "notifications" | null
  >(null);

  if (!adminToken) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs">
        <div className="flex items-center gap-2 text-zinc-950">
          <KeyRound className="h-5 w-5" />
          <h1 className="text-lg font-semibold">Admin Authentication</h1>
        </div>
        <p className="mt-1.5 text-sm text-zinc-500">
          Enter your `ADMIN_API_TOKEN` to access protected concurrency, payment,
          and integrity testing tools.
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (tokenDraft.trim()) setAdminToken(tokenDraft);
          }}
          className="mt-4 space-y-3"
        >
          <input
            type="password"
            value={tokenDraft}
            onChange={(e) => setTokenDraft(e.target.value)}
            placeholder="Paste ADMIN_API_TOKEN"
            className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm outline-none focus:border-zinc-950"
          />
          <button
            type="submit"
            className="w-full rounded-lg bg-zinc-950 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800"
          >
            Unlock Testing Panel
          </button>
        </form>
      </div>
    );
  }

  const handleGenerateLeads = async (count: 1 | 10 | 20) => {
    if (generatingCount !== null) return;
    setGeneratingCount(count);
    try {
      const res = await fetch("/api/test/generate-leads", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ count, serviceId }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        addToast({
          type: "error",
          title: "Generation Failed",
          description: json.message,
        });
        return;
      }
      setGenResult(json.data);
      addToast({
        type: "success",
        title: `Processed ${count} Concurrent Lead(s)`,
        description: `${json.data.allocatedCount} allocated, ${json.data.pendingCount} pending in ${json.data.executionDurationMs}ms`,
      });
    } finally {
      setGeneratingCount(null);
    }
  };

  const handleDuplicateTest = async () => {
    setDupLoading(true);
    try {
      const res = await fetch("/api/test/duplicate-leads", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ serviceId, attempts: 5 }),
      });
      const json = await res.json();
      if (json.success) {
        setDupResult(json.data);
        addToast({
          type: "success",
          title: "Duplicate Concurrency Test Complete",
          description: `${json.data.createdCount} created, ${json.data.duplicateRejectedCount} rejected.`,
        });
      } else {
        addToast({
          type: "error",
          title: "Duplicate Test Failed",
          description: json.message,
        });
      }
    } finally {
      setDupLoading(false);
    }
  };

  const handleSimulatePayment = async () => {
    setPayLoading(true);
    try {
      const res = await fetch("/api/test/simulate-payment", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          providerId: payProviderId,
          scenario: payScenario,
        }),
      });
      const json = await res.json();
      if (json.success) {
        setPayResult(json.data);
        addToast({
          type: "success",
          title: `Payment Scenario: ${payScenario}`,
          description: json.message,
        });
      } else {
        addToast({
          type: "error",
          title: "Payment Simulation Error",
          description: json.message,
        });
      }
    } finally {
      setPayLoading(false);
    }
  };

  const handleRunIntegrity = async () => {
    setIntegrityLoading(true);
    try {
      const res = await fetch("/api/test/integrity", {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const json = await res.json();
      if (json.success) {
        setIntegrityReport(json.data);
        addToast({
          type: json.data.overallStatus === "PASS" ? "success" : "error",
          title: `Database Integrity: ${json.data.overallStatus}`,
        });
      }
    } finally {
      setIntegrityLoading(false);
    }
  };

  const handleRecovery = async (type: "allocations" | "notifications") => {
    setRecoveryLoading(type);
    try {
      const endpoint =
        type === "allocations"
          ? "/api/test/retry-allocations"
          : "/api/test/retry-notifications";
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const json = await res.json();
      addToast({
        type: json.success ? "success" : "error",
        title:
          type === "allocations"
            ? "Pending Allocations Retried"
            : "Failed Notifications Retried",
        description: json.message,
      });
    } finally {
      setRecoveryLoading(null);
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-950">
          Concurrency & System Testing Panel
        </h1>
        <p className="mt-1 text-sm text-zinc-500">
          Execute real concurrent lead bursts, signed webhook simulations, and
          read-only PostgreSQL integrity audits.
        </p>
      </div>

      {/* 1. Concurrent Lead Generation */}
      <section className="rounded-2xl border border-zinc-200 bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-zinc-950">
              <Zap className="h-4 w-4" />
              Concurrent Lead Generation
            </h2>
            <p className="mt-0.5 text-xs text-zinc-500">
              Dispatches 1, 10, or 20 genuine concurrent enquiries via{" "}
              <code>Promise.allSettled</code>.
            </p>
          </div>
          <select
            value={serviceId}
            onChange={(e) => setServiceId(Number(e.target.value))}
            disabled={generatingCount !== null}
            aria-label="Target service ID"
            className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium outline-none focus:border-zinc-950"
          >
            <option value={1}>Service 1</option>
            <option value={2}>Service 2</option>
            <option value={3}>Service 3</option>
          </select>
        </div>

        <div className="mt-4 flex flex-wrap gap-2.5">
          {([1, 10, 20] as const).map((cnt) => (
            <motion.button
              key={cnt}
              whileTap={{ scale: 0.97 }}
              type="button"
              disabled={generatingCount !== null}
              onClick={() => handleGenerateLeads(cnt)}
              className="inline-flex items-center gap-2 rounded-lg bg-zinc-950 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-zinc-800 disabled:opacity-50"
            >
              {generatingCount === cnt && (
                <ButtonSpinner className="h-3.5 w-3.5" />
              )}
              {generatingCount === cnt
                ? `Processing ${cnt} requests...`
                : `Generate ${cnt} Lead${cnt > 1 ? "s" : ""}`}
            </motion.button>
          ))}
        </div>

        <AnimatePresence>
          {genResult && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="mt-5 space-y-3 rounded-xl border border-zinc-200 bg-zinc-50/70 p-4"
            >
              <div className="grid gap-3 sm:grid-cols-4">
                <div className="rounded-lg border border-zinc-200 bg-white p-3">
                  <p className="text-[11px] text-zinc-500">Allocated</p>
                  <p className="mt-1 text-lg font-semibold text-emerald-700">
                    {genResult.allocatedCount}
                  </p>
                </div>
                <div className="rounded-lg border border-zinc-200 bg-white p-3">
                  <p className="text-[11px] text-zinc-500">Pending (Quota)</p>
                  <p className="mt-1 text-lg font-semibold text-amber-700">
                    {genResult.pendingCount}
                  </p>
                </div>
                <div className="rounded-lg border border-zinc-200 bg-white p-3">
                  <p className="text-[11px] text-zinc-500">Failed</p>
                  <p className="mt-1 text-lg font-semibold text-red-700">
                    {genResult.failedRequests}
                  </p>
                </div>
                <div className="rounded-lg border border-zinc-200 bg-white p-3">
                  <p className="text-[11px] text-zinc-500">Duration</p>
                  <p className="mt-1 font-mono text-lg font-semibold text-zinc-950">
                    {genResult.executionDurationMs}ms
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setShowIndividual((p) => !p)}
                className="inline-flex items-center gap-1 text-xs font-medium text-zinc-700 hover:text-zinc-950"
              >
                {showIndividual ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
                {showIndividual
                  ? "Hide individual results"
                  : `View ${genResult.results.length} individual results`}
              </button>

              <AnimatePresence>
                {showIndividual && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    className="max-h-60 overflow-y-auto rounded-lg border border-zinc-200 bg-white divide-y divide-zinc-100"
                  >
                    {genResult.results.map((r) => (
                      <div
                        key={r.index}
                        className="flex items-center justify-between px-3 py-2 text-xs"
                      >
                        <span className="font-mono text-zinc-700">
                          #{r.index} · Lead {r.leadId ?? "—"}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                            r.status === "ALLOCATED"
                              ? "bg-emerald-50 text-emerald-700"
                              : r.status === "PENDING"
                                ? "bg-amber-50 text-amber-700"
                                : "bg-red-50 text-red-700"
                          }`}
                        >
                          {r.status ?? "ERROR"}
                        </span>
                      </div>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          )}
        </AnimatePresence>
      </section>

      {/* 2. Duplicate Concurrency & Payment Simulation */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Duplicate Concurrency */}
        <section className="rounded-2xl border border-zinc-200 bg-white p-6">
          <h2 className="flex items-center gap-2 text-base font-semibold text-zinc-950">
            <CopyCheck className="h-4 w-4" />
            Simultaneous Duplicate Test
          </h2>
          <p className="mt-0.5 text-xs text-zinc-500">
            Fires 5 simultaneous requests with the same mobile & service, plus 1
            for an alternate service.
          </p>
          <motion.button
            whileTap={{ scale: 0.97 }}
            type="button"
            disabled={dupLoading}
            onClick={handleDuplicateTest}
            className="mt-4 inline-flex items-center gap-2 rounded-lg border border-zinc-200 bg-zinc-950 px-4 py-2 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
          >
            {dupLoading && <ButtonSpinner className="h-3.5 w-3.5" />}
            Run Duplicate Concurrency Test
          </motion.button>

          {dupResult && (
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              className="mt-4 space-y-1.5 rounded-xl border border-zinc-200 bg-zinc-50 p-3.5 text-xs"
            >
              <p>
                Mobile:{" "}
                <span className="font-mono font-medium">
                  {dupResult.mobileNumber}
                </span>
              </p>
              <p className="text-emerald-700">
                Created for same service: {dupResult.createdCount} /{" "}
                {dupResult.attempts}
              </p>
              <p className="text-zinc-700">
                Rejected as duplicate (409): {dupResult.duplicateRejectedCount}
              </p>
              <p className="text-emerald-700">
                Different service allowed:{" "}
                {dupResult.differentServiceAllowed ? "YES" : "NO"}
              </p>
            </motion.div>
          )}
        </section>

        {/* Payment Webhook Simulation */}
        <section className="rounded-2xl border border-zinc-200 bg-white p-6">
          <h2 className="flex items-center gap-2 text-base font-semibold text-zinc-950">
            <CreditCard className="h-4 w-4" />
            Payment Webhook Simulation
          </h2>
          <p className="mt-0.5 text-xs text-zinc-500">
            Uses real HMAC-SHA256 signing and payment processing transactions.
          </p>

          <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
            <select
              value={payProviderId}
              onChange={(e) => setPayProviderId(Number(e.target.value))}
              aria-label="Provider ID"
              className="rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs outline-none focus:border-zinc-950"
            >
              {[1, 2, 3, 4, 5, 6, 7, 8].map((id) => (
                <option key={id} value={id}>
                  Provider {id}
                </option>
              ))}
            </select>

            <select
              value={payScenario}
              onChange={(e) =>
                setPayScenario(e.target.value as typeof payScenario)
              }
              aria-label="Webhook scenario"
              className="rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs outline-none focus:border-zinc-950"
            >
              <option value="SUCCESS">SUCCESS (Reset Quota)</option>
              <option value="FAILED">FAILED (No Activation)</option>
              <option value="DUPLICATE">DUPLICATE (Same Event ID)</option>
              <option value="INVALID_SIGNATURE">
                INVALID_SIGNATURE (401)
              </option>
              <option value="SAME_PAYMENT_DIFFERENT_EVENT">
                SAME_PAYMENT_DIFFERENT_EVENT
              </option>
            </select>
          </div>

          <motion.button
            whileTap={{ scale: 0.97 }}
            type="button"
            disabled={payLoading}
            onClick={handleSimulatePayment}
            className="mt-3 inline-flex items-center gap-2 rounded-lg bg-zinc-950 px-4 py-2 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
          >
            {payLoading && <ButtonSpinner className="h-3.5 w-3.5" />}
            Run Webhook Scenario
          </motion.button>

          {payResult && (
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              className="mt-4 space-y-2 rounded-xl border border-zinc-200 bg-zinc-50 p-3.5 text-xs"
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold text-zinc-900">
                  {payResult.scenario}
                </span>
                <span className="font-mono text-[11px] text-zinc-500">
                  {payResult.paymentReference}
                </span>
              </div>
              {payResult.rejected && (
                <p className="text-red-700">
                  Rejected HTTP {payResult.statusCode} ({payResult.errorCode})
                </p>
              )}
              {payResult.beforeQuota && payResult.afterQuota && (
                <div className="grid grid-cols-2 gap-2 pt-1 text-[11px]">
                  <div className="rounded border border-zinc-200 bg-white p-2">
                    <p className="text-zinc-500">Before</p>
                    <p className="font-medium">
                      Remaining: {payResult.beforeQuota.remainingQuota}/
                      {payResult.beforeQuota.quotaLimit}
                    </p>
                  </div>
                  <div className="rounded border border-zinc-200 bg-white p-2">
                    <p className="text-zinc-500">After</p>
                    <p className="font-medium">
                      Remaining: {payResult.afterQuota.remainingQuota}/
                      {payResult.afterQuota.quotaLimit}
                    </p>
                  </div>
                </div>
              )}
            </motion.div>
          )}
        </section>
      </div>

      {/* 3. Recovery & Read-Only Database Integrity */}
      <section className="rounded-2xl border border-zinc-200 bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-zinc-950">
              <ShieldCheck className="h-4 w-4" />
              Recovery & Database Integrity Audit
            </h2>
            <p className="mt-0.5 text-xs text-zinc-500">
              Read-only PostgreSQL verification across 10 consistency invariants.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={recoveryLoading !== null}
              onClick={() => handleRecovery("allocations")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50 disabled:opacity-50"
            >
              {recoveryLoading === "allocations" ? (
                <ButtonSpinner className="h-3.5 w-3.5" />
              ) : (
                <RotateCcw className="h-3.5 w-3.5" />
              )}
              Retry Pending Allocations
            </button>
            <button
              type="button"
              disabled={recoveryLoading !== null}
              onClick={() => handleRecovery("notifications")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-50 disabled:opacity-50"
            >
              {recoveryLoading === "notifications" ? (
                <ButtonSpinner className="h-3.5 w-3.5" />
              ) : (
                <RotateCcw className="h-3.5 w-3.5" />
              )}
              Retry Failed Notifications
            </button>
            <motion.button
              whileTap={{ scale: 0.97 }}
              type="button"
              disabled={integrityLoading}
              onClick={handleRunIntegrity}
              className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-950 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
            >
              {integrityLoading && <ButtonSpinner className="h-3.5 w-3.5" />}
              Run Integrity Audit
            </motion.button>
          </div>
        </div>

        {integrityReport && (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            className="mt-4 grid gap-2 sm:grid-cols-2"
          >
            {integrityReport.checks.map((chk) => (
              <div
                key={chk.name}
                className="flex items-center justify-between rounded-lg border border-zinc-200 px-3 py-2 text-xs"
              >
                <span className="font-mono text-zinc-700">{chk.name}</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                    chk.status === "PASS"
                      ? "bg-emerald-50 text-emerald-700"
                      : "bg-red-50 text-red-700"
                  }`}
                >
                  {chk.status} ({chk.count})
                </span>
              </div>
            ))}
          </motion.div>
        )}
      </section>
    </div>
  );
}
