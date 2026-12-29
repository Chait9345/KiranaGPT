import Link from "next/link";

import { ShopPicture } from "@/components/shop/ShopPicture";
import { getTranslate, pageTitle } from "@/lib/i18n/server";

export const generateMetadata = pageTitle("missing.title");

export default async function NotFound() {
  const t = await getTranslate();
  return (
    <main className="grid min-h-dvh place-items-center bg-background px-4 py-10">
      <div className="w-full max-w-md text-center">
        <ShopPicture of="cartons" className="mx-auto h-28 w-36" />
        <h1 className="mt-4 text-xl font-semibold tracking-tight">{t("missing.title")}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{t("missing.text")}</p>
        <Link href="/dashboard" className="mt-5 inline-flex min-h-13 items-center justify-center rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground">
          {t("crash.home")}
        </Link>
      </div>
    </main>
  );
}
