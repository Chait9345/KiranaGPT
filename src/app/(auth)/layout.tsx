import type { ReactNode } from "react";

import { DoorPage } from "@/components/shop/DoorPage";
import { getTranslate } from "@/lib/i18n/server";

export default async function AuthLayout({ children }: { children: ReactNode }) {
  const t = await getTranslate();
  return <DoorPage tagline={t("auth.tagline")}>{children}</DoorPage>;
}
