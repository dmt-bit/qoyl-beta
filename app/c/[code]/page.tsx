"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { supabase } from "@/lib/supabase";

// The page a photobooth strip's QR opens: qoyl.live/c/<code>.
// 1. Count the scan and say what this strip is.
// 2. Ask for an email (the same instant sign-in the site uses).
// 3. Once signed in, link the look to the account and open its cart.

type Scan = {
  kind: "photos" | "look";
  look_name: string | null;
  color_label: string | null;
  claimed: boolean;
};

export default function BoothCodePage() {
  return (
    <Suspense fallback={null}>
      <BoothCodeContent />
    </Suspense>
  );
}

function BoothCodeContent() {
  const params = useParams<{ code: string }>();
  const code = String(params?.code ?? "");
  const router = useRouter();
  const { user, loading } = useAuth();

  const [scan, setScan] = useState<Scan | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [claiming, setClaiming] = useState(false);

  useEffect(() => {
    let cancelled = false;
    // Count the scan once per phone: coming back after sign-in does not count again.
    const key = `booth-scanned-${code}`;
    let seen = false;
    try {
      seen = sessionStorage.getItem(key) === "1";
      sessionStorage.setItem(key, "1");
    } catch {
      // Storage can be blocked; counting twice is harmless.
    }
    fetch("/api/booth/scan", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, count: !seen }),
    })
      .then(async (res) => {
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok) setScanError(data.error ?? "We could not find that strip.");
        else setScan(data);
      })
      .catch(() => !cancelled && setScanError("Something went wrong. Please try again."));
    return () => {
      cancelled = true;
    };
  }, [code]);

  const claim = useCallback(async () => {
    setClaiming(true);
    setError(null);
    try {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) {
        setClaiming(false);
        return;
      }
      const res = await fetch("/api/booth/claim", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ code }),
      });
      const body = await res.json();
      if (!res.ok) {
        setError(body.error ?? "Something went wrong. Please try again.");
        setClaiming(false);
        return;
      }
      if (body.kind === "cart" && body.cart_id) router.replace(`/cart/${body.cart_id}`);
      else router.replace("/");
    } catch {
      setError("Something went wrong. Please try again.");
      setClaiming(false);
    }
  }, [code, router]);

  // Signed in (now or already) and the strip is valid: link it.
  useEffect(() => {
    if (loading || !user || !scan || claiming) return;
    claim();
    // claim is stable for a given code; run once when the pieces are ready.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, user, scan]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/admin-signin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, redirectTo: `/c/${code}` }),
      });
      const data = await res.json();
      if (!res.ok || !data.confirmUrl) {
        setError(data.error ?? "Something went wrong. Please try again.");
        setSubmitting(false);
        return;
      }
      window.location.href = data.confirmUrl;
    } catch {
      setError("Something went wrong. Please try again.");
      setSubmitting(false);
    }
  }

  const isLook = scan?.kind === "look";
  const lookLine = isLook
    ? scan?.color_label
      ? `${scan.look_name} in ${scan.color_label}`
      : scan?.look_name
    : null;

  return (
    <main className="min-h-screen bg-white px-4 py-10 font-sans text-dark sm:px-6">
      <div className="mx-auto max-w-sm">
        {scanError ? (
          <>
            <h1 className="font-serif text-3xl font-semibold">We could not find that strip</h1>
            <p className="mt-2 text-sm text-dark/70">{scanError}</p>
            <Link href="/" className="mt-6 inline-block text-sm underline">
              Go to qoyl.live
            </Link>
          </>
        ) : !scan ? (
          <p className="text-sm text-dark/70">Opening your strip...</p>
        ) : (
          <>
            <h1 className="font-serif text-3xl font-semibold sm:text-4xl">
              {isLook ? "Your look is ready" : "Thanks for stopping by"}
            </h1>
            {lookLine && <p className="mt-2 text-base font-medium">{lookLine}</p>}
            <p className="mt-2 text-sm text-dark/70">
              {isLook
                ? "Enter your email to see the hair and products to get this look."
                : "Enter your email to save your photo strip link and see what else Qoyl can do for your hair."}
            </p>

            {claiming || (user && !error) ? (
              <p className="mt-6 text-sm text-dark/70">Getting your look ready...</p>
            ) : user && error ? (
              <>
                <p className="mt-6 text-sm text-red-600">{error}</p>
                <button
                  type="button"
                  onClick={claim}
                  className="mt-3 w-full bg-dark px-4 py-3 text-sm font-medium text-white"
                >
                  Try again
                </button>
              </>
            ) : (
              <form onSubmit={handleSubmit} className="mt-6 space-y-3">
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@email.com"
                  className="w-full border border-dark/20 px-3 py-3 text-base outline-none focus:border-dark"
                />
                {error && <p className="text-sm text-red-600">{error}</p>}
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full bg-dark px-4 py-3 text-sm font-medium text-white disabled:opacity-60"
                >
                  {submitting ? "One moment..." : isLook ? "Show my look" : "Continue"}
                </button>
              </form>
            )}
          </>
        )}
      </div>
    </main>
  );
}
