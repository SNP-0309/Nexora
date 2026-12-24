"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  FileText,
  LayoutDashboard,
  FlaskConical,
  UserCheck,
  Menu,
  X,
  KeyRound,
  Check,
} from "lucide-react";
import { useApp } from "@/frontend/components/providers/AppContext";
import { Tooltip } from "@/frontend/components/ui/Tooltip";

const NAV_ITEMS = [
  { href: "/", label: "Customer Enquiry", icon: FileText },
  { href: "/provider", label: "Provider Portal", icon: UserCheck },
  { href: "/dashboard", label: "Admin Dashboard", icon: LayoutDashboard },
  { href: "/testing", label: "Testing Panel", icon: FlaskConical },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { adminToken, setAdminToken, addToast } = useApp();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [tokenInput, setTokenInput] = useState("");
  const [editingToken, setEditingToken] = useState(false);

  const handleSaveToken = (e: React.FormEvent) => {
    e.preventDefault();
    setAdminToken(tokenInput);
    setEditingToken(false);
    addToast({
      type: "success",
      title: tokenInput.trim() ? "Admin token saved" : "Admin token cleared",
      description: "Stored in browser sessionStorage for protected APIs.",
    });
  };

  const renderNavLinks = (onNavigate?: () => void) => (
    <nav className="space-y-1" aria-label="Primary navigation">
      {NAV_ITEMS.map((item) => {
        const isActive = pathname === item.href;
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            className={`relative flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
              isActive
                ? "text-zinc-950"
                : "text-zinc-500 hover:bg-zinc-100/70 hover:text-zinc-900"
            }`}
          >
            {isActive && (
              <motion.span
                layoutId="sidebar-active"
                transition={{ type: "spring", stiffness: 420, damping: 34 }}
                className="absolute inset-0 rounded-lg border border-zinc-200 bg-white shadow-xs"
              />
            )}
            <Icon className="relative z-10 h-4 w-4 shrink-0" />
            <span className="relative z-10">{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );

  const renderTokenBox = () => (
    <div className="rounded-xl border border-zinc-200 bg-white p-3">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-1.5 text-xs font-medium text-zinc-700">
          <KeyRound className="h-3.5 w-3.5 text-zinc-500" />
          Admin Auth
        </span>
        <Tooltip
          content={
            adminToken
              ? "Bearer token active in session"
              : "Required for Dashboard & Testing APIs"
          }
        >
          <span
            className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${
              adminToken
                ? "bg-emerald-50 text-emerald-700"
                : "bg-zinc-100 text-zinc-600"
            }`}
          >
            {adminToken ? "Active" : "Not set"}
          </span>
        </Tooltip>
      </div>

      {editingToken ? (
        <form onSubmit={handleSaveToken} className="mt-2.5 space-y-2">
          <input
            type="password"
            value={tokenInput}
            onChange={(e) => setTokenInput(e.target.value)}
            placeholder="Paste ADMIN_API_TOKEN"
            aria-label="Admin API token"
            className="w-full rounded-md border border-zinc-200 px-2.5 py-1.5 text-xs text-zinc-900 outline-none transition-colors focus:border-zinc-900"
          />
          <div className="flex gap-1.5">
            <button
              type="submit"
              className="inline-flex flex-1 items-center justify-center gap-1 rounded-md bg-zinc-950 px-2 py-1 text-xs font-medium text-white hover:bg-zinc-800"
            >
              <Check className="h-3 w-3" /> Save
            </button>
            <button
              type="button"
              onClick={() => setEditingToken(false)}
              className="rounded-md border border-zinc-200 px-2 py-1 text-xs font-medium text-zinc-600 hover:bg-zinc-50"
            >
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <button
          type="button"
          onClick={() => {
            setTokenInput(adminToken);
            setEditingToken(true);
          }}
          className="mt-2.5 w-full rounded-md border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100"
        >
          {adminToken ? "Update Token" : "Configure Token"}
        </button>
      )}
    </div>
  );

  return (
    <div className="min-h-screen bg-white text-zinc-950">
      {/* Mobile Header */}
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-zinc-200 bg-white/95 px-4 py-3 backdrop-blur-sm lg:hidden">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-md bg-zinc-950 text-xs font-bold text-white">
            P
          </div>
          <span className="text-sm font-semibold tracking-tight">Prowider</span>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          aria-label="Open navigation menu"
          className="rounded-lg border border-zinc-200 p-1.5 text-zinc-700 hover:bg-zinc-50"
        >
          <Menu className="h-4 w-4" />
        </button>
      </header>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed inset-0 z-50 lg:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              onClick={() => setMobileOpen(false)}
              className="fixed inset-0 bg-zinc-950/30"
            />
            <motion.aside
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              className="fixed inset-y-0 left-0 flex w-72 flex-col justify-between border-r border-zinc-200 bg-zinc-50 p-4"
            >
              <div>
                <div className="mb-6 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="flex h-7 w-7 items-center justify-center rounded-md bg-zinc-950 text-xs font-bold text-white">
                      P
                    </div>
                    <span className="text-sm font-semibold">Prowider</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMobileOpen(false)}
                    aria-label="Close navigation menu"
                    className="rounded-md p-1 text-zinc-500 hover:bg-zinc-200/60"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                {renderNavLinks(() => setMobileOpen(false))}
              </div>
              {renderTokenBox()}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Desktop Layout */}
      <div className="mx-auto flex max-w-7xl">
        <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col justify-between border-r border-zinc-200 bg-zinc-50/70 p-5 lg:flex">
          <div>
            <div className="mb-8 flex items-center gap-2.5 px-1">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-950 text-sm font-bold text-white">
                P
              </div>
              <div>
                <p className="text-sm font-semibold tracking-tight text-zinc-950">
                  Prowider
                </p>
                <p className="text-[11px] text-zinc-500">
                  Lead Distribution Engine
                </p>
              </div>
            </div>
            {renderNavLinks()}
          </div>
          {renderTokenBox()}
        </aside>

        <main className="min-w-0 flex-1 px-4 py-6 sm:px-8 lg:py-8">
          <motion.div
            key={pathname}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
          >
            {children}
          </motion.div>
        </main>
      </div>
    </div>
  );
}
