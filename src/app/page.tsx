import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { BarChart3, BookOpenText, Camera, MessageCircle, Mic, Receipt, ScanBarcode } from "lucide-react";

import { createSupabaseServerClient } from "@/lib/supabase/server";

const features = [
  {
    icon: Receipt,
    title: "Point of Sale",
    description: "Ring up sales in a tap, take cash or udhaar (credit), and share a PDF receipt over WhatsApp.",
  },
  {
    icon: Camera,
    title: "Smart Scan",
    description: "Photograph a handwritten supplier note - Gemini reads item names, quantities, and prices for you.",
  },
  {
    icon: BookOpenText,
    title: "Udhaar Book",
    description: "Track every customer's running credit balance, set limits, and send WhatsApp payment reminders.",
  },
  {
    icon: ScanBarcode,
    title: "Barcode Scanning",
    description: "Scan packaged goods at checkout or while restocking instead of typing everything by hand.",
  },
  {
    icon: BarChart3,
    title: "AI Insights",
    description: "A daily digest of revenue trends, low/dead stock, and at-risk customers, generated from your own data.",
  },
  {
    icon: Mic,
    title: "Voice Commands",
    description: "\"Add 5kg sugar\" or \"sell rice\" - hold the mic button and speak instead of tapping through menus.",
  },
  {
    icon: MessageCircle,
    title: "Ask KiranaGPT",
    description: "A chat assistant that actually answers from your own data - \"who owes me the most?\", \"what's low in stock?\"",
  },
];

export default async function Home() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user) {
    redirect("/dashboard");
  }

  return (
    <div className="min-h-dvh bg-background">
      <header className="border-b border-border">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4">
          <Image src="/logo.png" alt="KiranaGPT" width={150} height={40} priority className="h-8 w-auto" />
          <div className="flex items-center gap-2">
            <Link
              href="/sign-in"
              className="inline-flex h-9 items-center justify-center rounded-xl border border-border bg-card px-4 text-sm font-medium text-foreground"
            >
              Sign in
            </Link>
            <Link
              href="/sign-up"
              className="inline-flex h-9 items-center justify-center rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground"
            >
              Create account
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-16">
        <div className="max-w-2xl">
          <h1 className="text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
            The operations app for your kirana store
          </h1>
          <p className="mt-4 text-lg text-muted-foreground">
            Inventory, point of sale, and customer credit (udhaar) tracking, in one place - with a few AI shortcuts
            for the parts that usually mean typing things twice.
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            It&apos;s not just a chatbot - it&apos;s a full shop management app, and the &quot;GPT&quot; part is one
            feature among several: a chat assistant you can ask about your own stock and customers.
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Link
              href="/sign-up"
              className="inline-flex h-11 items-center justify-center rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground"
            >
              Get started free
            </Link>
            <Link
              href="/sign-in"
              className="inline-flex h-11 items-center justify-center rounded-xl border border-border bg-card px-5 text-sm font-semibold text-foreground"
            >
              I already have an account
            </Link>
          </div>
        </div>

        <div className="mt-16 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((f) => {
            const Icon = f.icon;
            return (
              <div key={f.title} className="rounded-2xl border border-border bg-card p-5 shadow-sm">
                <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <Icon className="h-5 w-5" />
                </div>
                <div className="mt-3 text-sm font-semibold tracking-tight text-foreground">{f.title}</div>
                <div className="mt-1 text-sm text-muted-foreground">{f.description}</div>
              </div>
            );
          })}
        </div>
      </main>

      <footer className="border-t border-border px-4 py-8 text-center text-xs text-muted-foreground">
        Built for Indian kirana stores.
      </footer>
    </div>
  );
}
