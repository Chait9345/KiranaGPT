"use client";

import * as React from "react";
import { useActionState } from "react";
import { motion } from "framer-motion";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { quickAddInventoryItem } from "@/lib/actions/inventory";

const initialState: { ok: boolean; error?: string } = { ok: false };

export function InventoryQuickAdd() {
  const [open, setOpen] = React.useState(false);
  const [state, formAction, pending] = useActionState(quickAddInventoryItem, initialState);

  React.useEffect(() => {
    if (state.ok) {
      setOpen(false);
    }
  }, [state.ok]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <motion.button
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.98 }}
          type="button"
          className="inline-flex h-9 items-center justify-center rounded-xl bg-primary px-3 text-sm font-medium text-primary-foreground shadow-lg shadow-primary/20"
        >
          Quick Add
        </motion.button>
      </DialogTrigger>

      <DialogContent>
        <DialogHeader>
          <DialogTitle>Quick Add Inventory</DialogTitle>
          <DialogDescription>Manually add an item instantly.</DialogDescription>
        </DialogHeader>

        <form action={formAction} className="grid gap-3">
          <div className="grid gap-2">
            <label htmlFor="item_name" className="text-sm font-medium">
              Item Name
            </label>
            <input
              id="item_name"
              name="item_name"
              required
              className="h-10 rounded-xl border border-border bg-background/40 px-3 text-sm outline-none ring-offset-background transition focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:ring-offset-2"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-2">
              <label htmlFor="stock_level" className="text-sm font-medium">
                Stock Level
              </label>
              <input
                id="stock_level"
                name="stock_level"
                type="number"
                step="1"
                defaultValue={0}
                className="h-10 rounded-xl border border-border bg-background/40 px-3 text-sm outline-none ring-offset-background transition focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:ring-offset-2"
              />
            </div>
            <div className="grid gap-2">
              <label htmlFor="unit_type" className="text-sm font-medium">
                Unit
              </label>
              <input
                id="unit_type"
                name="unit_type"
                placeholder="kg / pcs / l"
                className="h-10 rounded-xl border border-border bg-background/40 px-3 text-sm outline-none ring-offset-background transition focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:ring-offset-2"
              />
            </div>
          </div>

          <div className="grid gap-2">
            <label htmlFor="price_per_unit" className="text-sm font-medium">
              Price per Unit
            </label>
            <input
              id="price_per_unit"
              name="price_per_unit"
              type="number"
              step="0.01"
              defaultValue={0}
              className="h-10 rounded-xl border border-border bg-background/40 px-3 text-sm outline-none ring-offset-background transition focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:ring-offset-2"
            />
          </div>

          {state.error ? <div className="text-sm text-destructive">{state.error}</div> : null}

          <DialogFooter>
            <motion.button
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              type="submit"
              disabled={pending}
              className="inline-flex h-10 items-center justify-center rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-60"
            >
              {pending ? "Saving..." : "Save Item"}
            </motion.button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
