"use client";

import { motion } from "framer-motion";

interface ProwiderLoaderProps {
  statusText?: string;
  fullScreen?: boolean;
}

export function ProwiderLoader({
  statusText = "Loading workspace...",
  fullScreen = true,
}: ProwiderLoaderProps) {
  const bars = [0, 1, 2, 3, 4];

  return (
    <div
      role="status"
      aria-live="polite"
      className={
        fullScreen
          ? "fixed inset-0 z-50 flex flex-col items-center justify-center bg-white"
          : "flex min-h-[260px] w-full flex-col items-center justify-center bg-white py-12"
      }
    >
      <motion.div
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        className="flex flex-col items-center gap-5"
      >
        {/* Minimal Geometric Prowider Mark + Wordmark */}
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-900 bg-zinc-950 text-white">
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
            >
              <rect x="3" y="4" width="6" height="16" rx="1.5" fill="currentColor" />
              <rect
                x="11"
                y="4"
                width="10"
                height="7"
                rx="1.5"
                fill="currentColor"
                opacity="0.85"
              />
              <rect
                x="11"
                y="13"
                width="6"
                height="7"
                rx="1.5"
                fill="currentColor"
                opacity="0.45"
              />
            </svg>
          </div>
          <span className="text-lg font-semibold tracking-tight text-zinc-950">
            Prowider
          </span>
        </div>

        {/* Animated Monochrome Bars */}
        <div className="flex h-6 items-end gap-1.5" aria-hidden="true">
          {bars.map((bar) => (
            <motion.span
              key={bar}
              className="w-1.5 rounded-full bg-zinc-900"
              animate={{
                height: ["8px", "22px", "8px"],
                opacity: [0.25, 1, 0.25],
              }}
              transition={{
                duration: 0.9,
                repeat: Infinity,
                ease: "easeInOut",
                delay: bar * 0.1,
              }}
            />
          ))}
        </div>

        {/* Small Loading Status Text */}
        <p className="text-xs font-medium tracking-wide text-zinc-500">
          {statusText}
        </p>
      </motion.div>
    </div>
  );
}
