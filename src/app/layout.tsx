import type { Metadata, Viewport } from "next";
import { GeistMono } from "geist/font/mono";
import { GeistSans } from "geist/font/sans";
import { SerwistProvider } from "@serwist/turbopack/react";
import "./globals.css";

import { EliteWelcomeOverlay } from "@/components/shell/EliteWelcomeOverlay";
import { LocaleProvider } from "@/components/providers/LocaleProvider";
import { getLocale } from "@/lib/i18n/server";

export const metadata: Metadata = {
  title: "KiranaGPT",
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
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: "#f5f7f8",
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
    <head>
      <meta
        name="viewport"
        content="width=device-width, initial-scale=1, viewport-fit=cover"
        />
        </head>
      <body className={`${GeistSans.variable} ${GeistMono.variable} min-h-dvh bg-background text-foreground antialiased`}
      >
        {/* Its defaults reload the page when the internet returns, which would empty a
            half-filled cart, and store visited pages on a phone that may be shared. */}
        <SerwistProvider swUrl="/serwist/sw.js" reloadOnOnline={false} cacheOnNavigation={false}>
          <LocaleProvider initialLocale={locale}>
            <EliteWelcomeOverlay />
            {children}
          </LocaleProvider>
        </SerwistProvider>
      </body>
    </html>
  );
}
