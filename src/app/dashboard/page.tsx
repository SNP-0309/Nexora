"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  RefreshCw,
  Search,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  CreditCard,
  Bell,
  KeyRound,
} from "lucide-react";
import { useApp } from "@/frontend/components/providers/AppContext";
import {
  ButtonSpinner,
  DashboardCardSkeleton,
  LeadTableSkeleton,
  ProviderCardSkeleton,
} from "@/frontend/components/ui/Skeletons";
import { ConfirmDialog } from "@/frontend/components/ui/ConfirmDialog";

interface ProviderSummary {
  id: number;
  name: string;
  email: string;
  isActive: boolean;
  servicesOffered: Array<{
    serviceId: number;
    serviceName: string;
    isMandatory: boolean;
  }>;
  monthlyQuota: number;
  usedQuota: number;
  remainingQuota: number;
  totalLeadsReceived: number;
  subscriptionStatus: string;
}

interface DashboardLead {
  id: number;
  customerName: string;
  mobileNumber: string;
  city: string;
  serviceId: number;
  serviceName: string;
  status: "ALLOCATED" | "PENDING";
  pendingReason: string | null;
  createdAt: string;
  assignedProviders: Array<{
    providerId: number;
    providerName: string;
    isMandatory: boolean;
  }>;
}

interface FailedNotification {
  id: number;
  leadId: number;
  providerId: number;
  recipient: string;
  retryCount: number;
  lastError: string | null;
  provider: { id: number; name: string };
}

interface ProviderLeadItem {
  assignmentId: number;
  leadId: number;
  customerName: string;
  mobileNumber: string;
  city: string;
  serviceName: string;
  isMandatory: boolean;
  assignedAt: string;
}

interface PaymentRecord {
  id: number;
  providerId: number;
  paymentReference: string;
  amount: number;
  currency: string;
  status: "PENDING" | "SUCCESS" | "FAILED";
  paidAt: string | null;
  createdAt: string;
  provider: { id: number; name: string; email: string };
  _count: { events: number };
}

interface PaymentEventItem {
  id: number;
  eventId: string;
  status: "SUCCESS" | "FAILED";
  processedAt: string;
}

