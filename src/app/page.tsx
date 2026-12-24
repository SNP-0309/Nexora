"use client";

import React, { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  CheckCircle2,
  AlertTriangle,
  Clock,
  Send,
  Sparkles,
} from "lucide-react";
import { useApp } from "@/frontend/components/providers/AppContext";
import { ButtonSpinner } from "@/frontend/components/ui/Skeletons";

interface ServiceOption {
  id: number;
  name: string;
  description: string | null;
  isActive: boolean;
}

interface LeadSubmissionResult {
  lead: {
    id: number;
    customerName: string;
    mobileNumber: string;
    city: string;
    serviceId: number;
    status: "ALLOCATED" | "PENDING";
    pendingReason: string | null;
  };
  allocationStatus: "ALLOCATED" | "PENDING";
  pendingReason: string | null;
  assignedProviders: Array<{
    providerId: number;
    name: string;
    email: string;
    isMandatory: boolean;
  }>;
}

export default function CustomerEnquiryPage() {
  const { addToast } = useApp();
  const [services, setServices] = useState<ServiceOption[]>([]);
  const [loadingServices, setLoadingServices] = useState(true);

  const [customerName, setCustomerName] = useState("");
  const [mobileNumber, setMobileNumber] = useState("");
  const [city, setCity] = useState("");
  const [serviceId, setServiceId] = useState<number>(1);
  const [description, setDescription] = useState("");

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [apiError, setApiError] = useState<{
    code?: string;
    message: string;
  } | null>(null);
  const [result, setResult] = useState<LeadSubmissionResult | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/services")
      .then((res) => res.json())
      .then((json) => {
        if (!active) return;
        if (json.success && Array.isArray(json.data)) {
          setServices(json.data);
          if (json.data.length > 0) {
            setServiceId(json.data[0].id);
          }
        }
      })
      .catch(() => {
        // Handled cleanly
      })
      .finally(() => {
        if (active) setLoadingServices(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const validateClient = () => {
    const errors: Record<string, string> = {};
    if (customerName.trim().length < 2) {
      errors.customerName = "Customer name must be at least 2 characters";
    }
    const digits = mobileNumber.replace(/\D/g, "");
    const normalizedLen =
      digits.length === 12 && digits.startsWith("91")
        ? 10
        : digits.length === 11 && digits.startsWith("0")
          ? 10
          : digits.length;
    if (normalizedLen !== 10) {
      errors.mobileNumber = "Enter a valid 10-digit Indian mobile number";
    }
    if (city.trim().length < 2) {
      errors.city = "City must be at least 2 characters";
    }
    if (description.trim().length < 5) {
      errors.description = "Description must be at least 5 characters";
    }
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setApiError(null);
    setResult(null);

    if (!validateClient()) return;

    setSubmitting(true);
    try {
      const res = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerName: customerName.trim(),
          mobileNumber: mobileNumber.trim(),
          city: city.trim(),
          serviceId,
          description: description.trim(),
        }),
      });

      const json = await res.json();

      if (!res.ok || !json.success) {
        setApiError({
          code: json.code,
          message: json.message || "Failed to submit enquiry",
        });
        addToast({
          type: "error",
          title:
            json.code === "DUPLICATE_LEAD"
              ? "Duplicate Enquiry"
              : "Submission Failed",
          description: json.message,
        });
        return;
      }

      setResult(json.data);
      addToast({
        type: "success",
        title:
          json.data.allocationStatus === "ALLOCATED"
            ? "Lead Allocated"
            : "Lead Saved as Pending",
        description: json.message,
      });
    } catch {
      setApiError({ message: "Network error while submitting enquiry" });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-950">
          Customer Enquiry
        </h1>
        <p className="mt-1 text-sm text-zinc-500">
          Submit a service request. Prowider automatically distributes eligible
          enquiries to three distinct providers using fair round-robin rules.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        noValidate
        className="space-y-5 rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="customerName"
              className="block text-xs font-medium text-zinc-700"
            >
              Customer Name
            </label>
            <input
              id="customerName"
              type="text"
              value={customerName}
              onChange={(e) => {
                setCustomerName(e.target.value);
                if (fieldErrors.customerName) {
                  setFieldErrors((p) => ({ ...p, customerName: "" }));
                }
              }}
              placeholder="Asha Rao"
              className="mt-1.5 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-950 transition-all outline-none focus:border-zinc-950 focus:ring-2 focus:ring-zinc-950/10"
            />
            <AnimatePresence>
              {fieldErrors.customerName && (
                <motion.p
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  className="mt-1 text-xs text-red-600"
                >
                  {fieldErrors.customerName}
                </motion.p>
              )}
            </AnimatePresence>
          </div>

          <div>
            <label
              htmlFor="mobileNumber"
              className="block text-xs font-medium text-zinc-700"
            >
              Mobile Number
            </label>
            <input
              id="mobileNumber"
              type="tel"
              value={mobileNumber}
              onChange={(e) => {
                setMobileNumber(e.target.value);
                if (fieldErrors.mobileNumber) {
                  setFieldErrors((p) => ({ ...p, mobileNumber: "" }));
                }
              }}
              placeholder="9876543210 or +91 98765 43210"
              className="mt-1.5 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-sm text-zinc-950 transition-all outline-none focus:border-zinc-950 focus:ring-2 focus:ring-zinc-950/10"
            />
            <AnimatePresence>
              {fieldErrors.mobileNumber && (
                <motion.p
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  className="mt-1 text-xs text-red-600"
                >
                  {fieldErrors.mobileNumber}
                </motion.p>
              )}
            </AnimatePresence>
          </div>
        </div>

        <div>
          <label
            htmlFor="city"
            className="block text-xs font-medium text-zinc-700"
          >
            City
          </label>
          <input
            id="city"
            type="text"
            value={city}
            onChange={(e) => {
              setCity(e.target.value);
              if (fieldErrors.city) {
                setFieldErrors((p) => ({ ...p, city: "" }));
              }
            }}
            placeholder="Mangalore"
            className="mt-1.5 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-950 transition-all outline-none focus:border-zinc-950 focus:ring-2 focus:ring-zinc-950/10"
          />
          <AnimatePresence>
            {fieldErrors.city && (
              <motion.p
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                className="mt-1 text-xs text-red-600"
              >
                {fieldErrors.city}
              </motion.p>
            )}
          </AnimatePresence>
        </div>

        {/* Animated Service Selection */}
        <div>
          <span className="block text-xs font-medium text-zinc-700">
            Select Service
          </span>
          {loadingServices ? (
            <div className="mt-2 grid gap-2.5 sm:grid-cols-3">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-16 animate-pulse rounded-xl border border-zinc-200 bg-zinc-50"
                />
              ))}
            </div>
          ) : (
            <div className="mt-2 grid gap-2.5 sm:grid-cols-3">
              {services.map((svc) => {
                const selected = svc.id === serviceId;
                return (
                  <motion.button
                    key={svc.id}
                    type="button"
                    whileTap={{ scale: 0.98 }}
                    onClick={() => setServiceId(svc.id)}
                    className={`relative rounded-xl border p-3 text-left transition-colors ${
                      selected
                        ? "border-zinc-950 bg-zinc-950 text-white"
                        : "border-zinc-200 bg-white text-zinc-900 hover:border-zinc-400"
                    }`}
                  >
                    <p className="text-sm font-medium">{svc.name}</p>
                    <p
                      className={`mt-0.5 line-clamp-1 text-xs ${
                        selected ? "text-zinc-300" : "text-zinc-500"
                      }`}
                    >
                      {svc.description ?? `Service #${svc.id}`}
                    </p>
                  </motion.button>
                );
              })}
            </div>
          )}
        </div>

        <div>
          <label
            htmlFor="description"
            className="block text-xs font-medium text-zinc-700"
          >
            Requirement Description
          </label>
          <textarea
            id="description"
            rows={3}
            value={description}
            onChange={(e) => {
              setDescription(e.target.value);
              if (fieldErrors.description) {
                setFieldErrors((p) => ({ ...p, description: "" }));
              }
            }}
            placeholder="Describe the service you need..."
            className="mt-1.5 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-950 transition-all outline-none focus:border-zinc-950 focus:ring-2 focus:ring-zinc-950/10"
          />
          <AnimatePresence>
            {fieldErrors.description && (
              <motion.p
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                className="mt-1 text-xs text-red-600"
              >
                {fieldErrors.description}
              </motion.p>
            )}
          </AnimatePresence>
        </div>

        <div className="flex items-center justify-end">
          <motion.button
            whileHover={{ y: -1 }}
            whileTap={{ scale: 0.98 }}
            type="submit"
            disabled={submitting || loadingServices}
            className="inline-flex items-center gap-2 rounded-lg bg-zinc-950 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-zinc-800 disabled:opacity-60"
          >
            {submitting ? (
              <>
                <ButtonSpinner className="h-4 w-4" />
                Submitting Enquiry...
              </>
            ) : (
              <>
                <Send className="h-4 w-4" />
                Submit Enquiry
              </>
            )}
          </motion.button>
        </div>
      </form>

      {/* Error Feedback */}
      <AnimatePresence>
        {apiError && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 4 }}
            transition={{ duration: 0.2 }}
            className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50/70 p-4 text-red-900"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            <div>
              <p className="text-sm font-medium">
                {apiError.code === "DUPLICATE_LEAD"
                  ? "Duplicate Enquiry Rejected (HTTP 409)"
                  : "Enquiry Rejected"}
              </p>
              <p className="mt-0.5 text-xs text-red-700">{apiError.message}</p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Confirmed Submission Result */}
      <AnimatePresence>
        {result && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 4 }}
            transition={{ duration: 0.22 }}
            className="rounded-2xl border border-zinc-200 bg-zinc-50/70 p-5"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                {result.allocationStatus === "ALLOCATED" ? (
                  <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                ) : (
                  <Clock className="h-5 w-5 text-amber-600" />
                )}
                <h2 className="text-sm font-semibold text-zinc-950">
                  Lead #{result.lead.id} — {result.allocationStatus}
                </h2>
              </div>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                  result.allocationStatus === "ALLOCATED"
                    ? "bg-emerald-50 text-emerald-700"
                    : "bg-amber-50 text-amber-700"
                }`}
              >
                {result.allocationStatus}
              </span>
            </div>

            {result.pendingReason && (
              <p className="mt-2 text-xs text-amber-700">
                Pending reason: {result.pendingReason}
              </p>
            )}

            {result.assignedProviders.length > 0 && (
              <div className="mt-4">
                <p className="flex items-center gap-1.5 text-xs font-medium text-zinc-600">
                  <Sparkles className="h-3.5 w-3.5" />
                  Assigned Providers (3)
                </p>
                <div className="mt-2 grid gap-2 sm:grid-cols-3">
                  {result.assignedProviders.map((p) => (
                    <div
                      key={p.providerId}
                      className="rounded-lg border border-zinc-200 bg-white p-2.5"
                    >
                      <p className="text-xs font-semibold text-zinc-900">
                        {p.name}
                      </p>
                      <p className="mt-0.5 text-[11px] text-zinc-500">
                        {p.isMandatory ? "Mandatory" : "Round-Robin"}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
