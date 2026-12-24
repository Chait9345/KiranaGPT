"use client";

import { useActionState } from "react";

import { useLocale } from "@/components/providers/LocaleProvider";
import { Field, FormError } from "@/components/ui/field";
import { saveShop, type ShopState } from "@/lib/actions/shop";
import type { Shop } from "@/lib/shop";

export function ShopForm({ shop }: { shop: Shop | null }) {
  const { t } = useLocale();
  const [state, formAction, pending] = useActionState<ShopState, FormData>(saveShop, { ok: false });
  return (
    <form noValidate onReset={(event) => event.preventDefault()} action={formAction} className="grid gap-4 rounded-2xl border border-border bg-card p-5">
      <Field id="shop_name" name="name" label={t("shop.name")} defaultValue={shop?.name} autoComplete="organization" className="h-12 text-base" />
      <Field id="shop_address" name="address" label={t("shop.address")} defaultValue={shop?.address} className="h-12 text-base" />
      <Field id="shop_phone" name="phone" type="tel" inputMode="tel" label={t("shop.phone")} defaultValue={shop?.phone} className="h-12 text-base" />
      <Field id="shop_upi" name="upi_id" inputMode="email" autoCapitalize="none" autoComplete="off" label={t("shop.upi")} placeholder="name@bank" defaultValue={shop?.upiId} className="h-12 text-base" />
      <FormError>{!pending && state.error ? t(`error.${state.error}`) : null}</FormError>
      <p role="status" className="text-sm font-medium text-emerald-700 empty:hidden">{!pending && state.ok ? t("shop.saved") : null}</p>
      <button type="submit" disabled={pending} className="min-h-12 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-60">{pending ? t("common.saving") : t("common.saveChanges")}</button>
    </form>
  );
}
