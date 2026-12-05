import Link from "next/link";
import { Banknote, MessageCircle, Truck } from "lucide-react";
import { reassuranceItems } from "@/lib/home-sections";
import { getStoreConfig } from "@/lib/store-config";

const ICONS = [Truck, Banknote, MessageCircle] as const;

/** Under the hero: island-wide delivery, pay on delivery, WhatsApp for sizes. */
export async function ReassuranceStrip() {
  const items = await getStoreConfig()
    .then((cfg) => reassuranceItems(cfg.shipping.free_shipping_threshold_mur))
    .catch(() => reassuranceItems(null));
  const itemClass = "flex flex-col items-center gap-1 px-1.5 text-center md:flex-row md:justify-center md:gap-3 md:text-left";

  return (
    <div className="border-b border-blush-300/60 bg-white">
      <div className="mx-auto grid max-w-[1280px] grid-cols-3 divide-x divide-blush-300/70 px-2 py-3 md:px-10 md:py-4">
        {items.map((item, i) => {
          const Icon = ICONS[i];
          const body = (
            <>
              <Icon aria-hidden className="size-5 shrink-0 text-[#946A3B]" strokeWidth={1.4} />
              <span className="font-sans text-[11px] font-semibold leading-tight text-ink md:text-[14px]">
                {item.title}
                {item.line && <small className="mt-0.5 block text-[10px] font-normal text-ink-soft md:text-[12px]">{item.line}</small>}
              </span>
            </>
          );
          return item.href.startsWith("http") ? (
            <a key={item.title} href={item.href} target="_blank" rel="noreferrer" className={itemClass}>
              {body}
            </a>
          ) : (
            <Link key={item.title} href={item.href} className={itemClass}>
              {body}
            </Link>
          );
        })}
      </div>
    </div>
  );
}
