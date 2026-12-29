import Image from "next/image";

import shop from "@/assets/shop/shop.webp";
import { cn } from "@/lib/utils";

/** The shop with a name on its sign. The pointer goes through it, so it can never sit in the way of a button. */
export function ShopImage({ name, sizes, className }: { name: string; sizes: string; className?: string }) {
  // A long name gets smaller letters, and a second line when they would be under 13 px.
  const fontSize = `clamp(13px, min(8cqw, ${Math.round(1500 / Array.from(name).length) / 10}cqw), 26px)`;
  return (
    <div className={cn("pointer-events-none relative aspect-[1200/750]", className)}>
      <Image src={shop} alt="" priority sizes={sizes} className="h-full w-full" />
      {/* skewY only leans the words. Never use translate here: a test counts it as movement. */}
      <span aria-hidden="true" className="@container absolute left-[21.17%] top-[12.14%] grid h-[14.26%] w-[52.49%] origin-top-left place-items-center px-[2%] text-center font-semibold leading-tight text-[#FBF6EA]" style={{ transform: "skewY(5.68deg)" }}>
        <span className="line-clamp-2 max-w-full break-words" style={{ fontSize }}>{name}</span>
      </span>
    </div>
  );
}
