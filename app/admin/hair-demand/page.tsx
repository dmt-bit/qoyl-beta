"use client";

import { useEffect, useState } from "react";

type Count = { label: string; count: number; packs?: number };
type Report = {
  window_days: number;
  generated_at: string;
  totals: {
    looks_with_hair: number;
    last_7_days: number;
    last_30_days: number;
    looks_shared_or_bought: number;
    looks_with_real_seller_hair: number;
    looks_with_sample_hair: number;
    packs_needed: number;
    avg_packs_per_look: number | null;
    avg_hair_spend_per_look_usd: number | null;
    paid_orders_with_hair: number;
    seller_listings_shown: number;
    seller_listing_clicks: number;
  };
  top_styles: Count[];
  hair_material: Count[];
  lengths: Count[];
  matched_colors: Count[];
};

const usd = (n: number | null) => (n == null ? "not enough data" : `$${n.toFixed(2)}`);

export default function HairDemandPage() {
  const [password, setPassword] = useState("");
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function load(pw: string): Promise<boolean> {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/hair-demand", { headers: { "x-admin-password": pw } });
      if (res.status === 401) {
        setError("Incorrect password.");
        return false;
      }
      if (!res.ok) {
        setError("Could not load the report. Try again.");
        return false;
      }
      setReport(await res.json());
      sessionStorage.setItem("admin_password", pw);
      return true;
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const stored = sessionStorage.getItem("admin_password");
    if (stored) {
      setPassword(stored);
      load(stored).then((ok) => {
        if (!ok) sessionStorage.removeItem("admin_password");
      });
    }
  }, []);

  if (!report) {
    return (
      <main style={{ maxWidth: 420, margin: "80px auto", padding: "0 20px", fontFamily: "system-ui, sans-serif" }}>
        <h1 style={{ fontSize: 22, margin: 0 }}>Hair demand report</h1>
        <p style={{ color: "#666", fontSize: 14 }}>Real Style Match demand for hair sellers. Enter the admin password.</p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            load(password);
          }}
        >
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Admin password"
            style={{ width: "100%", padding: 10, fontSize: 14, border: "1px solid #ccc", borderRadius: 6 }}
          />
          <button
            type="submit"
            disabled={loading || !password}
            style={{ marginTop: 10, padding: "10px 16px", border: "none", borderRadius: 6, background: "#1a1510", color: "white", fontSize: 14 }}
          >
            {loading ? "Loading..." : "Open report"}
          </button>
          {error && <p style={{ color: "#c0392b", fontSize: 13 }}>{error}</p>}
        </form>
      </main>
    );
  }

  const t = report.totals;
  const ctr = t.seller_listings_shown > 0 ? `${Math.round((t.seller_listing_clicks / t.seller_listings_shown) * 100)}%` : "no listings shown yet";

  return (
    <main style={{ maxWidth: 860, margin: "0 auto", padding: "32px 20px 80px", fontFamily: "system-ui, sans-serif", color: "#1a1510" }}>
      <style>{`@media print { .no-print { display: none } }`}</style>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, flexWrap: "wrap" }}>
        <h1 style={{ fontSize: 26, margin: 0 }}>Hair demand on Qoyl</h1>
        <button className="no-print" onClick={() => window.print()} style={{ padding: "8px 14px", border: "1px solid #1a1510", background: "white", borderRadius: 6, fontSize: 13 }}>
          Print or save as PDF
        </button>
      </div>
      <p style={{ color: "#666", fontSize: 13, marginTop: 6 }}>
        Real Style Match looks from the last {report.window_days} days. Demo walkthroughs and sample hair orders are not counted. Generated{" "}
        {new Date(report.generated_at).toLocaleString("en-US")}.
      </p>

      <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12, marginTop: 20 }}>
        <Stat label="Looks that need hair" value={t.looks_with_hair} sub={`${t.last_7_days} this week, ${t.last_30_days} this month`} />
        <Stat label="Packs of hair needed" value={t.packs_needed} sub={t.avg_packs_per_look != null ? `${t.avg_packs_per_look} per look` : undefined} />
        <Stat label="Avg hair spend per look" value={usd(t.avg_hair_spend_per_look_usd)} />
        <Stat label="Paid orders with hair" value={t.paid_orders_with_hair} />
        <Stat label="Looks shared or bought" value={t.looks_shared_or_bought} />
        <Stat label="Seller listings shown" value={t.seller_listings_shown} sub={`${t.seller_listing_clicks} clicks (${ctr})`} />
      </section>
      <p style={{ fontSize: 12, color: "#888", marginTop: 8 }}>
        {t.looks_with_real_seller_hair} looks were matched to a real seller listing; {t.looks_with_sample_hair} used sample hair because no seller matched yet.
      </p>

      <Table title="Styles people want hair for" rows={report.top_styles} extra="packs" />
      <Table title="Hair type chosen" rows={report.hair_material} />
      <Table title="Length" rows={report.lengths} />
      <Table title="Colors matched" rows={report.matched_colors} />
    </main>
  );
}

function Stat({ label, value, sub }: { label: string; value: number | string; sub?: string }) {
  return (
    <div style={{ border: "1px solid #e5ded4", borderRadius: 10, padding: "14px 16px", background: "#fdfbf8" }}>
      <div style={{ fontSize: 11, color: "#7a6e65", textTransform: "uppercase", letterSpacing: "0.06em" }}>{label}</div>
      <div style={{ fontSize: 26, marginTop: 4 }}>{value}</div>
      {sub && <div style={{ fontSize: 12, color: "#888", marginTop: 2 }}>{sub}</div>}
    </div>
  );
}

function Table({ title, rows, extra }: { title: string; rows: Count[]; extra?: "packs" }) {
  return (
    <section style={{ marginTop: 28 }}>
      <h2 style={{ fontSize: 16, margin: "0 0 8px" }}>{title}</h2>
      {rows.length === 0 ? (
        <p style={{ fontSize: 13, color: "#888" }}>No data yet.</p>
      ) : (
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label} style={{ borderTop: "1px solid #eee" }}>
                <td style={{ padding: "7px 0" }}>{r.label}</td>
                <td style={{ padding: "7px 0", textAlign: "right" }}>{r.count} {r.count === 1 ? "look" : "looks"}</td>
                {extra === "packs" && <td style={{ padding: "7px 0", textAlign: "right", color: "#7a6e65" }}>{r.packs ?? 0} packs</td>}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
