import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";

import shop from "@/assets/shop/shop.webp";
import { cn } from "@/lib/utils";

export type Pin = { href: string; label: string; value: string; /** Something here needs a look. */ look?: boolean };

// Where each pin points, in percent of the picture: the scale, the shelf, the khata and the cartons. The lines keep clear of the sign.
const LINES = [[4, 0, 32.5, 50], [97, 0, 72, 50.7], [26, 100, 51, 55.3], [76, 100, 69.3, 71]] as const;

/** The shop with a name on its sign. The pointer goes through it, so it can never sit in the way of a button. */
export function ShopImage({ name, sizes, className, children }: { name: string; sizes: string; className?: string; children?: ReactNode }) {
  return (
    <div className={cn("relative aspect-[1200/750]", className)}>
      <Image src={shop} alt="" priority sizes={sizes} className="pointer-events-none h-full w-full" />
      {/* skewY only leans the words. Never use translate here: a test counts it as movement. */}
      <span aria-hidden="true" className="pointer-events-none absolute left-[21.17%] top-[12.14%] grid h-[14.26%] w-[52.49%] origin-top-left place-items-center overflow-hidden px-[2%] text-[clamp(0.8rem,3.6vw,1.6rem)] font-semibold leading-tight text-[#FBF6EA]" style={{ transform: "skewY(5.68deg)" }}>
        <span className="max-w-full truncate">{name}</span>
      </span>
      {children}
    </div>
  );
}

/** The shop as a picture, with the shop's own name on the sign and four real numbers around it. */
export function ShopScene({ name, pins }: { name: string; pins: readonly [Pin, Pin, Pin, Pin] }) {
  return (
    <div className="mx-auto w-full max-w-[660px]">
      <Pins pins={pins.slice(0, 2)} />
      <ShopImage name={name} className="mx-auto w-[94%]" sizes="(min-width: 48rem) 620px, 94vw">
        <svg aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
          {LINES.map(([x1, y1, x2, y2]) => (
            <g key={x1 + y1}>
              <line x1={`${x1}%`} y1={`${y1}%`} x2={`${x2}%`} y2={`${y2}%`} stroke="#F7F5EF" strokeWidth="1.5" />
              <circle cx={`${x2}%`} cy={`${y2}%`} r="5" fill="#E69A4A" stroke="#F7F5EF" strokeWidth="2" />
            </g>
          ))}
        </svg>
      </ShopImage>
      <Pins pins={pins.slice(2)} />
    </div>
  );
}

function Pins({ pins }: { pins: readonly Pin[] }) {
  return (
    <div className="grid grid-cols-2 gap-3">
      {pins.map((pin) => (
        <Link key={pin.href} href={pin.href} prefetch={false} className={cn("relative z-10 min-h-14 rounded-xl border-l-4 bg-background px-3 py-1.5 text-foreground", pin.look ? "border-voice" : "border-leaf")}>
          <span className="block text-xs leading-snug text-muted-foreground">{pin.label}</span>
          <span className="block text-lg font-semibold leading-tight tabular-nums md:text-2xl">{pin.value}</span>
        </Link>
      ))}
    </div>
  );
}
