import cartons from "@/assets/shop/cartons.webp";
import cash from "@/assets/shop/cash.webp";
import khata from "@/assets/shop/khata.webp";
import { cn } from "@/lib/utils";

const PICTURES = { cartons, cash, khata };

/** The khata book, the cartons or the coins next to a headline. Only decoration, and never an <img>. */
export function ShopPicture({ of, className }: { of: keyof typeof PICTURES; className?: string }) {
  return <span aria-hidden="true" className={cn("block h-20 w-24 shrink-0 bg-contain bg-center bg-no-repeat", className)} style={{ backgroundImage: `url(${PICTURES[of].src})` }} />;
}
