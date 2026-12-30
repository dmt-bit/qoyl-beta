"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { scoreTier, TIER_CLASSES } from "@/lib/compatibility";
import type { CartItem } from "@/lib/styleCart";
import { isDemoMode } from "@/lib/demoMode";
import { SAMPLE_HAIR_PURCHASABLE, isSampleItem } from "@/lib/sampleHair";

const BADGE_CLASS = "font-mono text-[7px] border border-[#d0d0d0] px-1 text-dark/60";
const SELLER_LABEL: Record<CartItem["seller_type"], string> = {
  qoyl_seller: "qoyl seller",
  amazon: "amazon",
  brand_direct: "brand direct",
  youtube: "youtube",
};

function youtubeVideoId(tutorialUrl: string): string | null {
  try {
    return new URL(tutorialUrl).searchParams.get("v");
  } catch {
    return null;
  }
}

function CompatDot({ score }: { score: number }) {
  const tier = scoreTier(score);
  const dotClass = { green: "bg-green", amber: "bg-amber", red: "bg-red" }[tier];
  return (
    <span className="inline-flex items-center gap-1">
      <span className={`h-1.5 w-1.5 rounded-full ${dotClass}`} />
      <span className={`font-mono text-[10px] font-bold ${TIER_CLASSES[tier]}`}>{score}</span>
    </span>
  );
}

function CartRow({ item }: { item: CartItem }) {
  const isFakeHair = item.product_type === "fake_hair";
  const isTutorial = item.product_type === "tutorial";

  if (isTutorial) {
    const videoId = youtubeVideoId(item.tutorial_url ?? item.seller_url);
    return (
      <div className="flex items-start gap-3 border border-[#e8e8e8] p-3">
        {videoId && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={`https://img.youtube.com/vi/${videoId}/hqdefault.jpg`}
            alt=""
            className="h-14 w-24 shrink-0 object-cover"
          />
        )}
        <div className="flex-1">
          <p className="font-sans text-[13px] font-medium text-dark">{item.product_name}</p>
          <div className="mt-1 flex items-center gap-2">
            <span className={BADGE_CLASS}>{SELLER_LABEL[item.seller_type]}</span>
            <a
              href={item.tutorial_url ?? item.seller_url}
              target="_blank"
              rel="noopener noreferrer"
              className="font-mono text-[10px] text-bronze2 underline underline-offset-2 hover:text-dark"
            >
              watch free →
            </a>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`flex items-center justify-between gap-3 border p-3 ${
        isFakeHair ? "border-2 border-[#0a0a0a]" : "border-[#e8e8e8]"
      }`}
    >
      <div className="min-w-0 flex-1">
        <p className="font-sans text-[13px] font-medium text-dark">
          {isSampleItem(item) && (
            <span className="mr-1.5 border border-dark/30 px-1 font-mono text-[8px] uppercase text-dark/60">sample</span>
          )}
          {item.product_name}
        </p>
        {item.product_type === "product" && item.material_care && (
          <p className="mt-1 text-[11px] leading-snug text-green">{item.material_care}</p>
        )}
        {isFakeHair && (item.fit_reasons?.length ?? 0) > 0 && (
          <p className="mt-1 text-[11px] leading-snug text-dark/60">
            {item.fit_reasons!.slice(0, 3).join(" · ")}
          </p>
        )}
        {isFakeHair && item.color_note && (
          <p className="mt-0.5 text-[11px] leading-snug text-dark/70">{item.color_note}</p>
        )}
        {isFakeHair && item.install_note && (
          <p className="mt-0.5 text-[11px] leading-snug text-dark/70">{item.install_note}</p>
        )}
        {item.kit_item && item.kit_note && (
          <p className="mt-0.5 text-[11px] leading-snug text-dark/50">{item.kit_note}</p>
        )}
        {isFakeHair && item.pack_note && (
          <p className="mt-0.5 font-mono text-[10px] text-dark/70">{item.pack_note}</p>
        )}
        <div className="mt-1 flex items-center gap-2">
          {item.compat_score != null && <CompatDot score={item.compat_score} />}
          {item.price_estimate != null && (
            <span className="font-mono text-[10px] text-dark/70">${item.price_estimate.toFixed(2)}</span>
          )}
          {item.kit_item && item.price_estimate == null && (
            <span className="font-mono text-[10px] text-dark/50">
              included
            </span>
          )}
          <span className={BADGE_CLASS}>{SELLER_LABEL[item.seller_type]}</span>
        </div>
      </div>
    </div>
  );
}

