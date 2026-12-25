"use client";

import { useActionState } from "react";

import { useLocale } from "@/components/providers/LocaleProvider";
import { saveButton } from "@/components/ui/button-styles";
import { Field, FormError } from "@/components/ui/field";
import { saveShop, type ShopState } from "@/lib/actions/shop";
import type { Shop } from "@/lib/shop";

export function ShopForm({ shop }: { shop: Shop | null }) {
  const { t } = useLocale();
  const [state, formAction, pending] = useActionState<ShopState, FormData>(saveShop, { ok: false });
  return (
    <form noValidate onReset={(event) => event.preventDefault()} action={formAction} className="grid gap-4 rounded-2xl">
      <Field id="shop_name" name="name" label={t("shop.name")} defaultValue={shop?.name} autoComplete="organization" />
      <Field id="shop_address" name="address" label={t("shop.address")} defaultValue={shop?.address} />
      <Field id="shop_phone" name="phone" type="tel" inputMode="tel" label={t("shop.phone")} defaultValue={shop?.phone} />
      <Field id="shop_upi" name="upi_id" inputMode="email" autoCapitalize="none" autoComplete="off" label={t("shop.upi")} placeholder="name@bank" defaultValue={shop?.upiId} />
      <Field id="shop_city" name="city" label={t("shop.city")} autoComplete="address-level2" defaultValue={shop?.city} />
      <FormError>{!pending && state.error ? t(`error.${state.error}`) : null}</FormError>
      <p role="status" className="text-sm font-medium text-save empty:hidden">{!pending && state.ok ? t("shop.saved") : null}</p>
      <button type="submit" disabled={pending} className={saveButton}>{pending ? t("common.saving") : t("common.saveChanges")}</button>
    </form>
  );
}
