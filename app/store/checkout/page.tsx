"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { useAuth } from "@/lib/auth-context";
import type { CartItem } from "@/lib/styleCart";
import { isDemoMode, saveDemoOrder } from "@/lib/demoMode";
import { SAMPLE_HAIR_PURCHASABLE, isSampleItem } from "@/lib/sampleHair";
import { storeCart } from "@/lib/storeCart";

// ─── Shipping form state ───────────────────────────────────────────────────
type ShippingForm = {
  name: string;
  line1: string;
  line2: string;
  city: string;
  state: string;
  postal_code: string;
  country: string;
};

const EMPTY_FORM: ShippingForm = {
  name: "", line1: "", line2: "", city: "", state: "", postal_code: "", country: "US",
};

// ─── Helpers ──────────────────────────────────────────────────────────────
function fmtPrice(n: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n);
}

// "box-braids" or "box braids" -> "Box Braids". Anything odd returns null so
// the headline falls back to plain "Everything needed for your style match".
function formatStyleName(raw: string | null): string | null {
  if (!raw) return null;
  const words = raw.replace(/[_-]+/g, " ").trim();
  if (!words || words.length > 40) return null;
  return words.replace(/\b([a-z])/g, (m) => m.toUpperCase());
}

// ─── Component ────────────────────────────────────────────────────────────
export default function StoreCheckoutPage() {
  const { user, loading: authLoading } = useAuth();
  const router   = useRouter();

  // Two ways in. Shelf mode (My Bathroom "Shop all"): items come from the
  // person's shelf. Look mode (?look=<style cart id>, from Style Match): items
  // come straight from that look, so hair packs, tools and quantities arrive
  // exactly as shown, and nothing is written to the shelf.
  const [lookId, setLookId] = useState<string | null>(null);
  const [demo, setDemo]     = useState(false);
  const [modeReady, setModeReady] = useState(false);
  useEffect(() => {
    setLookId(new URLSearchParams(window.location.search).get("look"));
    setDemo(isDemoMode());
    setModeReady(true);
  }, []);

  // Items come from /api/shelf — the persistent server-side shelf.
  // Each item already has quantity baked in.
  const [items, setItems]           = useState<CartItem[]>([]);
  const [cartId, setCartId]         = useState<string>("");
  const [loading, setLoading]       = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError]           = useState<string | null>(null);
  const [form, setForm]             = useState<ShippingForm>(EMPTY_FORM);
  const [formErrors, setFormErrors] = useState<Partial<ShippingForm>>({});
  const [expanded, setExpanded]     = useState<Record<string, boolean>>({});
  const [styleName, setStyleName]   = useState<string | null>(null);

  // Load the items: from the look when one is linked, otherwise from the shelf.
  useEffect(() => {
    if (!modeReady || authLoading) return;
    if (!lookId && !user?.id) {
      setLoading(false);
      return;
    }

    async function load() {
      try {
        let loaded: CartItem[] = [];
        let id = "";
        if (lookId) {
          const r = await fetch(`/api/style-cart/${lookId}`);
          const json = await r.json();
          loaded = ((json.cart?.items ?? []) as CartItem[])
            .filter((i) => i.product_type !== "tutorial")
            .map((i) => ({ ...i, quantity: i.quantity ?? 1 }));
          id = lookId;
          setStyleName(typeof json.style_name === "string" ? json.style_name : null);
          // Anything added from the store while this look is open rides along.
          const extras = storeCart
            .getAll()
            .map((e) => ({ ...e.item, quantity: e.quantity, store_extra: true }));
          loaded = [...loaded, ...extras];
        } else {
          const r = await fetch(`/api/shelf?user_id=${user!.id}`);
          const json = await r.json();
          loaded = (json.items ?? []).map((i: CartItem) => ({ ...i, quantity: i.quantity ?? 1 }));
          id = json.cart_id ?? "";
        }

        // Kick off price hydration for items missing price_estimate
        const needsPricing = loaded.some((i) => i.price_estimate == null || i.price_estimate === 0);
        let hydrated = loaded;

        if (needsPricing) {
          try {
            const res = await fetch("/api/store/price-items", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ items: loaded }),
            });
            if (res.ok) {
              const { prices } = await res.json() as {
                prices: { product_id: string | null; product_name: string; price: number | null; estimated?: boolean }[];
              };
              hydrated = loaded.map((item) => {
                if (item.price_estimate != null && item.price_estimate > 0) return item;
                const resolved = prices.find(
                  (p) => p.product_id
                    ? p.product_id === item.product_id
                    : p.product_name === item.product_name
                );
                if (resolved?.price != null) {
                  return { ...item, price_estimate: resolved.price, price_is_estimate: resolved.estimated === true };
                }
                return item;
              });
            }
          } catch {
            // Non-fatal: show items without prices rather than blocking checkout
          }
        }

        setItems(hydrated);
        setCartId(id);
      } catch {
        setItems([]);
      }
      setLoading(false);
    }

    load();
  }, [user?.id, lookId, modeReady, authLoading]); // eslint-disable-line react-hooks/exhaustive-deps

  // Derived totals
  // Sample hair is listed but not charged (outside demo mode, where the whole
  // order is pretend and everything counts so the walkthrough adds up).
  const charged     = (i: CartItem) => demo || SAMPLE_HAIR_PURCHASABLE || !isSampleItem(i);
  const hasSample   = items.some(isSampleItem);
  const subtotal    = items.reduce((s, i) => s + (charged(i) ? (i.price_estimate ?? 0) * (i.quantity ?? 1) : 0), 0);
  const serviceFee  = subtotal * 0.1;
  const total       = subtotal + serviceFee;

  // Group the list so it reads in a few short parts, not one long scroll. The
  // install kit is one row with a fee; its included supplies are tucked inside.
  const lookItems    = items.filter((i) => !i.store_extra);
  const extraItems   = items.filter((i) => i.store_extra);
  const kitFee       = lookItems.find((i) => i.kit_item && i.kit_kind === "fee") ?? null;
  const kitIncluded  = lookItems.filter((i) => i.kit_item && i.kit_kind !== "fee");
  const regularItems = lookItems.filter((i) => !i.kit_item);
  const itemSections = [
    { key: "hair",     title: "Hair",     rows: regularItems.filter((i) => i.product_type === "fake_hair") },
    { key: "products", title: "Products", rows: regularItems.filter((i) => i.product_type === "product") },
    { key: "tools",    title: "Tools",    rows: regularItems.filter((i) => i.product_type !== "fake_hair" && i.product_type !== "product") },
  ].filter((sec) => sec.rows.length > 0);
  const itemCount = regularItems.length + (kitFee ? 1 : 0);

  // The bundle card (look mode) shows one price for everything the look needs.
  const bundleCount    = regularItems.length + kitIncluded.length;
  const bundleSubtotal = lookItems.reduce((s, i) => s + (charged(i) ? (i.price_estimate ?? 0) * (i.quantity ?? 1) : 0), 0);
  const hasEstimate    = items.some((i) => charged(i) && i.price_is_estimate === true);
  const bundleEstimate = lookItems.some((i) => charged(i) && i.price_is_estimate === true);
  const styleLabel     = formatStyleName(styleName);
  const COLLAPSE_AFTER = 4;

  // ── Form validation ─────────────────────────────────────────────────────
  function validate(): boolean {
    const errs: Partial<ShippingForm> = {};
    if (!form.name.trim())        errs.name        = "Name is required";
    if (!form.line1.trim())       errs.line1       = "Street address is required";
    if (!form.city.trim())        errs.city        = "City is required";
    if (!form.state.trim())       errs.state       = "State is required";
    if (!form.postal_code.trim()) errs.postal_code = "ZIP is required";
    setFormErrors(errs);
    const first = Object.keys(errs)[0];
    if (first) document.getElementById(first)?.scrollIntoView({ behavior: "smooth", block: "center" });
    return Object.keys(errs).length === 0;
  }

  // Items are matched by product id (or name when there is none). An extra from
  // the store is a separate row from a look item, even for the same product.
  function sameItem(a: CartItem, b: CartItem) {
    if (!!a.store_extra !== !!b.store_extra) return false;
    return a.product_id && b.product_id ? a.product_id === b.product_id : a.product_name === b.product_name;
  }

  // ── Remove an item ───────────────────────────────────────────────────────
  async function removeItem(target: CartItem) {
    // Optimistically update UI
    setItems((prev) => prev.filter((i) => !sameItem(i, target)));
    if (target.store_extra) {
      storeCart.remove(target.product_id ?? target.product_name);
      return;
    }
    // Persist via /api/shelf DELETE (best-effort). Look mode never touches the shelf.
    if (user?.id && !lookId) {
      try {
        await fetch("/api/shelf", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ user_id: user.id, product_id: target.product_id, product_name: target.product_name }),
        });
      } catch {
        // non-fatal
      }
    }
  }

  // ── Update quantity ──────────────────────────────────────────────────────
  async function setQuantity(target: CartItem, qty: number) {
    setItems((prev) => prev.map((i) => (sameItem(i, target) ? { ...i, quantity: qty } : i)));
    if (target.store_extra) {
      storeCart.setQuantity(target.product_id ?? target.product_name, qty);
      return;
    }
    if (user?.id && !lookId) {
      try {
        await fetch("/api/shelf", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ user_id: user.id, product_id: target.product_id, product_name: target.product_name, quantity: qty }),
        });
      } catch {
        // non-fatal
      }
    }
  }

  // ── Submit → /api/store/checkout ─────────────────────────────────────────
  async function handlePlaceOrder() {
    if (!validate()) return;
    if (demo) {
      // Demo order: no Stripe, no order row, no charge. Only a summary for the
      // confirmation page, kept in this tab.
      saveDemoOrder({
        items: items.map((i) => ({
          name: i.product_name,
          quantity: i.quantity ?? 1,
          price: i.price_estimate ?? null,
          is_sample: isSampleItem(i),
          type: i.product_type,
        })),
        subtotal,
        fee: serviceFee,
        total,
        placed_at: new Date().toISOString(),
      });
      router.push("/store/order-confirmed?demo=1");
      return;
    }
    if (!user?.id || !user?.email) {
      router.push(`/auth?redirect=${encodeURIComponent(window.location.pathname + window.location.search)}`);
      return;
    }
    setSubmitting(true);
    setError(null);

    try {
      const res = await fetch("/api/store/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          user_id: user.id,
          email:   user.email,
          cart_id: cartId,
          items,
          shipping_address: {
            name:        form.name,
            line1:       form.line1,
            line2:       form.line2 || undefined,
            city:        form.city,
            state:       form.state,
            postal_code: form.postal_code,
            country:     form.country,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.url) {
        throw new Error(data.error ?? "Failed to start checkout.");
      }
      window.location.href = data.url;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
      setSubmitting(false);
    }
  }

  // ── Field helpers ────────────────────────────────────────────────────────
  function field(
    id: keyof ShippingForm,
    label: string,
    placeholder?: string,
    required = true
  ) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        <label htmlFor={id} style={{ fontSize: 11, fontWeight: 500, letterSpacing: "0.1em",
          textTransform: "uppercase", color: formErrors[id] ? "#C0392B" : "#7A6E65" }}>
          {label}{required && <span style={{ color: "#C8A86A", marginLeft: 2 }}>*</span>}
        </label>
        <input
          id={id}
          value={form[id]}
          onChange={(e) => { setForm((f) => ({ ...f, [id]: e.target.value })); setFormErrors((f) => ({ ...f, [id]: undefined })); }}
          placeholder={placeholder ?? label}
          style={{
            border: formErrors[id] ? "1.5px solid #C0392B" : "1.5px solid #E8E0D5",
            borderRadius: 10,
            padding: "11px 14px",
            fontSize: 14,
            fontFamily: "inherit",
            outline: "none",
            background: "#FDFBF8",
            color: "#1A1510",
            width: "100%",
            boxSizing: "border-box",
          }}
        />
        {formErrors[id] && (
          <span style={{ fontSize: 11, color: "#C0392B" }}>{formErrors[id]}</span>
        )}
      </div>
    );
  }

  // ── Loading / empty / error states ───────────────────────────────────────
  if (!user && !lookId && !demo && !authLoading && modeReady) {
    return (
      <PageShell>
        <EmptyState
          title="Sign in to shop"
          body="Create a free account to build your shelf and check out through Qoyl."
          action={{ label: "Sign in", href: "/auth" }}
        />
      </PageShell>
    );
  }

  if (loading || !modeReady || authLoading) {
    return (
      <PageShell>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: 300 }}>
          <div style={{ width: 36, height: 36, border: "3px solid #E8E0D5", borderTopColor: "#C8A86A",
            borderRadius: "50%", animation: "spin 0.9s linear infinite" }} />
          <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
        </div>
      </PageShell>
    );
  }

  if (!loading && !items.length) {
    return (
      <PageShell>
        <EmptyState
          title={lookId ? "This look has no items" : "Your shelf is empty"}
          body={lookId ? "Go back to Style Match and rebuild your look to check out." : "Add products to your shelf first, then come back here to check out."}
          action={lookId ? { label: "Back to Style Match", href: "/style-match" } : { label: "Browse the catalog", href: "/store" }}
        />
      </PageShell>
    );
  }

  // ── Main layout ──────────────────────────────────────────────────────────
  return (
    <PageShell>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@300;400;500&family=DM+Sans:opsz,wght@9..40,300;9..40,400;9..40,500&display=swap');
        @keyframes spin { to { transform: rotate(360deg); } }
        * { box-sizing: border-box; }
        input:focus { border-color: #C8A86A !important; box-shadow: 0 0 0 3px rgba(200,168,106,0.15); }
        .checkout-grid {
          display: flex;
          flex-direction: column;
          gap: 20px;
        }
        .city-state-zip {
          display: grid;
          grid-template-columns: 1fr 72px 96px;
          gap: 10px;
        }
        @media (min-width: 720px) {
          .checkout-grid {
            display: grid;
            grid-template-columns: 1fr 320px;
            gap: 28px;
            align-items: start;
          }
        }
        @media (max-width: 400px) {
          .city-state-zip {
            grid-template-columns: 1fr 1fr;
          }
        }
      `}</style>

      <div style={{ maxWidth: 860, margin: "0 auto", padding: "0 16px 100px" }}>

        {demo && (
          <div style={{ margin: "16px 0 0", padding: "10px 14px", borderRadius: 10, background: "#1A1510",
            color: "#F9F5F0", fontSize: 12, lineHeight: 1.5 }}>
            <strong style={{ letterSpacing: "0.08em", textTransform: "uppercase", fontSize: 10, color: "#C8A86A" }}>Demo order</strong>
            <span style={{ marginLeft: 8 }}>
              A walkthrough of the Qoyl checkout. Nothing here is a real sale and no card is charged.
            </span>
          </div>
        )}

        {/* Header */}
        <div style={{ padding: "24px 0 20px" }}>
          <button onClick={() => router.back()} style={{ background: "none", border: "none",
            cursor: "pointer", fontSize: 13, color: "#9A8E82", fontFamily: "inherit",
            padding: 0, marginBottom: 14, letterSpacing: "0.04em" }}>
            ← Back
          </button>
          <h1 style={{ fontFamily: "'Cormorant Garamond', Georgia, serif", fontSize: 28,
            fontWeight: 300, color: "#1A1510", margin: 0, lineHeight: 1.1 }}>
            Your Qoyl Order
          </h1>
          <p style={{ fontSize: 13, color: "#7A6E65", marginTop: 5, lineHeight: 1.5 }}>
            We&apos;ll purchase every item on your behalf and ship it directly to you.
          </p>
        </div>

        <div className="checkout-grid">

          {/* Left — items + shipping */}
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>

            {lookId ? (
              <section style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                {/* One card for the whole look. The list is one tap away. */}
                <div style={{ background: "white", border: "1px solid #EAE4DC", borderRadius: 16, padding: "18px 16px" }}>
                  <h2 style={{ fontFamily: "'Cormorant Garamond', Georgia, serif", fontSize: 22,
                    fontWeight: 400, color: "#1A1510", margin: 0, lineHeight: 1.2 }}>
                    Everything needed for your {styleLabel ? `${styleLabel} ` : ""}style match
                  </h2>
                  <p style={{ margin: "6px 0 0", fontSize: 13, color: "#7A6E65", lineHeight: 1.5 }}>
                    {bundleCount} {bundleCount === 1 ? "item" : "items"} picked for your look
                    {kitFee ? `, with every supply and direction for installing at home` : ""}.
                  </p>
                  <p style={{ margin: "12px 0 0", fontSize: 20, fontWeight: 500, color: "#1A1510" }}>
                    {bundleEstimate ? "about " : ""}{fmtPrice(bundleSubtotal)}
                  </p>
                  <details style={{ marginTop: 12 }}>
                    <summary style={{ cursor: "pointer", fontSize: 13, color: "#A8863A" }}>
                      See what&apos;s included
                    </summary>
                    <div style={{ marginTop: 14 }}>
              <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
                {itemSections.map((sec) => {
                  const open = expanded[sec.key] === true;
                  const shown = open ? sec.rows : sec.rows.slice(0, COLLAPSE_AFTER);
                  const hidden = sec.rows.length - shown.length;
                  return (
                    <div key={sec.key}>
                      <p style={{ margin: "0 0 6px", fontSize: 12, color: "#9A8E82" }}>
                        {sec.title} ({sec.rows.length})
                      </p>
                      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                        {shown.map((item) => (
                          <ItemRow
                            key={`${item.product_type}-${item.product_id ?? item.product_name}`}
                            item={item}
                            demo={demo}
                            onRemove={() => removeItem(item)}
                            onQtyChange={(qty) => {
                              if (qty < 1) removeItem(item);
                              else setQuantity(item, qty);
                            }}
                          />
                        ))}
                      </div>
                      {sec.rows.length > COLLAPSE_AFTER && (
                        <button
                          type="button"
                          onClick={() => setExpanded((e) => ({ ...e, [sec.key]: !open }))}
                          style={{ marginTop: 8, background: "none", border: "none", padding: 0, cursor: "pointer",
                            fontSize: 12, color: "#A8863A", fontFamily: "inherit", textDecoration: "underline" }}
                        >
                          {open ? "Show fewer" : `Show ${hidden} more`}
                        </button>
                      )}
                    </div>
                  );
                })}
                {kitFee && <KitRow fee={kitFee} included={kitIncluded} />}
              </div>
                    </div>
                  </details>
                </div>

                {extraItems.length > 0 && (
                  <div>
                    <p style={{ margin: "0 0 6px", fontSize: 12, color: "#9A8E82" }}>Your extras ({extraItems.length})</p>
                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                      {extraItems.map((item) => (
                        <ItemRow
                          key={`extra-${item.product_id ?? item.product_name}`}
                          item={item}
                          demo={demo}
                          onRemove={() => removeItem(item)}
                          onQtyChange={(qty) => {
                            if (qty < 1) removeItem(item);
                            else setQuantity(item, qty);
                          }}
                        />
                      ))}
                    </div>
                  </div>
                )}

                <a
                  href={`/store?look=${encodeURIComponent(lookId)}`}
                  style={{ alignSelf: "flex-start", fontSize: 13, color: "#A8863A", textDecoration: "underline" }}
                >
                  + Add something else
                </a>
              </section>
            ) : (
              <section>
                {/* Items list, grouped. Shown first on mobile so the person sees what they are buying. */}
                <h2 style={{ fontFamily: "'Cormorant Garamond', Georgia, serif", fontSize: 18,
                  fontWeight: 400, color: "#1A1510", margin: "0 0 12px" }}>
                  {itemCount} {itemCount === 1 ? "item" : "items"}
                </h2>
              <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
                {itemSections.map((sec) => {
                  const open = expanded[sec.key] === true;
                  const shown = open ? sec.rows : sec.rows.slice(0, COLLAPSE_AFTER);
                  const hidden = sec.rows.length - shown.length;
                  return (
                    <div key={sec.key}>
                      <p style={{ margin: "0 0 6px", fontSize: 12, color: "#9A8E82" }}>
                        {sec.title} ({sec.rows.length})
                      </p>
                      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                        {shown.map((item) => (
                          <ItemRow
                            key={`${item.product_type}-${item.product_id ?? item.product_name}`}
                            item={item}
                            demo={demo}
                            onRemove={() => removeItem(item)}
                            onQtyChange={(qty) => {
                              if (qty < 1) removeItem(item);
                              else setQuantity(item, qty);
                            }}
                          />
                        ))}
                      </div>
                      {sec.rows.length > COLLAPSE_AFTER && (
                        <button
                          type="button"
                          onClick={() => setExpanded((e) => ({ ...e, [sec.key]: !open }))}
                          style={{ marginTop: 8, background: "none", border: "none", padding: 0, cursor: "pointer",
                            fontSize: 12, color: "#A8863A", fontFamily: "inherit", textDecoration: "underline" }}
                        >
                          {open ? "Show fewer" : `Show ${hidden} more`}
                        </button>
                      )}
                    </div>
                  );
                })}
                {kitFee && <KitRow fee={kitFee} included={kitIncluded} />}
              </div>
              </section>
            )}

            {/* Shipping form */}
            <section style={{ background: "#FDFBF8", border: "1px solid #EAE4DC", borderRadius: 16, padding: "20px 16px" }}>
              <h2 style={{ fontFamily: "'Cormorant Garamond', Georgia, serif", fontSize: 18,
                fontWeight: 400, color: "#1A1510", margin: "0 0 16px" }}>
                Ship to
              </h2>
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                {field("name",        "Full name",       "Jane Smith")}
                {field("line1",       "Street address",  "123 Main St")}
                {field("line2",       "Apt / Suite",     "Apt 4B", false)}
                <div className="city-state-zip">
                  {field("city",        "City",   "New York")}
                  {field("state",       "State",  "NY")}
                  {field("postal_code", "ZIP",    "10001")}
                </div>
              </div>
            </section>
          </div>

          {/* Right — order summary (sticky on desktop, inline on mobile) */}
          <div style={{ position: "sticky", top: 16 }}>
            <div style={{ background: "#FDFBF8", border: "1px solid #EAE4DC", borderRadius: 16, padding: "20px 16px 22px" }}>
              <h2 style={{ fontFamily: "'Cormorant Garamond', Georgia, serif", fontSize: 18,
                fontWeight: 400, color: "#1A1510", margin: "0 0 16px" }}>
                Order summary
              </h2>

              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <SummaryRow label="Subtotal" value={fmtPrice(subtotal)} />
                <SummaryRow label="Qoyl fulfillment (10%)" value={fmtPrice(serviceFee)}
                  note="We shop, pack & ship your products" />
                <div style={{ borderTop: "1px solid #EAE4DC", margin: "4px 0" }} />
                <SummaryRow label={hasEstimate ? "Estimated total" : "Total"} value={fmtPrice(total)} bold />
              </div>

              {hasSample && !demo && !SAMPLE_HAIR_PURCHASABLE && (
                <p style={{ margin: "12px 0 0", fontSize: 11, color: "#7A6E65", lineHeight: 1.5 }}>
                  Sample hair shows what your full look needs. It is not charged yet, so the total covers your products and tools only.
                </p>
              )}

              {hasEstimate && (
                <p style={{ margin: "12px 0 0", fontSize: 11, color: "#7A6E65", lineHeight: 1.5 }}>
                  Some prices are estimates. We confirm the retail price before we buy.
                </p>
              )}

              {error && (
                <div style={{ marginTop: 12, padding: "10px 14px", background: "#FEF2F2",
                  border: "1px solid #FECACA", borderRadius: 8, fontSize: 13, color: "#C0392B" }}>
                  {error}
                </div>
              )}

              <button
                onClick={handlePlaceOrder}
                disabled={submitting}
                style={{
                  marginTop: 16,
                  width: "100%",
                  padding: "15px 0",
                  borderRadius: 100,
                  border: "none",
                  background: submitting ? "#D0C8BC" : "linear-gradient(135deg,#C8A86A,#A8863A)",
                  color: submitting ? "#A09888" : "#1A1510",
                  fontFamily: "'DM Sans', sans-serif",
                  fontSize: 15,
                  fontWeight: 500,
                  letterSpacing: "0.06em",
                  cursor: submitting ? "not-allowed" : "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 10,
                  transition: "opacity 0.2s",
                }}
              >
                {submitting && (
                  <div style={{ width: 16, height: 16, border: "2px solid #A09888",
                    borderTopColor: "#1A1510", borderRadius: "50%", animation: "spin 0.9s linear infinite" }} />
                )}
                {submitting
                  ? "Redirecting to payment..."
                  : demo
                    ? "Place demo order →"
                    : !user
                      ? "Sign in to pay →"
                      : "Continue to payment →"}
              </button>

              <div style={{ marginTop: 12, display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
                <svg width="13" height="13" viewBox="0 0 14 14" fill="none">
                  <path d="M7 1L8.6 4.5H12L9.3 6.8L10.6 10.5L7 8.2L3.4 10.5L4.7 6.8L2 4.5H5.4L7 1Z"
                    fill="none" stroke="#C8A86A" strokeWidth="1.2" strokeLinejoin="round"/>
                </svg>
                <span style={{ fontSize: 11, color: "#9A8E82" }}>{demo ? "Demo only · no payment taken" : "Secured by Stripe · We shop for you"}</span>
              </div>
            </div>
          </div>
        </div>

      </div>
    </PageShell>
  );
}

// ─── Sub-components ────────────────────────────────────────────────────────

function PageShell({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ minHeight: "100vh", background: "#F9F5F0", fontFamily: "'DM Sans', system-ui, sans-serif" }}>
      {children}
    </div>
  );
}

function ItemRow({ item, demo, onRemove, onQtyChange }: {
  item: CartItem;
  demo: boolean;
  onRemove: () => void;
  onQtyChange: (qty: number) => void;
}) {
  const quantity = item.quantity ?? 1;
  const sample = isSampleItem(item);
  const notCharged = sample && !demo && !SAMPLE_HAIR_PURCHASABLE;
  return (
    <div style={{ display: "flex", gap: 12, alignItems: "center",
      background: "white", borderRadius: 12, padding: "10px 12px",
      border: "1px solid #EAE4DC" }}>
      {item.image_url ? (
        <div style={{ width: 40, height: 40, borderRadius: 8, overflow: "hidden", flexShrink: 0, position: "relative" }}>
          <Image src={item.image_url} alt={item.product_name} fill style={{ objectFit: "cover" }} sizes="40px" />
        </div>
      ) : (
        <div style={{ width: 40, height: 40, borderRadius: 8, background: "#EAE4DC",
          flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
            <rect x="7" y="4" width="6" height="12" rx="3" fill="#C8B896" />
          </svg>
        </div>
      )}
      <div style={{ flex: 1, minWidth: 0 }}>
        <p style={{ margin: 0, fontSize: 13, fontWeight: 500, color: "#1A1510",
          overflow: "hidden", textOverflow: "ellipsis", display: "-webkit-box",
          WebkitLineClamp: 2, WebkitBoxOrient: "vertical" }}>
          {item.product_name}
        </p>
        {sample && (
          <p style={{ margin: "2px 0 0", fontSize: 11, color: "#A8863A" }}>
            Sample hair{item.pack_note ? ` · ${item.pack_note}` : ""}
            {notCharged ? " · not charged yet" : ""}
          </p>
        )}
        {!sample && item.product_type === "fake_hair" && item.pack_note && (
          <p style={{ margin: "2px 0 0", fontSize: 11, color: "#9A8E82" }}>{item.pack_note}</p>
        )}
        {item.secondary_category_labels?.[0] && (
          <p style={{ margin: "2px 0 0", fontSize: 11, color: "#9A8E82" }}>
            {item.secondary_category_labels[0].charAt(0).toUpperCase() + item.secondary_category_labels[0].slice(1)}
          </p>
        )}
        {/* Qty stepper */}
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 6 }}>
          <button onClick={() => quantity > 1 ? onQtyChange(quantity - 1) : onRemove()}
            style={{ width: 22, height: 22, borderRadius: "50%", border: "1px solid #E0D8CE",
              background: "none", cursor: "pointer", fontSize: 14, lineHeight: 1,
              color: "#7A6E65", display: "flex", alignItems: "center", justifyContent: "center" }}>
            {quantity === 1 ? "×" : "−"}
          </button>
          <span style={{ fontSize: 13, color: "#1A1510", minWidth: 16, textAlign: "center" }}>{quantity}</span>
          <button onClick={() => onQtyChange(quantity + 1)}
            style={{ width: 22, height: 22, borderRadius: "50%", border: "1px solid #E0D8CE",
              background: "none", cursor: "pointer", fontSize: 14, lineHeight: 1,
              color: "#7A6E65", display: "flex", alignItems: "center", justifyContent: "center" }}>
            +
          </button>
        </div>
      </div>
      <div style={{ textAlign: "right", flexShrink: 0 }}>
        <p style={{ margin: 0, fontSize: 13, fontWeight: 500, color: notCharged ? "#B0A898" : "#1A1510",
          textDecoration: notCharged ? "line-through" : "none" }}>
          {item.price_estimate != null ? fmtPrice(item.price_estimate * quantity) : "\u2014"}
          {item.price_estimate != null && item.price_is_estimate && (
            <span title="Estimated price. We confirm the retail price before we buy." style={{ marginLeft: 4, fontSize: 10, fontWeight: 600, color: "#9A8E82" }}>est.</span>
          )}
        </p>
        {quantity > 1 && item.price_estimate != null && (
          <p style={{ margin: "2px 0 0", fontSize: 11, color: "#9A8E82" }}>{fmtPrice(item.price_estimate)} each</p>
        )}
      </div>
    </div>
  );
}

function KitRow({ fee, included }: { fee: CartItem; included: CartItem[] }) {
  return (
    <div style={{ background: "white", borderRadius: 12, padding: "12px 14px", border: "1px solid #EAE4DC" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
        <div style={{ minWidth: 0 }}>
          <p style={{ margin: 0, fontSize: 13, fontWeight: 500, color: "#1A1510" }}>DIY install kit</p>
          <p style={{ margin: "2px 0 0", fontSize: 11, color: "#7A6E65", lineHeight: 1.5 }}>
            {fee.kit_name ? fee.kit_name.replace(/^[A-Z] /, "") + ". " : ""}Every supply, tool and step-by-step directions for installing at home.
          </p>
        </div>
        <p style={{ margin: 0, fontSize: 13, fontWeight: 500, color: "#1A1510", flexShrink: 0 }}>
          {fee.price_estimate != null ? fmtPrice(fee.price_estimate) : "included"}
        </p>
      </div>
      {included.length > 0 && (
        <details style={{ marginTop: 8 }}>
          <summary style={{ cursor: "pointer", fontSize: 12, color: "#A8863A" }}>
            What&apos;s included ({included.length})
          </summary>
          <ul style={{ margin: "8px 0 0", paddingLeft: 18, fontSize: 12, color: "#7A6E65", lineHeight: 1.7 }}>
            {included.map((i) => (
              <li key={i.product_name}>{i.product_name}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function SummaryRow({ label, value, note, bold }: {
  label: string; value: string; note?: string; bold?: boolean;
}) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
      <div>
        <span style={{ fontSize: bold ? 15 : 13, color: bold ? "#1A1510" : "#7A6E65",
          fontWeight: bold ? 500 : 400 }}>{label}</span>
        {note && <p style={{ margin: "1px 0 0", fontSize: 10, color: "#B0A898" }}>{note}</p>}
      </div>
      <span style={{ fontSize: bold ? 15 : 13, color: bold ? "#1A1510" : "#7A6E65",
        fontWeight: bold ? 500 : 400, whiteSpace: "nowrap" }}>{value}</span>
    </div>
  );
}

function EmptyState({ title, body, action }: {
  title: string; body: string; action?: { label: string; href: string };
}) {
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
      minHeight: 400, textAlign: "center", padding: "0 24px" }}>
      <div style={{ width: 56, height: 56, borderRadius: "50%", background: "#EAE4DC",
        display: "flex", alignItems: "center", justifyContent: "center", marginBottom: 20 }}>
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
          <path d="M6 2L3 6v14a2 2 0 002 2h14a2 2 0 002-2V6l-3-4z" stroke="#9A8E82" strokeWidth="1.5"/>
          <line x1="3" y1="6" x2="21" y2="6" stroke="#9A8E82" strokeWidth="1.5"/>
          <path d="M16 10a4 4 0 01-8 0" stroke="#9A8E82" strokeWidth="1.5"/>
        </svg>
      </div>
      <h2 style={{ fontFamily: "'Cormorant Garamond', Georgia, serif", fontSize: 24,
        fontWeight: 400, color: "#1A1510", margin: "0 0 10px" }}>{title}</h2>
      <p style={{ fontSize: 14, color: "#7A6E65", margin: "0 0 24px", maxWidth: 300, lineHeight: 1.6 }}>{body}</p>
      {action && (
        <a href={action.href} style={{ padding: "11px 28px", borderRadius: 100,
          background: "linear-gradient(135deg,#C8A86A,#A8863A)", color: "#1A1510",
          textDecoration: "none", fontSize: 13, fontWeight: 500, letterSpacing: "0.06em" }}>
          {action.label}
        </a>
      )}
    </div>
  );
}
