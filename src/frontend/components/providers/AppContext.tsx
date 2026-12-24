"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from "react";
import { ToastContainer, ToastItem } from "@/frontend/components/ui/Toast";

export interface ProviderSession {
  token: string;
  providerId: number;
  name: string;
  email: string;
}

interface AppContextValue {
  adminToken: string;
  setAdminToken: (token: string) => void;
  providerSession: ProviderSession | null;
  setProviderSession: (session: ProviderSession | null) => void;
  addToast: (toast: Omit<ToastItem, "id">) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

const ADMIN_STORAGE_KEY = "prowider_admin_token";
const PROVIDER_STORAGE_KEY = "prowider_provider_session";

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [adminToken, setAdminTokenState] = useState("");
  const [providerSession, setProviderSessionState] =
    useState<ProviderSession | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  useEffect(() => {
    try {
      const savedAdmin = sessionStorage.getItem(ADMIN_STORAGE_KEY);
      if (savedAdmin) setAdminTokenState(savedAdmin);
      const savedProvider = sessionStorage.getItem(PROVIDER_STORAGE_KEY);
      if (savedProvider) {
        setProviderSessionState(JSON.parse(savedProvider) as ProviderSession);
      }
    } catch {
      // Ignore storage access errors
    }
  }, []);

  const setAdminToken = useCallback((token: string) => {
    const trimmed = token.trim();
    setAdminTokenState(trimmed);
    try {
      if (trimmed) {
        sessionStorage.setItem(ADMIN_STORAGE_KEY, trimmed);
      } else {
        sessionStorage.removeItem(ADMIN_STORAGE_KEY);
      }
    } catch {
      // Ignore storage access errors
    }
  }, []);

  const setProviderSession = useCallback((session: ProviderSession | null) => {
    setProviderSessionState(session);
    try {
      if (session) {
        sessionStorage.setItem(PROVIDER_STORAGE_KEY, JSON.stringify(session));
      } else {
        sessionStorage.removeItem(PROVIDER_STORAGE_KEY);
      }
    } catch {
      // Ignore storage access errors
    }
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addToast = useCallback(
    (toast: Omit<ToastItem, "id">) => {
      const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev, { ...toast, id }]);
      setTimeout(() => {
        dismissToast(id);
      }, 4500);
    },
    [dismissToast]
  );

  return (
    <AppContext.Provider
      value={{
        adminToken,
        setAdminToken,
        providerSession,
        setProviderSession,
        addToast,
      }}
    >
      {children}
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error("useApp must be used within AppProvider");
  }
  return ctx;
}
