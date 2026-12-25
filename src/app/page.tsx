import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { BarChart3, BookOpenText, Camera, MessageCircle, Mic, Receipt, ScanBarcode } from "lucide-react";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getTranslate } from "@/lib/i18n/server";
import { DemoButton } from "@/components/features/DemoButton";
import { LanguageToggle } from "@/components/shell/LanguageToggle";

const features = [
  { icon: Receipt, title: "landing.pos", description: "landing.posText" },
  { icon: Camera, title: "landing.scan", description: "landing.scanText" },
  { icon: BookOpenText, title: "landing.udhaar", description: "landing.udhaarText" },
  { icon: ScanBarcode, title: "landing.barcode", description: "landing.barcodeText" },
  { icon: BarChart3, title: "landing.insights", description: "landing.insightsText" },
  { icon: Mic, title: "landing.voice", description: "landing.voiceText" },
  { icon: MessageCircle, title: "landing.ask", description: "landing.askText" },
] as const;

export default async function Home() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user) {
    redirect("/dashboard");
  }

  const t = await getTranslate();

  return (
    <div className="min-h-dvh bg-background">
      <header className="border-b border-border">
        {/* On phones the two buttons move to a second row. In one row they were wider than the screen. */}
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2 px-4 py-3 sm:h-16 sm:flex-nowrap sm:py-0">
          <Image src="/logo.png" alt="KiranaGPT" width={150} height={40} priority className="h-8 w-auto" />
          <div className="contents items-center gap-2 sm:flex">
            <LanguageToggle />
            <Link
              href="/sign-in"
              className="inline-flex h-9 items-center justify-center whitespace-nowrap rounded-xl border border-border bg-card px-4 text-sm font-medium text-foreground max-sm:grow max-sm:basis-[45%]"
            >
              {t("landing.signIn")}
            </Link>
            <Link
              href="/sign-up"
              className="inline-flex h-9 items-center justify-center whitespace-nowrap rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground max-sm:grow max-sm:basis-[45%]"
            >
              {t("landing.createAccount")}
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-16">
        <div className="max-w-2xl">
          <h1 className="text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
            {t("landing.heroTitle")}
          </h1>
          <p className="mt-4 text-lg text-muted-foreground">{t("landing.heroSubtitle")}</p>
          <p className="mt-2 text-sm text-muted-foreground">{t("landing.heroNote")}</p>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Link
              href="/sign-up"
              className="inline-flex h-11 items-center justify-center rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground"
            >
              {t("landing.getStarted")}
            </Link>
            <Link
              href="/sign-in"
              className="inline-flex h-11 items-center justify-center rounded-xl border border-border bg-card px-5 text-sm font-semibold text-foreground"
            >
              {t("landing.haveAccount")}
            </Link>
            <DemoButton className="inline-flex h-11 items-center justify-center rounded-xl border border-border bg-card px-5 text-sm font-semibold text-foreground disabled:opacity-60" />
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
                <div className="mt-3 text-sm font-semibold tracking-tight text-foreground">{t(f.title)}</div>
                <div className="mt-1 text-sm text-muted-foreground">{t(f.description)}</div>
              </div>
            );
          })}
        </div>
      </main>

      <footer className="border-t border-border px-4 py-8 text-center text-xs text-muted-foreground">
        {t("landing.builtFor")}
      </footer>
    </div>
  );
}
