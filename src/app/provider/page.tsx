"use client";

import React, { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  UserCheck,
  LogOut,
  Search,
  RefreshCw,
  Mail,
  CreditCard,
} from "lucide-react";
import { useApp } from "@/frontend/components/providers/AppContext";
import {
  ButtonSpinner,
  DashboardCardSkeleton,
  LeadTableSkeleton,
} from "@/frontend/components/ui/Skeletons";
import { ConfirmDialog } from "@/frontend/components/ui/ConfirmDialog";

interface ProviderProfile {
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

interface AssignedLead {
  assignmentId: number;
  leadId: number;
  customerName: string;
  mobileNumber: string;
  city: string;
  serviceName: string;
  description: string;
  isMandatory: boolean;
  assignedAt: string;
}

export default function ProviderPortalPage() {
  const { providerSession, setProviderSession, addToast } = useApp();

  const [emailInput, setEmailInput] = useState("provider1@prowider.test");
  const [signingIn, setSigningIn] = useState(false);

  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [profile, setProfile] = useState<ProviderProfile | null>(null);
  const [leads, setLeads] = useState<AssignedLead[]>([]);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({
    page: 1,
    totalPages: 1,
    total: 0,
  });
  const [confirmRenewOpen, setConfirmRenewOpen] = useState(false);
  const [renewing, setRenewing] = useState(false);

  const fetchProviderData = useCallback(
    async (isBackground = false) => {
      if (!providerSession) return;
      if (!isBackground) setRefreshing(true);

      try {
        const params = new URLSearchParams({
          page: String(page),
          limit: "10",
          sortOrder: "desc",
        });
        if (search.trim()) params.set("search", search.trim());

        const [provRes, leadsRes] = await Promise.all([
          fetch(`/api/providers/${providerSession.providerId}`),
          fetch(
            `/api/providers/${providerSession.providerId}/leads?${params.toString()}`,
            {
              headers: {
                Authorization: `Bearer ${providerSession.token}`,
              },
            }
          ),
        ]);

        if (leadsRes.status === 401 || leadsRes.status === 403) {
          setProviderSession(null);
          addToast({
            type: "error",
            title: "Session Expired",
            description: "Please sign in again.",
          });
          return;
        }

        const provJson = await provRes.json();
        const leadsJson = await leadsRes.json();

        if (provJson.success) setProfile(provJson.data);
        if (leadsJson.success) {
          setLeads(leadsJson.data.leads);
          setPagination(leadsJson.data.pagination);
        }
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [providerSession, page, search, setProviderSession, addToast]
  );

  useEffect(() => {
    if (providerSession) {
      setLoading(true);
      fetchProviderData(false);
    }
  }, [providerSession, fetchProviderData]);

  useEffect(() => {
    if (!providerSession) return;
    const timer = setInterval(() => fetchProviderData(true), 5000);
    return () => clearInterval(timer);
  }, [providerSession, fetchProviderData]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSigningIn(true);
    try {
      const res = await fetch("/api/provider-auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: emailInput.trim() }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        addToast({
          type: "error",
          title: "Login Failed",
          description: json.message || "Provider not found",
        });
        return;
      }

      setProviderSession({
        token: json.data.token,
        providerId: json.data.provider.id,
        name: json.data.provider.name,
        email: json.data.provider.email,
      });
      addToast({
        type: "success",
        title: `Welcome, ${json.data.provider.name}`,
        description: "Signed in to Provider Portal.",
      });
    } finally {
      setSigningIn(false);
    }
  };

  if (!providerSession) {
    return (
      <div className="mx-auto max-w-md space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-950">
            Provider Login
          </h1>
          <p className="mt-1 text-sm text-zinc-500">
            Sign in with your registered provider email to view your monthly
            quota, subscription status, and assigned customer leads.
          </p>
        </div>

        <form
          onSubmit={handleLogin}
          className="space-y-4 rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs"
        >
          <div>
            <label
              htmlFor="providerEmail"
              className="block text-xs font-medium text-zinc-700"
            >
              Provider Email
            </label>
            <div className="relative mt-1.5">
              <Mail className="absolute top-2.5 left-3 h-4 w-4 text-zinc-400" />
              <input
                id="providerEmail"
                type="email"
                required
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                placeholder="provider1@prowider.test"
                className="w-full rounded-lg border border-zinc-200 py-2 pr-3 pl-9 text-sm outline-none focus:border-zinc-950 focus:ring-2 focus:ring-zinc-950/10"
              />
            </div>
          </div>

          <div>
            <p className="text-[11px] font-medium text-zinc-500">
              Quick Select Seeded Provider:
            </p>
            <div className="mt-1.5 grid grid-cols-4 gap-1.5">
              {[1, 2, 3, 4, 5, 6, 7, 8].map((id) => {
                const mail = `provider${id}@prowider.test`;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setEmailInput(mail)}
                    className={`rounded-md border px-2 py-1 text-xs font-medium transition-colors ${
                      emailInput === mail
                        ? "border-zinc-950 bg-zinc-950 text-white"
                        : "border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100"
                    }`}
                  >
                    P{id}
                  </button>
                );
              })}
            </div>
          </div>

          <motion.button
            whileTap={{ scale: 0.98 }}
            type="submit"
            disabled={signingIn}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-zinc-950 px-4 py-2.5 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-60"
          >
            {signingIn ? (
              <>
                <ButtonSpinner className="h-4 w-4" />
                Signing In...
              </>
            ) : (
              <>
                <UserCheck className="h-4 w-4" />
                Sign In as Provider
              </>
            )}
          </motion.button>
        </form>
      </div>
    );
  }

  const pct =
    profile && profile.monthlyQuota > 0
      ? Math.min(
          100,
          Math.round((profile.usedQuota / profile.monthlyQuota) * 100)
        )
      : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-950">
            {providerSession.name} Portal
          </h1>
          <p className="mt-0.5 text-sm text-zinc-500">
            Signed in as{" "}
            <span className="font-mono text-zinc-700">
              {providerSession.email}
            </span>
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setConfirmRenewOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-950 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-800"
          >
            <CreditCard className="h-3.5 w-3.5" />
            Renew 10-Lead Pack
          </button>
          <button
            type="button"
            disabled={refreshing}
            onClick={() => fetchProviderData(false)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
            />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => {
              setProviderSession(null);
              setProfile(null);
              setLeads([]);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </div>

      {loading && !profile ? (
        <div className="grid gap-4 sm:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <DashboardCardSkeleton key={i} />
          ))}
        </div>
      ) : (
        profile && (
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-zinc-200 bg-white p-5">
              <p className="text-xs font-medium text-zinc-500">
                Monthly Quota
              </p>
              <p className="mt-2 text-2xl font-semibold text-zinc-950">
                {profile.remainingQuota} / {profile.monthlyQuota}
              </p>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-zinc-100">
                <motion.div
                  initial={false}
                  animate={{ width: `${pct}%` }}
                  transition={{ duration: 0.3 }}
                  className="h-full rounded-full bg-zinc-950"
                />
              </div>
            </div>

            <div className="rounded-xl border border-zinc-200 bg-white p-5">
              <p className="text-xs font-medium text-zinc-500">
                Subscription & Status
              </p>
              <p className="mt-2 text-2xl font-semibold text-zinc-950">
                {profile.subscriptionStatus}
              </p>
              <p className="mt-1 text-xs text-zinc-500">
                Account: {profile.isActive ? "Active" : "Inactive"}
              </p>
            </div>

            <div className="rounded-xl border border-zinc-200 bg-white p-5">
              <p className="text-xs font-medium text-zinc-500">
                Total Historical Leads
              </p>
              <p className="mt-2 text-2xl font-semibold text-zinc-950">
                {profile.totalLeadsReceived}
              </p>
              <p className="mt-1 text-xs text-zinc-500">
                {profile.servicesOffered.map((s) => s.serviceName).join(", ")}
              </p>
            </div>
          </div>
        )
      )}

      {/* Assigned Leads */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-zinc-900">
            My Assigned Leads
          </h2>
          <div className="relative">
            <Search className="absolute top-2.5 left-2.5 h-3.5 w-3.5 text-zinc-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search customer, mobile, city..."
              className="rounded-lg border border-zinc-200 bg-white py-1.5 pr-3 pl-8 text-xs outline-none focus:border-zinc-950"
            />
          </div>
        </div>

        {loading && leads.length === 0 ? (
          <LeadTableSkeleton rows={4} />
        ) : (
          <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-zinc-200 bg-zinc-50 text-zinc-600">
                <tr>
                  <th className="px-4 py-3 font-medium">Customer</th>
                  <th className="px-4 py-3 font-medium">Service</th>
                  <th className="px-4 py-3 font-medium">Description</th>
                  <th className="px-4 py-3 font-medium">Allocation Type</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {leads.length === 0 ? (
                  <tr>
                    <td
                      colSpan={4}
                      className="px-4 py-8 text-center text-zinc-500"
                    >
                      No leads assigned yet.
                    </td>
                  </tr>
                ) : (
                  leads.map((l) => (
                    <tr key={l.assignmentId} className="hover:bg-zinc-50/60">
                      <td className="px-4 py-3">
                        <p className="font-medium text-zinc-950">
                          {l.customerName}
                        </p>
                        <p className="font-mono text-[11px] text-zinc-500">
                          {l.mobileNumber} · {l.city}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-zinc-700">
                        {l.serviceName}
                      </td>
                      <td className="max-w-xs truncate px-4 py-3 text-zinc-600">
                        {l.description}
                      </td>
                      <td className="px-4 py-3">
                        <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-700">
                          {l.isMandatory ? "Mandatory" : "Round-Robin"}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>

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
      </div>

      <ConfirmDialog
        open={confirmRenewOpen}
        title="Initiate 10-Lead Pack Renewal?"
        description="This creates a PENDING subscription payment for your account. Your new 10-lead quota period starts once the payment webhook is verified."
        confirmLabel="Initiate Payment"
        loading={renewing}
        onCancel={() => setConfirmRenewOpen(false)}
        onConfirm={async () => {
          setRenewing(true);
          try {
            const res = await fetch("/api/subscribe", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${providerSession.token}`,
              },
              body: JSON.stringify({ providerId: providerSession.providerId }),
            });
            const json = await res.json();
            addToast({
              type: res.ok && json.success ? "success" : "error",
              title:
                res.ok && json.success
                  ? "Pending Payment Created"
                  : "Renewal Notice",
              description:
                res.ok && json.success
                  ? `Reference: ${json.data.paymentReference}`
                  : json.message,
            });
            setConfirmRenewOpen(false);
          } finally {
            setRenewing(false);
          }
        }}
      />
    </div>
  );
}
