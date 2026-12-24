import type { Metadata } from "next";
import { MotionConfig } from "framer-motion";
import { AppProvider } from "@/frontend/components/providers/AppContext";
import { AppShell } from "@/frontend/components/layout/AppShell";
import "./globals.css";

export const metadata: Metadata = {
  title: "Prowider — Lead Generation & Automatic Distribution",
  description:
    "Minimalist lead generation, fair round-robin provider allocation, and subscription management console.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>
        <MotionConfig reducedMotion="user">
          <AppProvider>
            <AppShell>{children}</AppShell>
          </AppProvider>
        </MotionConfig>
      </body>
    </html>
  );
}
