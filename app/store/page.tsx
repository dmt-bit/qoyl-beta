"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { useAuth } from "@/lib/auth-context";
import { storeCart } from "@/lib/storeCart";

type Product = {
  id: string;
  name: string;
  brand: string | null;
  brand_slug: string | null;
  category: string | null;
  category_name: string | null;
  image_url: string | null;
  price_usd: number | null;
  average_score: number | null;
};

const CATEGORIES: { slug: string; label: string }[] = [
  { slug: "", label: "All" },
  { slug: "shampoo", label: "Shampoo" },
  { slug: "conditioner", label: "Conditioner" },
  { slug: "deep-conditioner", label: "Deep Conditioner" },
  { slug: "leave-in", label: "Leave-In" },
  { slug: "styler", label: "Styler" },
  { slug: "oil", label: "Oil" },
  { slug: "treatment", label: "Treatment" },
  { slug: "hair-mask", label: "Hair Mask" },
  { slug: "tool", label: "Tools" },
  { slug: "accessory", label: "Accessories" },
];

function ScoreDot({ score }: { score: number }) {
  const pct = Math.round(score);
  const color =
    pct >= 70 ? "bg-[#2d7a3d] text-[#2d7a3d]" : pct >= 40 ? "bg-[#c4831a] text-[#c4831a]" : "bg-[#b03030] text-[#b03030]";
  const [bg] = color.split(" ");
  return (
    <span className="inline-flex items-center gap-1">
      <span className={`h-1.5 w-1.5 rounded-full ${bg}`} />
      <span className={`font-mono text-[10px] font-bold ${color.split(" ")[1]}`}>{pct}</span>
    </span>
  );
}

type AddState = "idle" | "adding" | "added" | "error";

function ProductCard({
  product,
  userId,
  lookId,
}: {
  product: Product;
  userId: string | null;
  // Set when the person came from checkout ("Add something else"): the button
  // adds to that order instead of the shelf, and no sign-in is needed.
  lookId: string | null;
}) {
  const [imgErr, setImgErr] = useState(false);
  const [addState, setAddState] = useState<AddState>("idle");

  function addToOrder() {
    storeCart.add({
      product_id: product.id,
      product_name: product.name,
      product_type: "product",
      seller_type: "qoyl_seller",
      seller_url: "",
      affiliate_url: null,
      price_estimate: product.price_usd,
      compat_score: product.average_score,
      quantity: 1,
      status: "pending",
      image_url: product.image_url,
    });
    setAddState("added");
    setTimeout(() => setAddState("idle"), 1500);
  }

  async function addToShelf() {
    if (!userId) {
      window.location.href = "/auth";
      return;
    }
    if (addState === "adding" || addState === "added") return;
    setAddState("adding");
    try {
      const res = await fetch("/api/shelf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          user_id: userId,
          catalog_product_id: product.id,
          product_name: product.name,
          brand_name: product.brand ?? undefined,
          image_url: product.image_url ?? null,
          price_usd: product.price_usd ?? null,
        }),
      });
      if (!res.ok) throw new Error("Failed");
      setAddState("added");
    } catch {
      setAddState("error");
      setTimeout(() => setAddState("idle"), 2000);
    }
  }

  return (
    <div className="group flex flex-col border border-dark/10 bg-white">
      {/* Image */}
      <div className="relative aspect-square w-full overflow-hidden bg-[#f5f5f5]">
        {product.image_url && !imgErr ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={product.image_url}
            alt={product.name}
            className="h-full w-full object-contain p-3"
            onError={() => setImgErr(true)}
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center">
            <span className="font-mono text-[9px] text-dark/20">no image</span>
          </div>
        )}
        {product.category_name && (
          <span className="absolute left-2 top-2 border border-dark/10 bg-white px-1.5 py-0.5 font-mono text-[8px] uppercase tracking-wide text-dark/50">
            {product.category_name}
          </span>
        )}
      </div>

      {/* Info */}
      <div className="flex flex-1 flex-col gap-1 p-3">
        {product.brand && (
          <p className="font-mono text-[10px] uppercase tracking-wide text-dark/40">{product.brand}</p>
        )}
        <p className="font-sans text-[13px] font-medium leading-tight text-dark line-clamp-2">{product.name}</p>

        <div className="mt-auto flex items-center justify-between pt-2">
          <div className="flex items-center gap-2">
            {product.average_score != null && <ScoreDot score={product.average_score} />}
            {product.price_usd != null && (
              <span className="font-mono text-[11px] text-dark/60">${product.price_usd.toFixed(2)}</span>
            )}
          </div>
        </div>

        {/* Add to shelf, or to the open order */}
        <button
          type="button"
          onClick={lookId ? addToOrder : addToShelf}
          disabled={!lookId && (addState === "adding" || addState === "added")}
          className={`mt-2 w-full py-2 font-mono text-[10px] lowercase transition-colors ${
            addState === "added"
              ? "bg-dark/10 text-dark/40 cursor-default"
              : addState === "error"
              ? "bg-red/10 text-red border border-red/20"
              : "bg-dark text-cream hover:bg-bronze2"
          }`}
        >
          {lookId
            ? addState === "added"
              ? "added to your order ✓"
              : "add to order"
            : addState === "adding"
            ? "adding…"
            : addState === "added"
            ? "on your shelf ✓"
            : addState === "error"
            ? "try again"
            : userId
            ? "add to shelf"
            : "sign in to add"}
        </button>
      </div>
    </div>
  );
}

