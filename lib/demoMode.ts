// Demo mode: a labeled walkthrough of the whole photo-to-checkout flow for
// hair seller partners. Nothing in it is a real sale: no Stripe session, no
// order row, no charge. The flag lives in the URL (?demo=1) and is remembered
// for the tab so it survives moving between Style Match and checkout.

const KEY = "qoyl_demo_mode";
const ORDER_KEY = "qoyl_demo_order";

export type DemoOrderSummary = {
  items: { name: string; quantity: number; price: number | null; is_sample: boolean; type: string }[];
  subtotal: number;
  fee: number;
  total: number;
  placed_at: string;
};

export function isDemoMode(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const q = new URLSearchParams(window.location.search).get("demo");
    if (q === "1") {
      window.sessionStorage.setItem(KEY, "1");
      return true;
    }
    if (q === "0") {
      window.sessionStorage.removeItem(KEY);
      return false;
    }
    return window.sessionStorage.getItem(KEY) === "1";
  } catch {
    return new URLSearchParams(window.location.search).get("demo") === "1";
  }
}

export function saveDemoOrder(order: DemoOrderSummary) {
  try {
    window.sessionStorage.setItem(ORDER_KEY, JSON.stringify(order));
  } catch {
    // The confirmation page still renders without the summary.
  }
}

export function readDemoOrder(): DemoOrderSummary | null {
  try {
    const raw = window.sessionStorage.getItem(ORDER_KEY);
    return raw ? (JSON.parse(raw) as DemoOrderSummary) : null;
  } catch {
    return null;
  }
}

export function leaveDemoMode() {
  try {
    window.sessionStorage.removeItem(KEY);
    window.sessionStorage.removeItem(ORDER_KEY);
  } catch {
    // nothing to clear
  }
}
