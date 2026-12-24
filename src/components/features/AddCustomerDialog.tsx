"use client";

import * as React from "react";
import { useActionState } from "react";
import { UserPlus } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";

import { useLocale } from "@/components/providers/LocaleProvider";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { Field, FormError } from "@/components/ui/field";
import { addKhatabookCustomer, type CustomerState } from "@/lib/actions/khatabook";

export function AddCustomerDialog() {
  const router = useRouter();
  const { t } = useLocale();
  // Other screens open this with /ledger?addCustomer=1.
  const asked = useSearchParams().get("addCustomer") === "1";
  const [opened, setOpened] = React.useState(false);

  function close() {
    setOpened(false);
    if (asked) router.replace("/ledger");
  }

  return (
    <Dialog open={opened || asked} onOpenChange={(next) => (next ? setOpened(true) : close())}>
      <DialogTrigger asChild>
        <button type="button" className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-primary px-3 text-sm font-medium text-primary-foreground">
          <UserPlus className="h-4 w-4" aria-hidden="true" />
          {t("customer.addTitle")}
        </button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("customer.addTitle")}</DialogTitle>
          <DialogDescription>{t("customer.addHint")}</DialogDescription>
        </DialogHeader>
        <AddCustomerForm onSaved={close} />
      </DialogContent>
    </Dialog>
  );
}

function AddCustomerForm({ onSaved }: { onSaved: () => void }) {
  const { t } = useLocale();
  const [state, formAction, pending] = useActionState(async (previous: CustomerState, form: FormData) => {
    const result = await addKhatabookCustomer(previous, form);
    if (result.ok) onSaved();
    return result;
  }, { ok: false });

  return (
    <form noValidate onReset={(event) => event.preventDefault()} action={formAction} className="grid gap-3">
      <Field id="name" name="name" label={t("customer.name")} autoComplete="off" />
      <div className="grid grid-cols-2 gap-3">
        <Field id="phone" name="phone" type="tel" inputMode="tel" label={t("customer.phone")} autoComplete="off" />
        <Field id="initial_debt" name="initial_debt" type="number" inputMode="decimal" step="0.01" min="0" label={t("customer.initialDebt")} defaultValue="0" />
      </div>
      <FormError>{!pending && state.error ? t(`error.${state.error}`) : null}</FormError>
      <DialogFooter>
        <button type="submit" disabled={pending} className="inline-flex h-11 items-center justify-center rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-60">
          {pending ? t("common.saving") : t("customer.save")}
        </button>
      </DialogFooter>
    </form>
  );
}
