// Delivery email (transactional). Copy is DRAFT, loaded with the rest of
// the booth copy. No marketing content: any updates opt-in is separate and
// unticked by default (brief §7.10). Every email still has an opt-out line.

import copy from "@/content/booth/copy.v0-DRAFT.json";
import type { BoothEmail } from "./providers";

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function deliveryEmail(opts: {
  sessionId: string;
  to: string;
  styleName: string | null;
  claimUrl: string;
  pendingClaim: boolean;
  siteUrl: string;
}): BoothEmail {
  const look = opts.styleName ? copy.strip.match.replace("{style}", opts.styleName) : "";
  const action = opts.pendingClaim
    ? "Open your strip and add it to your Qoyl account"
    : "Open your strip and your Style Match";
  const unsubscribe = `mailto:hey@qoyl.live?subject=${encodeURIComponent("Stop booth emails")}`;
  const text = [
    "Your Qoyl photo strip is ready.",
    look,
    "",
    `${action}: ${opts.claimUrl}`,
    "",
    "Your digital strip and full-size photos are on that page. The link is just for you, so please don't share it.",
    "Want your photos deleted? Email hey@qoyl.live.",
    "",
    copy.disclosure.cart,
    "",
    `You're getting this because you used the Qoyl photo booth. Don't want emails like this? ${unsubscribe}`,
  ]
    .filter((l) => l !== undefined)
    .join("\n");

  const html = `<!doctype html><html><body style="margin:0;background:#ffffff;font-family:Helvetica,Arial,sans-serif;color:#0a0a0a">
<div style="max-width:520px;margin:0 auto;padding:32px 24px">
  <p style="font-size:24px;font-weight:700;margin:0 0 4px">qoyl</p>
  <h1 style="font-size:22px;margin:24px 0 8px">Your photo strip is ready.</h1>
  ${look ? `<p style="font-size:16px;margin:0 0 24px">${esc(look)}</p>` : ""}
  <p style="margin:0 0 24px"><a href="${esc(opts.claimUrl)}" style="display:inline-block;background:#0a0a0a;color:#ffffff;text-decoration:none;padding:14px 22px;border-radius:999px;font-weight:600">${esc(action)}</a></p>
  <p style="font-size:14px;line-height:1.5;color:#444">Your digital strip and full-size photos are on that page. The link is just for you, so please don't share it.</p>
  <p style="font-size:14px;line-height:1.5;color:#444">Want your photos deleted? Email <a href="mailto:hey@qoyl.live" style="color:#0a0a0a">hey@qoyl.live</a>.</p>
  <p style="font-size:12px;line-height:1.5;color:#888;margin-top:32px">${esc(copy.disclosure.cart)}</p>
  <p style="font-size:12px;line-height:1.5;color:#888">You're getting this because you used the Qoyl photo booth. <a href="${unsubscribe}" style="color:#888">Don't want emails like this?</a></p>
</div></body></html>`;

  return {
    sessionId: opts.sessionId,
    to: opts.to,
    subject: "Your Qoyl photo strip",
    html,
    text,
    kind: "delivery",
  };
}
