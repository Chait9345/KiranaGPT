import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { SerwistProvider } from "@serwist/turbopack/react";
import "./globals.css";

import { EliteWelcomeOverlay } from "@/components/shell/EliteWelcomeOverlay";
import { LocaleProvider } from "@/components/providers/LocaleProvider";
import { getLocale } from "@/lib/i18n/server";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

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
      <body className={`${geistSans.variable} ${geistMono.variable} min-h-dvh bg-background text-foreground antialiased`}
      >
        <SerwistProvider swUrl="/serwist/sw.js">
          <LocaleProvider initialLocale={locale}>
            <EliteWelcomeOverlay />
            {children}
          </LocaleProvider>
        </SerwistProvider>
      </body>
    </html>
  );
}
