import atta from "@/assets/shop/atta.webp";
import besan from "@/assets/shop/besan.webp";
import biscuit from "@/assets/shop/biscuit.webp";
import chai from "@/assets/shop/chai.webp";
import chawal from "@/assets/shop/chawal.webp";
import chini from "@/assets/shop/chini.webp";
import dal from "@/assets/shop/dal.webp";
import doodh from "@/assets/shop/doodh.webp";
import namak from "@/assets/shop/namak.webp";
import noodles from "@/assets/shop/noodles.webp";
import packet from "@/assets/shop/packet.webp";
import sabun from "@/assets/shop/sabun.webp";
import tel from "@/assets/shop/tel.webp";
import { goodsFor } from "@/lib/goods";
import { cn } from "@/lib/utils";

const PICTURES = { atta, besan, biscuit, chai, chawal, chini, dal, doodh, namak, noodles, packet, sabun, tel };

/**
 * Only decoration: the name always stands next to it. A background and not an <img>,
 * so a screen reader skips it, and a supplier's bill can never put a picture on the page.
 */
export function GoodsPicture({ name, className }: { name: string; className?: string }) {
  return <span aria-hidden="true" className={cn("block h-11 w-11 shrink-0 rounded-[14px] bg-muted bg-center bg-no-repeat bg-contain bg-origin-content p-1", className)} style={{ backgroundImage: `url(${PICTURES[goodsFor(name)].src})` }} />;
}
