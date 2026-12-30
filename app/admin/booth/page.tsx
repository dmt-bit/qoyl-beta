"use client";

import { useEffect, useState } from "react";

type Count = { label: string; count: number };
type Report = {
  generated_at: string;
  event: string | null;
  events: { slug: string; name: string }[];
  totals: {
    sessions: number;
    people: number;
    paid_sessions: number;
    with_style: number;
    no_style: number;
    scanned: number;
    signed_in: number;
    carts: number;
    carts_shared_or_bought: number;
  };
  party_sizes: Count[];
  top_looks: Count[];
  top_colors: Count[];
  tryon_status: Count[];
};

const pct = (n: number, d: number) => (d > 0 ? `${Math.round((n / d) * 100)}%` : "no data yet");

export default function BoothAdminPage() {
  const [password, setPassword] = useState("");
  const [event, setEvent] = useState("");
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function load(pw: string, slug: string): Promise<boolean> {
    setLoading(true);
    setError(null);
    try {
      const qs = slug ? `?event=${encodeURIComponent(slug)}` : "";
      const res = await fetch(`/api/admin/booth${qs}`, { headers: { "x-admin-password": pw } });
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
      load(stored, "").then((ok) => {
        if (!ok) sessionStorage.removeItem("admin_password");
      });
    }
  }, []);

  if (!report) {
    return (
      <main style={{ maxWidth: 420, margin: "80px auto", padding: "0 20px", fontFamily: "system-ui, sans-serif" }}>
        <h1 style={{ fontSize: 22, margin: 0 }}>Photobooth report</h1>
        <p style={{ color: "#666", fontSize: 14 }}>Enter the admin password.</p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            load(password, "");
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
  return (
    <main style={{ maxWidth: 860, margin: "0 auto", padding: "32px 20px 80px", fontFamily: "system-ui, sans-serif", color: "#1a1510" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, flexWrap: "wrap" }}>
        <h1 style={{ fontSize: 26, margin: 0 }}>Photobooth</h1>
        <select
          value={event}
          onChange={(e) => {
            setEvent(e.target.value);
            load(password, e.target.value);
          }}
          style={{ padding: 8, fontSize: 14, borderRadius: 6, border: "1px solid #ccc" }}
        >
          <option value="">All events</option>
          {report.events.map((ev) => (
            <option key={ev.slug} value={ev.slug}>
              {ev.name}
            </option>
          ))}
        </select>
      </div>
      <p style={{ color: "#666", fontSize: 13, marginTop: 6 }}>
        Counts of real sessions and people. Generated {new Date(report.generated_at).toLocaleString("en-US")}.
      </p>

      <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12, marginTop: 20 }}>
        <Stat label="Groups" value={t.sessions} sub={`${t.paid_sessions} paid`} />
        <Stat label="People" value={t.people} sub={`${t.with_style} with a look, ${t.no_style} photos only`} />
        <Stat label="Scanned their strip" value={t.scanned} sub={pct(t.scanned, t.people)} />
        <Stat label="Signed in" value={t.signed_in} sub={pct(t.signed_in, t.people)} />
        <Stat label="Carts made" value={t.carts} sub={`${t.carts_shared_or_bought} shared or bought`} />
      </section>

      <Table title="Group size" rows={report.party_sizes} />
      <Table title="Looks picked" rows={report.top_looks} />
      <Table title="Colors picked" rows={report.top_colors} />
      <Table title="Try-on results" rows={report.tryon_status} />
    </main>
  );
}

function Stat({ label, value, sub }: { label: string; value: number | string; sub?: string }) {
  return (
    <div style={{ border: "1px solid #e5ded4", borderRadius: 10, padding: "14px 16px", background: "#fdfbf8" }}>
      <div style={{ fontSize: 12, color: "#7a6e65" }}>{label}</div>
      <div style={{ fontSize: 26, marginTop: 4 }}>{value}</div>
      {sub && <div style={{ fontSize: 12, color: "#7a6e65", marginTop: 2 }}>{sub}</div>}
    </div>
  );
}

function Table({ title, rows }: { title: string; rows: Count[] }) {
  return (
    <section style={{ marginTop: 28 }}>
      <h2 style={{ fontSize: 16, margin: "0 0 8px" }}>{title}</h2>
      {rows.length === 0 ? (
        <p style={{ fontSize: 13, color: "#888" }}>Nothing yet.</p>
      ) : (
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label} style={{ borderTop: "1px solid #eee" }}>
                <td style={{ padding: "6px 0" }}>{r.label}</td>
                <td style={{ padding: "6px 0", textAlign: "right" }}>{r.count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
