import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { BarChart3, BookOpenText, Camera, MessageCircle, Mic, Receipt, ScanBarcode } from "lucide-react";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getTranslate } from "@/lib/i18n/server";
import { DemoButton } from "@/components/features/DemoButton";
import { ShopImage } from "@/components/shop/ShopScene";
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

const button = "inline-flex min-h-12 items-center justify-center rounded-xl px-5 text-sm font-semibold";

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
      <header className="bg-primary">
        {/* On phones the two buttons move to a second row. In one row they were wider than the screen. */}
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-3 sm:h-16 sm:flex-nowrap sm:py-0">
          <Image src="/logo.png" alt="KiranaGPT" width={150} height={40} priority className="-ml-2 h-14 w-auto" />
          <div className="contents items-center gap-2 sm:flex">
            <LanguageToggle />
            <Link
              href="/sign-in"
              className="inline-flex min-h-12 items-center justify-center whitespace-nowrap rounded-xl border border-on-deep px-4 text-sm font-semibold text-white max-sm:grow max-sm:basis-[45%]"
            >
              {t("landing.signIn")}
            </Link>
            <Link
              href="/sign-up"
              className="inline-flex min-h-12 items-center justify-center whitespace-nowrap rounded-xl bg-background px-4 text-sm font-semibold text-primary max-sm:grow max-sm:basis-[45%]"
            >
              {t("landing.createAccount")}
            </Link>
          </div>
        </div>
      </header>

      <main>
        <div className="bg-primary pb-11 text-white">
          <div className="mx-auto grid max-w-6xl items-center gap-6 px-4 pt-2 md:grid-cols-2 md:py-8">
            <ShopImage name="KiranaGPT" sizes="(min-width: 48rem) 50vw, 94vw" className="mx-auto w-full max-w-[620px] md:order-last" />
            <div>
              <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">{t("landing.heroTitle")}</h1>
              <p className="mt-3 text-base text-on-deep md:text-lg">{t("landing.heroSubtitle")}</p>
              <p className="mt-2 text-sm text-on-deep">{t("landing.heroNote")}</p>
              <div className="mt-5 flex flex-wrap items-center gap-3 max-sm:[&>*]:w-full">
                <Link href="/sign-up" className={`${button} min-h-13 bg-background text-base text-primary`}>{t("landing.getStarted")}</Link>
                <Link href="/sign-in" className={`${button} border border-on-deep text-white`}>{t("landing.haveAccount")}</Link>
                <DemoButton className={`${button} border border-on-deep text-white disabled:opacity-60 max-sm:w-full`} />
              </div>
            </div>
          </div>
        </div>

        <div className="relative -mt-7 rounded-t-3xl bg-background px-4 py-10">
        <div className="mx-auto grid max-w-6xl gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((f) => {
            const Icon = f.icon;
            return (
              <div key={f.title} className="flex gap-4">
                <div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-muted text-primary">
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                <div className="text-base font-semibold tracking-tight text-foreground">{t(f.title)}</div>
                <div className="mt-1 text-sm text-muted-foreground">{t(f.description)}</div>
                </div>
              </div>
            );
          })}
        </div>
        </div>
      </main>

      <footer className="border-t border-border px-4 py-8 text-center text-xs text-muted-foreground">
        {t("landing.builtFor")}
      </footer>
    </div>
  );
}