export default function StorePage() {
  const { user } = useAuth();
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(false);
  const [category, setCategory] = useState("");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [hasMore, setHasMore] = useState(true);
  const [offset, setOffset] = useState(0);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ?look=<id> means the person is adding extras to a Style Match order.
  const [lookId, setLookId] = useState<string | null>(null);
  useEffect(() => {
    setLookId(new URLSearchParams(window.location.search).get("look"));
  }, []);

  const LIMIT = 48;

  // Debounce search input
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => setDebouncedSearch(search), 350);
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
  }, [search]);

  const fetchProducts = useCallback(async (cat: string, q: string, currentOffset: number, append: boolean) => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        limit: String(LIMIT),
        offset: String(currentOffset),
      });
      if (cat) params.set("category", cat);
      if (q) params.set("q", q);

      const res = await fetch(`/api/store/products?${params}`);
      if (!res.ok) throw new Error("Failed to load products");
      const data = await res.json();
      const incoming: Product[] = data.products ?? [];

      setProducts((prev) => append ? [...prev, ...incoming] : incoming);
      setHasMore(incoming.length === LIMIT);
    } catch {
      // fail silently — empty state handles it
    }
    setLoading(false);
  }, []);

  // Reset + refetch when filter/search changes
  useEffect(() => {
    setOffset(0);
    fetchProducts(category, debouncedSearch, 0, false);
  }, [category, debouncedSearch, fetchProducts]);

  function loadMore() {
    const nextOffset = offset + LIMIT;
    setOffset(nextOffset);
    fetchProducts(category, debouncedSearch, nextOffset, true);
  }

  return (
    <div className="min-h-screen bg-[#f5f5f5] font-sans text-dark">

      {/* Header */}
      <div className="border-b border-dark/10 bg-white px-6 py-8 sm:py-10">
        <div className="mx-auto max-w-5xl">
          <h1 className="font-serif text-3xl font-bold lowercase text-dark sm:text-4xl">
            {lookId ? "add to your order" : "add to your shelf"}
          </h1>
          <p className="mt-2 font-mono text-[11px] text-dark/50">
            {lookId
              ? "anything you add ships with your style match"
              : "search the catalog · add products to your shelf · qoyl fulfills"}
          </p>
        </div>
      </div>

      {/* Filters */}
      <div className="sticky top-0 z-10 border-b border-dark/10 bg-white">
        <div className="mx-auto max-w-5xl px-4">
          {/* Search */}
          <div className="flex items-center gap-3 border-b border-dark/10 py-3">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} className="shrink-0 text-dark/40">
              <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
            </svg>
            <input
              type="text"
              placeholder="Search products…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="flex-1 bg-transparent font-sans text-sm text-dark placeholder:text-dark/30 focus:outline-none"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="font-mono text-[10px] text-dark/40 hover:text-dark"
              >
                clear
              </button>
            )}
          </div>

          {/* Category pills */}
          <div className="flex gap-2 overflow-x-auto py-2.5 scrollbar-none">
            {CATEGORIES.map((cat) => (
              <button
                key={cat.slug}
                type="button"
                onClick={() => setCategory(cat.slug)}
                className={`shrink-0 border px-3 py-1 font-sans text-[11px] transition-colors ${
                  category === cat.slug
                    ? "border-dark bg-dark text-cream"
                    : "border-dark/20 bg-white text-dark/60 hover:border-dark/40 hover:text-dark"
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Product grid */}
      <div className="mx-auto max-w-5xl px-4 py-6">
        {loading && products.length === 0 && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
            {Array.from({ length: 12 }).map((_, i) => (
              <div key={i} className="animate-pulse border border-dark/10 bg-white">
                <div className="aspect-square bg-[#f0f0f0]" />
                <div className="p-3 space-y-2">
                  <div className="h-2 w-16 rounded bg-[#e8e8e8]" />
                  <div className="h-3 w-full rounded bg-[#e8e8e8]" />
                  <div className="h-3 w-3/4 rounded bg-[#e8e8e8]" />
                </div>
              </div>
            ))}
          </div>
        )}

        {!loading && products.length === 0 && (
          <div className="py-20 text-center">
            <p className="font-sans text-sm text-dark/40">
              {search || category ? "No products match your filters." : "No products yet."}
            </p>
            {(search || category) && (
              <button
                type="button"
                onClick={() => { setSearch(""); setCategory(""); }}
                className="mt-3 font-mono text-[11px] text-dark/50 underline underline-offset-2 hover:text-dark"
              >
                clear filters
              </button>
            )}
          </div>
        )}

        {products.length > 0 && (
          <>
            <div className="mb-4 flex items-center justify-between">
              <p className="font-mono text-[10px] text-dark/40">
                {products.length} product{products.length !== 1 ? "s" : ""}
                {category ? ` · ${CATEGORIES.find((c) => c.slug === category)?.label ?? category}` : ""}
                {search ? ` · "${search}"` : ""}
              </p>
              <p className="font-mono text-[9px] text-dark/30">sorted by qoyl score</p>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
              {products.map((p) => (
                <ProductCard key={p.id} product={p} userId={user?.id ?? null} lookId={lookId} />
              ))}
            </div>

            {hasMore && (
              <div className="mt-8 flex justify-center">
                <button
                  type="button"
                  onClick={loadMore}
                  disabled={loading}
                  className="border border-dark/30 px-6 py-2.5 font-mono text-[11px] text-dark/60 transition-colors hover:border-dark hover:text-dark disabled:opacity-40"
                >
                  {loading ? "loading…" : "load more"}
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {lookId && (
        <div className="pointer-events-none fixed inset-x-0 bottom-[76px] z-[90] flex justify-center px-4 sm:bottom-6">
          <a
            href={`/store/checkout?look=${encodeURIComponent(lookId)}`}
            className="pointer-events-auto bg-dark px-6 py-3 font-sans text-sm font-semibold text-cream shadow-lg transition-colors hover:bg-bronze2"
          >
            Back to your order
          </a>
        </div>
      )}
    </div>
  );
}
