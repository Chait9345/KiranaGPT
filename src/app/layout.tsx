import type { Metadata, Viewport } from "next";
import { SerwistProvider } from "@serwist/turbopack/react";
import "./fonts.css";
import "./globals.css";

import { LocaleProvider } from "@/components/providers/LocaleProvider";
import { MotionProvider } from "@/components/providers/MotionProvider";
import { WelcomeOverlay } from "@/components/shell/WelcomeOverlay";
import { getLocale } from "@/lib/i18n/server";

export const metadata: Metadata = {
  title: { default: "KiranaGPT", template: "%s · KiranaGPT" },
  description: "AI-powered OS for Indian small retailers",
  manifest: "/manifest.json",
  icons: {
    icon: "/icons/icon-192x192.png",
    apple: "/icons/icon-192x192.png",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "KiranaGPT",
  },
};

export const viewport: Viewport = {
  // People may zoom in: small print on a phone is hard to read for many.
  width: "device-width",
  initialScale: 1,
  themeColor: "#103d46",
  viewportFit: "cover",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const locale = await getLocale();

  return (
    <html lang={locale} suppressHydrationWarning>
      <body className="min-h-dvh bg-background text-foreground antialiased">
        {/* Its defaults reload the page when the internet returns, which would empty a
            half-filled cart, and store visited pages on a phone that may be shared.
            Off in development: it would keep serving old code from files that keep their name. */}
        <SerwistProvider swUrl="/serwist/sw.js" disable={process.env.NODE_ENV === "development"} reloadOnOnline={false} cacheOnNavigation={false}>
          <LocaleProvider initialLocale={locale}>
            <WelcomeOverlay />
            <MotionProvider>{children}</MotionProvider>
          </LocaleProvider>
        </SerwistProvider>
      </body>
    </html>
  );
}