const GROUP_ORDER: { type: CartItem["product_type"]; label: string; kit?: boolean }[] = [
  { type: "fake_hair", label: "fake hair" },
  { type: "product", label: "products" },
  { type: "tool", label: "install kit", kit: true },
  { type: "tool", label: "tools" },
  { type: "tutorial", label: "tutorial" },
];

export default function CompleteYourLookCart({ cartId, items }: { cartId: string; items: CartItem[] }) {
  const router = useRouter();
  const [shareState, setShareState] = useState<"idle" | "copied">("idle");
  const [demo, setDemo] = useState(false);
  useEffect(() => setDemo(isDemoMode()), []);

  const purchasable = items.filter((i) => i.product_type !== "tutorial");
  const hasSample = items.some(isSampleItem);
  const careNote = items.find((i) => i.product_type === "fake_hair")?.care_note ?? null;
  const total = items.reduce((sum, i) => sum + (i.price_estimate ?? 0) * i.quantity, 0);
  const hasKnownPrice = items.some((i) => i.price_estimate != null);

  // Straight to checkout with this look: hair packs, tools and quantities
  // travel with the look itself, so nothing is copied onto the My Bathroom shelf.
  function getEverything() {
    if (purchasable.length === 0) return;
    router.push(`/store/checkout?look=${cartId}${demo ? "&demo=1" : ""}`);
  }

  async function shareThisLook() {
    const url = `${window.location.origin}/cart/${cartId}`;
    try {
      await navigator.clipboard.writeText(url);
      setShareState("copied");
      setTimeout(() => setShareState("idle"), 2000);
    } catch {
      // Clipboard permission can be denied - fail quietly.
    }
    fetch(`/api/style-cart/${cartId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ checkout_status: "shared" }),
    }).catch(() => {});
  }

  return (
    <section className="w-full border-t border-dark bg-white px-6 py-10">
      <h2 className="font-sans text-2xl font-bold lowercase text-dark sm:text-3xl">your complete look</h2>
      <p className="mt-1 font-mono text-[10px] lowercase text-muted">everything you need · sourced for your hair</p>

      <div className="mt-6 space-y-6">
        {GROUP_ORDER.map(({ type, label, kit }) => {
          const groupItems = items.filter((i) => i.product_type === type && Boolean(i.kit_item) === Boolean(kit));
          if (groupItems.length === 0) return null;
          return (
            <div key={type}>
              <p className="font-mono text-[9px] uppercase tracking-wide text-muted">{label}</p>
              {kit && (
                <p className="mt-1 text-[11px] leading-snug text-dark/60">
                  Everything you need to install this at home, with step-by-step directions.
                </p>
              )}
              {type === "product" && careNote && (
                <p className="mt-1 text-[11px] leading-snug text-dark/60">{careNote}</p>
              )}
              <div className="mt-2 space-y-2">
                {groupItems.map((item, i) => (
                  <CartRow key={`${type}-${kit ? "kit" : "item"}-${i}`} item={item} />
                ))}
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-6 border-t border-dark/20 pt-4">
        <p className="font-mono text-xs text-dark/70">
          {hasKnownPrice ? `$${total.toFixed(2)}` : "—"}{" "}
          <span className="text-dark/40">estimated total · prices may vary</span>
        </p>
        {hasSample && (
          <p className="mt-1 text-[11px] leading-snug text-dark/50">
            {demo
              ? "Demo: sample hair is included so you can see the full look and checkout. Nothing is charged."
              : SAMPLE_HAIR_PURCHASABLE
                ? "Includes sample hair."
                : "Sample hair shows what your look needs. It is not charged yet, so checkout covers your products and tools."}
          </p>
        )}
      </div>

      <div className="mt-6 flex flex-col gap-3 sm:flex-row">
        <button
          type="button"
          onClick={getEverything}
          className="flex-1 bg-dark py-3.5 text-center font-mono text-[12px] lowercase text-white transition-colors hover:bg-bronze2"
        >
          {demo ? "place a demo order →" : "checkout with Qoyl →"}
        </button>
        <button
          type="button"
          onClick={shareThisLook}
          className="flex-1 border border-dark py-3.5 text-center font-mono text-[12px] lowercase text-dark transition-colors hover:bg-[#f5f5f5]"
        >
          {shareState === "copied" ? "link copied ✓" : "share this look →"}
        </button>
      </div>

      <a
        href="/store"
        className="mt-3 flex w-full items-center justify-center gap-2 border border-dark/20 py-2.5 font-mono text-[11px] lowercase text-dark/60 transition-colors hover:border-dark/40 hover:text-dark"
      >
        <span>browse the qoyl store</span>
        <span className="text-dark/30">→</span>
      </a>
    </section>
  );
}
