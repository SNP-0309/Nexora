"use client";

import { Loader2 } from "lucide-react";

export function ButtonSpinner({ className = "h-4 w-4" }: { className?: string }) {
  return <Loader2 className={`animate-spin ${className}`} aria-hidden="true" />;
}

export function DashboardCardSkeleton() {
  return (
    <div className="animate-pulse rounded-xl border border-zinc-200 bg-white p-5">
      <div className="h-3 w-24 rounded bg-zinc-200" />
      <div className="mt-3 h-7 w-16 rounded bg-zinc-200" />
      <div className="mt-2 h-2.5 w-32 rounded bg-zinc-100" />
    </div>
  );
}

export function ProviderCardSkeleton() {
  return (
    <div className="animate-pulse rounded-xl border border-zinc-200 bg-white p-5">
      <div className="flex items-center justify-between">
        <div className="space-y-2">
          <div className="h-4 w-28 rounded bg-zinc-200" />
          <div className="h-3 w-40 rounded bg-zinc-100" />
        </div>
        <div className="h-6 w-16 rounded-full bg-zinc-100" />
      </div>
      <div className="mt-4 h-2 w-full rounded-full bg-zinc-100" />
      <div className="mt-3 flex justify-between">
        <div className="h-3 w-20 rounded bg-zinc-100" />
        <div className="h-3 w-16 rounded bg-zinc-100" />
      </div>
    </div>
  );
}

export function LeadTableSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white">
      <div className="border-b border-zinc-200 bg-zinc-50 px-4 py-3">
        <div className="h-3.5 w-40 animate-pulse rounded bg-zinc-200" />
      </div>
      <div className="divide-y divide-zinc-100">
        {Array.from({ length: rows }).map((_, i) => (
          <div
            key={i}
            className="flex animate-pulse items-center justify-between gap-4 px-4 py-3.5"
          >
            <div className="flex items-center gap-3">
              <div className="h-4 w-32 rounded bg-zinc-200" />
              <div className="h-3.5 w-24 rounded bg-zinc-100" />
            </div>
            <div className="flex items-center gap-3">
              <div className="h-5 w-20 rounded-full bg-zinc-100" />
              <div className="h-3.5 w-28 rounded bg-zinc-100" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
