"use client";

import * as React from "react";
import { motion } from "framer-motion";
import { useRouter, useSearchParams } from "next/navigation";
import { UserPlus } from "lucide-react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { addKhatabookCustomer } from "@/lib/actions/khatabook";

export function AddCustomerDialog() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [open, setOpen] = React.useState(false);
  const formRef = React.useRef<HTMLFormElement>(null);

  // Opened via the dashboard's "+" button ("Add Customer" -> /ledger?addCustomer=1)
  const shouldAutoOpen = searchParams.get("addCustomer") === "1";

  React.useEffect(() => {
    if (shouldAutoOpen) setOpen(true);
  }, [shouldAutoOpen]);

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (!next && shouldAutoOpen) {
      const params = new URLSearchParams(searchParams.toString());
      params.delete("addCustomer");
      router.replace(params.toString() ? `/ledger?${params.toString()}` : "/ledger");
    }
  }

  async function handleSubmit(formData: FormData) {
    await addKhatabookCustomer(formData);
    handleOpenChange(false);
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <motion.button
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.98 }}
          type="button"
          className="inline-flex h-9 items-center justify-center gap-2 rounded-xl bg-primary px-3 text-sm font-medium text-primary-foreground shadow-sm"
        >
          <UserPlus className="h-4 w-4" />
          Add Customer
        </motion.button>
      </DialogTrigger>

      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add Customer</DialogTitle>
          <DialogDescription>Add a new udhaar (credit) customer.</DialogDescription>
        </DialogHeader>

        <form ref={formRef} action={handleSubmit} className="grid gap-3">
          <div className="grid gap-2">
            <label htmlFor="name" className="text-sm font-medium">
              Name
            </label>
            <input
              id="name"
              name="name"
              required
              className="h-10 rounded-xl border border-border bg-background/40 px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-2">
              <label htmlFor="phone" className="text-sm font-medium">
                Phone
              </label>
              <input
                id="phone"
                name="phone"
                inputMode="tel"
                className="h-10 rounded-xl border border-border bg-background/40 px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
              />
            </div>
            <div className="grid gap-2">
              <label htmlFor="initial_debt" className="text-sm font-medium">
                Initial Debt
              </label>
              <input
                id="initial_debt"
                name="initial_debt"
                type="number"
                step="0.01"
                defaultValue={0}
                className="h-10 rounded-xl border border-border bg-background/40 px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
              />
            </div>
          </div>

          <DialogFooter>
            <button
              type="submit"
              className="inline-flex h-10 items-center justify-center rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground"
            >
              Save Customer
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