export default function DashboardPage() {
  const { adminToken, setAdminToken, addToast } = useApp();
  const [tokenDraft, setTokenDraft] = useState("");

  const [initialLoading, setInitialLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [livePolling, setLivePolling] = useState(true);

  const [summary, setSummary] = useState({
    totalProviders: 0,
    totalAllocatedLeads: 0,
    totalPendingLeads: 0,
  });
  const [providers, setProviders] = useState<ProviderSummary[]>([]);
  const [leads, setLeads] = useState<DashboardLead[]>([]);
  const [failedNotifications, setFailedNotifications] = useState<
    FailedNotification[]
  >([]);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1,
  });

  // Filters
  const [search, setSearch] = useState("");
  const [serviceFilter, setServiceFilter] = useState<string>("");
  const [sortOrder, setSortOrder] = useState<"desc" | "asc">("desc");
  const [page, setPage] = useState(1);

  // Interactive Provider Card expansion
  const [expandedProviderId, setExpandedProviderId] = useState<number | null>(
    null
  );
  const [providerLeads, setProviderLeads] = useState<
    Record<number, ProviderLeadItem[]>
  >({});
  const [providerLeadSearch, setProviderLeadSearch] = useState("");
  const [loadingProviderId, setLoadingProviderId] = useState<number | null>(
    null
  );

  // Action states
  const [retryingLeadId, setRetryingLeadId] = useState<number | null>(null);
  const [retryingNotifId, setRetryingNotifId] = useState<number | null>(null);
  const [togglingProviderId, setTogglingProviderId] = useState<number | null>(
    null
  );
  const [subscribeProvider, setSubscribeProvider] =
    useState<ProviderSummary | null>(null);
  const [subscribing, setSubscribing] = useState(false);

  // Payment history & webhook audit
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [expandedPaymentId, setExpandedPaymentId] = useState<number | null>(
    null
  );
  const [paymentEvents, setPaymentEvents] = useState<
    Record<number, PaymentEventItem[]>
  >({});

  const fetchDashboard = useCallback(
    async (isBackground = false) => {
      if (!adminToken) {
        setInitialLoading(false);
        return;
      }

      if (!isBackground) setRefreshing(true);

      try {
        const params = new URLSearchParams({
          page: String(page),
          limit: "10",
          sortOrder,
        });
        if (search.trim()) params.set("search", search.trim());
        if (serviceFilter) params.set("serviceId", serviceFilter);

        const [dashRes, notifRes, payRes] = await Promise.all([
          fetch(`/api/dashboard?${params.toString()}`, {
            headers: { Authorization: `Bearer ${adminToken}` },
          }),
          fetch("/api/notifications/failed", {
            headers: { Authorization: `Bearer ${adminToken}` },
          }),
          fetch("/api/payments", {
            headers: { Authorization: `Bearer ${adminToken}` },
          }),
        ]);

        const dashJson = await dashRes.json();
        const notifJson = await notifRes.json();
        const payJson = await payRes.json();

        if (dashRes.status === 401) {
          addToast({
            type: "error",
            title: "Unauthorized",
            description: "Admin token is invalid.",
          });
          setInitialLoading(false);
          setRefreshing(false);
          return;
        }

        if (dashJson.success && dashJson.data) {
          setSummary(dashJson.data.summary);
          setProviders(dashJson.data.providers);
          setLeads(dashJson.data.leads);
          setPagination(dashJson.data.pagination);
        }
        if (notifJson.success && notifJson.data) {
          setFailedNotifications(notifJson.data.notifications);
        }
        if (payJson.success && Array.isArray(payJson.data)) {
          setPayments(payJson.data);
        }
      } catch {
        if (!isBackground) {
          addToast({
            type: "error",
            title: "Dashboard fetch failed",
            description: "Could not reach backend API.",
          });
        }
      } finally {
        setInitialLoading(false);
        setRefreshing(false);
      }
    },
    [adminToken, page, sortOrder, search, serviceFilter, addToast]
  );

  useEffect(() => {
    fetchDashboard(false);
  }, [fetchDashboard]);

  // Background polling without full-screen loaders
  useEffect(() => {
    if (!adminToken || !livePolling) return;
    const timer = setInterval(() => {
      fetchDashboard(true);
    }, 5000);
    return () => clearInterval(timer);
  }, [adminToken, livePolling, fetchDashboard]);

  const loadProviderLeads = async (providerId: number, queryText = "") => {
    if (!adminToken) return;
    setLoadingProviderId(providerId);
    try {
      const params = new URLSearchParams({ page: "1", limit: "15" });
      if (queryText.trim()) params.set("search", queryText.trim());
      const res = await fetch(
        `/api/providers/${providerId}/leads?${params.toString()}`,
        {
          headers: { Authorization: `Bearer ${adminToken}` },
        }
      );
      const json = await res.json();
      if (json.success && json.data) {
        setProviderLeads((prev) => ({
          ...prev,
          [providerId]: json.data.leads,
        }));
      }
    } finally {
      setLoadingProviderId(null);
    }
  };

  const toggleProvider = (providerId: number) => {
    if (expandedProviderId === providerId) {
      setExpandedProviderId(null);
      return;
    }
    setExpandedProviderId(providerId);
    setProviderLeadSearch("");
    loadProviderLeads(providerId, "");
  };

  const handleRetryLead = async (leadId: number) => {
    setRetryingLeadId(leadId);
    try {
      const res = await fetch(`/api/leads/${leadId}/retry-allocation`, {
        method: "POST",
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const json = await res.json();
      addToast({
        type: json.success ? "success" : "error",
        title: `Lead #${leadId} Retry`,
        description: json.message,
      });
      await fetchDashboard(true);
    } finally {
      setRetryingLeadId(null);
    }
  };

  const handleRetryNotification = async (notifId: number) => {
    setRetryingNotifId(notifId);
    try {
      const res = await fetch(`/api/notifications/${notifId}/retry`, {
        method: "POST",
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      const json = await res.json();
      addToast({
        type: json.success ? "success" : "error",
        title: `Notification #${notifId}`,
        description: json.message,
      });
      await fetchDashboard(true);
    } finally {
      setRetryingNotifId(null);
    }
  };

  const handleConfirmSubscribe = async () => {
    if (!subscribeProvider) return;
    setSubscribing(true);
    try {
      const res = await fetch("/api/subscribe", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ providerId: subscribeProvider.id }),
      });
      const json = await res.json();
      addToast({
        type: res.ok && json.success ? "success" : "error",
        title:
          res.ok && json.success
            ? "Pending Payment Created"
            : "Subscription Failed",
        description:
          res.ok && json.success
            ? `Ref: ${json.data.paymentReference}`
            : json.message,
      });
      setSubscribeProvider(null);
    } finally {
      setSubscribing(false);
    }
  };

  if (!adminToken) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs">
        <div className="flex items-center gap-2 text-zinc-950">
          <KeyRound className="h-5 w-5" />
          <h1 className="text-lg font-semibold">Admin Authentication</h1>
        </div>
        <p className="mt-1.5 text-sm text-zinc-500">
          Enter your `ADMIN_API_TOKEN` to access customer leads, provider
          quotas, and notification recovery.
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
            Unlock Dashboard
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-950">
            Provider & Lead Dashboard
          </h1>
          <p className="mt-1 text-sm text-zinc-500">
            Real-time quotas, provider assignments, and outbox recovery.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setLivePolling((p) => !p)}
            className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
              livePolling
                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                : "border-zinc-200 bg-white text-zinc-600"
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                livePolling ? "bg-emerald-500" : "bg-zinc-400"
              }`}
            />
            {livePolling ? "Live Polling (5s)" : "Polling Paused"}
          </button>

          <motion.button
            whileTap={{ scale: 0.97 }}
            type="button"
            onClick={() => fetchDashboard(false)}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
            />
            Refresh
          </motion.button>
        </div>
      </div>

      {/* Stat Cards */}
      {initialLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <DashboardCardSkeleton key={i} />
          ))}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              label: "Active Providers",
              value: summary.totalProviders,
              sub: "Configured service partners",
            },
            {
              label: "Allocated Leads",
              value: summary.totalAllocatedLeads,
              sub: "Distributed to 3 providers",
            },
            {
              label: "Pending Leads",
              value: summary.totalPendingLeads,
              sub: "Awaiting quota or eligibility",
            },
            {
              label: "Failed Notifications",
              value: failedNotifications.length,
              sub: "Outbox items awaiting retry",
            },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-xl border border-zinc-200 bg-white p-5"
            >
              <p className="text-xs font-medium text-zinc-500">{stat.label}</p>
              <motion.p
                key={stat.value}
                initial={{ opacity: 0.5, y: 3 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.18 }}
                className="mt-2 text-2xl font-semibold tracking-tight text-zinc-950"
              >
                {stat.value}
              </motion.p>
              <p className="mt-1 text-xs text-zinc-400">{stat.sub}</p>
            </div>
          ))}
        </div>
      )}

      {/* Interactive Provider Cards */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-zinc-900">
          Providers & Monthly Quotas
        </h2>
        {initialLoading ? (
          <div className="grid gap-4 md:grid-cols-2">
            {[1, 2, 3, 4].map((i) => (
              <ProviderCardSkeleton key={i} />
            ))}
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {providers.map((prov) => {
              const isExpanded = expandedProviderId === prov.id;
              const pct =
                prov.monthlyQuota > 0
                  ? Math.min(
                      100,
                      Math.round((prov.usedQuota / prov.monthlyQuota) * 100)
                    )
                  : 0;
              const assignedList = providerLeads[prov.id] ?? [];

              return (
                <div
                  key={prov.id}
                  className="overflow-hidden rounded-xl border border-zinc-200 bg-white transition-colors hover:border-zinc-300"
                >
                  <div
                    role="button"
                    tabIndex={0}
                    aria-expanded={isExpanded}
                    onClick={() => toggleProvider(prov.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        toggleProvider(prov.id);
                      }
                    }}
                    className="cursor-pointer p-5 outline-none focus-visible:ring-2 focus-visible:ring-zinc-950"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-sm font-semibold text-zinc-950">
                            {prov.name}
                          </h3>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                              prov.isActive
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-red-50 text-red-700"
                            }`}
                          >
                            {prov.isActive ? "Active" : "Inactive"}
                          </span>
                          <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-700">
                            Sub: {prov.subscriptionStatus}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-zinc-500">
                          {prov.servicesOffered
                            .map(
                              (s) =>
                                `${s.serviceName}${s.isMandatory ? " (Mandatory)" : ""}`
                            )
                            .join(" · ")}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={togglingProviderId === prov.id}
                          onClick={async (e) => {
                            e.stopPropagation();
                            setTogglingProviderId(prov.id);
                            try {
                              const res = await fetch(
                                `/api/providers/${prov.id}`,
                                {
                                  method: "PATCH",
                                  headers: {
                                    "Content-Type": "application/json",
                                    Authorization: `Bearer ${adminToken}`,
                                  },
                                  body: JSON.stringify({
                                    isActive: !prov.isActive,
                                  }),
                                }
                              );
                              const json = await res.json();
                              addToast({
                                type: res.ok && json.success ? "success" : "error",
                                title: prov.name,
                                description: json.message,
                              });
                              await fetchDashboard(true);
                            } finally {
                              setTogglingProviderId(null);
                            }
                          }}
                          className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-white px-2 py-1 text-[11px] font-medium text-zinc-700 hover:bg-zinc-100 disabled:opacity-50"
                        >
                          {togglingProviderId === prov.id ? (
                            <ButtonSpinner className="h-3 w-3" />
                          ) : prov.isActive ? (
                            "Deactivate"
                          ) : (
                            "Activate"
                          )}
                        </button>
                        {isExpanded ? (
                          <ChevronUp className="h-4 w-4 text-zinc-400" />
                        ) : (
                          <ChevronDown className="h-4 w-4 text-zinc-400" />
                        )}
                      </div>
                    </div>

                    {/* Animated Quota Progress Bar */}
                    <div className="mt-4">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-zinc-600">
                          Quota: {prov.usedQuota} / {prov.monthlyQuota} used
                        </span>
                        <span className="font-medium text-zinc-900">
                          {prov.remainingQuota} remaining
                        </span>
                      </div>
                      <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-zinc-100">
                        <motion.div
                          initial={false}
                          animate={{ width: `${pct}%` }}
                          transition={{ duration: 0.3, ease: "easeOut" }}
                          className={`h-full rounded-full ${
                            pct >= 100 ? "bg-red-600" : "bg-zinc-950"
                          }`}
                        />
                      </div>
                      <p className="mt-2 text-[11px] text-zinc-400">
                        Total historical leads received:{" "}
                        {prov.totalLeadsReceived}
                      </p>
                    </div>
                  </div>

                  {/* Expandable Assigned Leads & Subscription Action */}
                  <AnimatePresence initial={false}>
                    {isExpanded && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: "auto", opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.22 }}
                        className="overflow-hidden border-t border-zinc-100 bg-zinc-50/70"
                      >
                        <div className="space-y-3 p-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="relative flex-1">
                              <Search className="absolute top-2.5 left-2.5 h-3.5 w-3.5 text-zinc-400" />
                              <input
                                type="text"
                                value={providerLeadSearch}
                                onChange={(e) => {
                                  setProviderLeadSearch(e.target.value);
                                  loadProviderLeads(prov.id, e.target.value);
                                }}
                                placeholder="Filter assigned leads..."
                                className="w-full rounded-md border border-zinc-200 bg-white py-1.5 pr-3 pl-8 text-xs outline-none focus:border-zinc-950"
                              />
                            </div>
                            <button
                              type="button"
                              onClick={() => setSubscribeProvider(prov)}
                              className="inline-flex items-center gap-1.5 rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-100"
                            >
                              <CreditCard className="h-3.5 w-3.5" />
                              Initiate Payment
                            </button>
                          </div>

                          {loadingProviderId === prov.id ? (
                            <div className="flex items-center gap-2 py-3 text-xs text-zinc-500">
                              <ButtonSpinner className="h-3.5 w-3.5" />
                              Loading assigned leads...
                            </div>
                          ) : assignedList.length === 0 ? (
                            <p className="py-2 text-xs text-zinc-500">
                              No assigned leads found for this provider.
                            </p>
                          ) : (
                            <div className="divide-y divide-zinc-200/70 rounded-lg border border-zinc-200 bg-white">
                              {assignedList.map((item) => (
                                <div
                                  key={item.assignmentId}
                                  className="flex items-center justify-between px-3 py-2 text-xs"
                                >
                                  <div>
                                    <p className="font-medium text-zinc-900">
                                      {item.customerName}{" "}
                                      <span className="font-mono text-zinc-500">
                                        ({item.mobileNumber})
                                      </span>
                                    </p>
                                    <p className="text-[11px] text-zinc-500">
                                      {item.serviceName} · {item.city}
                                    </p>
                                  </div>
                                  <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-medium text-zinc-700">
                                    {item.isMandatory ? "Mandatory" : "Rotated"}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Leads Table */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-zinc-900">Recent Leads</h2>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="absolute top-2.5 left-2.5 h-3.5 w-3.5 text-zinc-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search name, mobile, city..."
                className="rounded-lg border border-zinc-200 bg-white py-1.5 pr-3 pl-8 text-xs outline-none focus:border-zinc-950"
              />
            </div>

            <select
              value={serviceFilter}
              onChange={(e) => {
                setServiceFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by service"
              className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-zinc-950"
            >
              <option value="">All Services</option>
              <option value="1">Service 1</option>
              <option value="2">Service 2</option>
              <option value="3">Service 3</option>
            </select>

            <button
              type="button"
              onClick={() =>
                setSortOrder((prev) => (prev === "desc" ? "asc" : "desc"))
              }
              className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
            >
              Sort: {sortOrder === "desc" ? "Newest" : "Oldest"}
            </button>
          </div>
        </div>

        {initialLoading ? (
          <LeadTableSkeleton rows={5} />
        ) : (
          <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-zinc-200 bg-zinc-50 text-zinc-600">
                <tr>
                  <th className="px-4 py-3 font-medium">Customer</th>
                  <th className="px-4 py-3 font-medium">Service</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Assigned Providers</th>
                  <th className="px-4 py-3 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {leads.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-4 py-8 text-center text-zinc-500"
                    >
                      No leads found matching the current filters.
                    </td>
                  </tr>
                ) : (
                  leads.map((lead) => (
                    <tr key={lead.id} className="hover:bg-zinc-50/60">
                      <td className="px-4 py-3">
                        <p className="font-medium text-zinc-950">
                          {lead.customerName}
                        </p>
                        <p className="font-mono text-[11px] text-zinc-500">
                          {lead.mobileNumber} · {lead.city}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-zinc-700">
                        {lead.serviceName}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${
                            lead.status === "ALLOCATED"
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-amber-50 text-amber-700"
                          }`}
                        >
                          {lead.status}
                        </span>
                        {lead.pendingReason && (
                          <p className="mt-0.5 max-w-xs truncate text-[11px] text-amber-700">
                            {lead.pendingReason}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-zinc-600">
                        {lead.assignedProviders.length > 0
                          ? lead.assignedProviders
                              .map((p) => p.providerName)
                              .join(", ")
                          : "—"}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {lead.status === "PENDING" && (
                          <button
                            type="button"
                            disabled={retryingLeadId === lead.id}
                            onClick={() => handleRetryLead(lead.id)}
                            className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-800 hover:bg-zinc-100 disabled:opacity-50"
                          >
                            {retryingLeadId === lead.id ? (
                              <ButtonSpinner className="h-3 w-3" />
                            ) : (
                              <RotateCcw className="h-3 w-3" />
                            )}
                            Retry
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>

            {/* Pagination */}
            <div className="flex items-center justify-between border-t border-zinc-200 px-4 py-3 text-xs text-zinc-500">
              <span>
                Page {pagination.page} of {Math.max(1, pagination.totalPages)} (
                {pagination.total} total)
              </span>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="rounded-md border border-zinc-200 px-2.5 py-1 font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-40"
                >
                  Prev
                </button>
                <button
                  type="button"
                  disabled={page >= pagination.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="rounded-md border border-zinc-200 px-2.5 py-1 font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Failed Notifications Outbox */}
      {failedNotifications.length > 0 && (
        <section className="space-y-3">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-900">
            <Bell className="h-4 w-4 text-red-600" />
            Failed Notifications Outbox ({failedNotifications.length})
          </h2>
          <div className="divide-y divide-zinc-200 rounded-xl border border-red-200 bg-white">
            {failedNotifications.map((n) => (
              <div
                key={n.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
              >
                <div>
                  <p className="font-medium text-zinc-950">
                    Notification #{n.id} → {n.provider.name} ({n.recipient})
                  </p>
                  <p className="text-[11px] text-red-600">
                    Retries: {n.retryCount} · {n.lastError ?? "Delivery failed"}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={retryingNotifId === n.id}
                  onClick={() => handleRetryNotification(n.id)}
                  className="inline-flex items-center gap-1.5 rounded-md bg-zinc-950 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
                >
                  {retryingNotifId === n.id ? (
                    <ButtonSpinner className="h-3 w-3" />
                  ) : (
                    <RotateCcw className="h-3 w-3" />
                  )}
                  Retry Delivery
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Payments & Webhook Audit Log */}
      <section className="space-y-3">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-900">
          <CreditCard className="h-4 w-4 text-zinc-600" />
          Payments & Webhook Audit Log ({payments.length})
        </h2>
        <div className="divide-y divide-zinc-200 rounded-xl border border-zinc-200 bg-white">
          {payments.length === 0 ? (
            <p className="px-4 py-6 text-center text-xs text-zinc-500">
              No subscription payments recorded yet.
            </p>
          ) : (
            payments.slice(0, 10).map((pay) => {
              const isOpen = expandedPaymentId === pay.id;
              const events = paymentEvents[pay.id] ?? [];
              return (
                <div key={pay.id} className="text-xs">
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={async () => {
                      if (isOpen) {
                        setExpandedPaymentId(null);
                        return;
                      }
                      setExpandedPaymentId(pay.id);
                      const res = await fetch(`/api/payments/${pay.id}/events`, {
                        headers: { Authorization: `Bearer ${adminToken}` },
                      });
                      const json = await res.json();
                      if (json.success && json.data?.events) {
                        setPaymentEvents((prev) => ({
                          ...prev,
                          [pay.id]: json.data.events,
                        }));
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        e.currentTarget.click();
                      }
                    }}
                    className="flex cursor-pointer flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-zinc-50"
                  >
                    <div>
                      <p className="font-mono font-medium text-zinc-950">
                        {pay.paymentReference}
                      </p>
                      <p className="text-[11px] text-zinc-500">
                        {pay.provider.name} · {pay._count.events} webhook event(s)
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                          pay.status === "SUCCESS"
                            ? "bg-emerald-50 text-emerald-700"
                            : pay.status === "FAILED"
                              ? "bg-red-50 text-red-700"
                              : "bg-amber-50 text-amber-700"
                        }`}
                      >
                        {pay.status}
                      </span>
                      {isOpen ? (
                        <ChevronUp className="h-3.5 w-3.5 text-zinc-400" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5 text-zinc-400" />
                      )}
                    </div>
                  </div>
                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: "auto", opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        className="overflow-hidden border-t border-zinc-100 bg-zinc-50 px-4 py-2.5"
                      >
                        {events.length === 0 ? (
                          <p className="text-[11px] text-zinc-500">
                            No webhook events received for this payment yet.
                          </p>
                        ) : (
                          <div className="space-y-1">
                            {events.map((ev) => (
                              <div
                                key={ev.id}
                                className="flex items-center justify-between font-mono text-[11px] text-zinc-700"
                              >
                                <span>{ev.eventId}</span>
                                <span>
                                  {ev.status} ·{" "}
                                  {new Date(ev.processedAt).toLocaleString()}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })
          )}
        </div>
      </section>

      <ConfirmDialog
        open={Boolean(subscribeProvider)}
        title={`Initiate Subscription Payment for ${subscribeProvider?.name ?? ""}?`}
        description="This creates a PENDING payment record in PostgreSQL. The subscription and 10-lead quota reset only activate after a signed SUCCESS webhook."
        confirmLabel="Create Pending Payment"
        loading={subscribing}
        onCancel={() => setSubscribeProvider(null)}
        onConfirm={handleConfirmSubscribe}
      />
    </div>
  );
}
