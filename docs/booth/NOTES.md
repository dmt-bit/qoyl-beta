# Style Match Photo Booth: build notes

Branch: `booth-phase1`. Nothing here is deployed. No real emails, charges or production data.
Last updated: Dec 20, 2026.

## 1. Repo check against brief §2 (commit 8122d0d, Dec 11)

| Brief says | Repo shows | Status |
|---|---|---|
| Next.js App Router, Supabase, Stripe, Resend, fal.ai | Next 14.2.35, supabase-js 2.108, stripe 22, resend 6, @fal-ai/client 1.11. `qrcode` is already a dependency (useful for the strip QR). | Confirmed |
| Hard gate: "Create your free profile to use Style Match" | `app/style-match/page.tsx:529` | Confirmed |
| Sign-in is email-only and "appears to send an emailed confirmation link" | **Wrong, and it's a security hole.** `app/api/auth/admin-signin/route.ts` uses the service-role key to generate a magic-link token and returns the verify URL straight to the browser. No email is sent. Anyone who types any email gets signed in as that person. | **Correct the brief. Fix before the booth ships (see §4).** |
| Anonymous sign-in unused | No `signInAnonymously` in app code | Confirmed |
| `persistSession: true`, `hair_profile_id` in localStorage, "Start over" doesn't sign out | `lib/supabase.ts:8`; localStorage in `lib/auth-context.tsx`, `app/profile`, `app/search`, `lib/compatibility.ts` | Confirmed |
| Try-on sends selfie as base64 to the server | Yes. The server then uploads it to **fal's CDN (`fal-cdn-v3`) as a public URL** and Qoyl never deletes it. Retention is whatever fal's default is. The reference look photo (not the selfie) goes to Claude Haiku for a hair description. | Confirmed; retention is a BIPA item |
| Analyze shrinks photo to 800px | `resizeImageToBase64(imageFile, 800)` at `app/style-match/page.tsx:1087` | Confirmed |
| `/sw.js` push-only | No fetch handler | Confirmed |
| Browse strip pulls 40 full-size images | `/api/visual-library/browse` defaults to `limit 40` and returns `image_url` unchanged | Confirmed in code; byte size not measured |
| "AI" appears in 3 Style Match labels | **5 places:** `components/TryOnModal.tsx:105` and `:190`, `app/style-match/page.tsx:459` (video guide) and `:2533`, `components/VisualBrowseStrip.tsx:252`. Also on `/ai`, `/for-brands`, `/for-stylists` and the footer (B2B and case-study pages, outside booth scope). | Correct the count |
| `GET /api/style-cart/test` returns 500 | There's no `test` route. The request falls through to `/api/style-cart/[id]` with id `"test"`. Only a bug if something calls it. | Low priority |
| Cart links `/cart/<id>` work signed out | `/api/style-cart/[id]` is public, no auth | Confirmed in code |
| Checkout says "Sign in to pay" when signed out | `app/store/checkout/page.tsx:492` | Confirmed |
| Not in the brief | An `events` table already exists (admin at `/admin/events`, public `/events`), plus a paid `/events/find-your-style` consult page. `child_profiles` exists for family profiles. | Reuse both |

## 2. Proposed architecture

**Placement (recommended):** a `/booth` route group inside qoyl-beta with its own layout (no site nav, fullscreen). It reuses `styles`, `visual_library`, `hair_profiles` and the Style Match code, and leaves the public `/style-match` gate untouched. Pending Daily's answer (open decision 10).

**The kiosk never holds a guest login.**
- The booth page uses no Supabase auth client at all. It talks only to `/api/booth/*`.
- The kiosk itself is paired once with the staff PIN, which sets an HttpOnly kiosk cookie (kiosk identity, never a guest).
- Guests are linked to profiles server-side by email, as the brief says.
- **If the email already belongs to an account, booth data is held as "pending" and attached only after the guest clicks the claim link in their email.** Otherwise anyone who types someone else's email at the booth puts photos into a stranger's profile.

**State machine** (`lib/booth/machine.ts`, a pure reducer with tests):
`attract → email → consent → intake → style → pay → capture → compose → output → reset`. Preview is skipped in Phase 1. Inactivity timeout, "Start over" and "Done" all go to `reset`.

**Reset/wipe:** stop camera tracks, zero canvases, clear localStorage, sessionStorage and guest cookies, delete guest IndexedDB stores (the offline queue stays), then `location.replace("/booth")`. The hard reload is what guarantees no DOM or memory survives.

**Server endpoints** (all take an `Idempotency-Key`): `POST /api/booth/session`, `/consent`, `/intake`, `/capture-upload`, `/compose`, `/deliver`, `/reset`, `/staff/*`, plus `/api/booth/payments/webhook`. Async jobs (email, Style Match) go in a `booth_jobs` table drained by a cron route, so offline sync and retries reuse the same path.

**Swappable providers** (`lib/booth/providers/`):
| Interface | Phase 1 default | Notes |
|---|---|---|
| `PaymentProvider` | `FreeProvider` plus a `StripeTestProvider` (test keys only) | Square vs Stripe is open |
| `TryOnProvider` | `ReferenceCardProvider` (puts the look card on the strip) | Phase 2: wraps the fal flow, but with deletion after use |
| `PrinterAdapter` | `BrowserPrintAdapter` (`window.print` with `@page` size from config) | Real printer driver once hardware is chosen |
| `EmailProvider` | `OutboxEmailProvider`: writes to a `booth_outbox` table, sends nothing | Resend only when `BOOTH_SEND_EMAILS` is on |
| `StorageProvider` | Supabase private bucket `booth-media`, signed URLs, `delete_after` | |

**Tables:** as in the brief (`booth_sessions`, `booth_consents`, `booth_media`, `booth_events`, `booth_payments`, `style_match_jobs`), plus `booth_jobs` and `booth_outbox`. `booth_events.event_id` references the existing `events` table. RLS on all of them with no public policies, so only the server (service role) touches them. Emails and consent data never go to `ml_events` or analytics.

**Strip:** composed on a canvas at configurable size and DPI, with a swappable frame template (JSON plus SVG), the QR from the existing `qrcode` package, and the "My match: [style name]" line. The QR points to a single-use, expiring claim URL, so it opens only that guest's result.

**Offline:** a separate `/booth-sw.js` scoped to `/booth` (doesn't touch the site's `sw.js`) precaches the booth shell and 600px images. Sessions queue in IndexedDB, encrypted with AES-GCM using a non-extractable key, and expire after `[PLACEHOLDER]` hours. They sync through the same idempotent endpoints, so each one is sent exactly once.

**Copy and content:** every guest-facing string lives in `content/booth/*.v0-DRAFT.json`. A `copy:lint` script fails the build on "AI", "algorithm", "ML" and the medical-claim terms in those files and in `app/booth`.

**Feature flags** (all off by default): `BOOTH_ENABLED`, `BOOTH_PHOTO_TO_STYLE_MATCH` (consent a2), `BOOTH_SEND_EMAILS`, `BOOTH_PAYMENTS_LIVE`, `BOOTH_OFFLINE_SW`.

## 3. Phase 1 task breakdown

1. Migrations for the booth tables, RLS and the private bucket (SQL shown to Daily before running anywhere).
2. Providers and flags, with stub implementations.
3. Kiosk shell: fullscreen layout, state machine, on-screen keyboard, inactivity timer, reset/wipe.
4. Email step, consent gate from versioned content, minor/guardian path, under-13 block.
5. Picture-card hair intake (3 to 4 taps) and server-side profile create/link with a pending claim.
6. Style picker (filtered by hair type, 600px images) and the reference look card.
7. Payment step (free bypass plus Stripe test mode), charged once per session.
8. Camera capture: device selection, countdown, 4 cuts, retake policy, disconnect handling.
9. Strip composer, frame templates, QR, print layout and `BrowserPrintAdapter`.
10. Delivery: outbox email (dry run), claim link, async Style Match job (only if a2 is on and flagged).
11. Staff panel behind the PIN.
12. Offline service worker and encrypted queue.
13. Copy lint, the 5 "AI" fixes, and acceptance tests (§8 of the brief) as Playwright plus unit tests.

## 4. Blocked / needs Daily

- **admin-signin hole** (not booth-specific, but the booth's email linking can't safely build on it).
- **A dev Supabase project's keys.** Production is paused and this workspace has no `.env`. Without dev keys, everything is built and unit-tested against mocks, and the flow is clicked through with stubbed APIs.
- Open decisions 1 to 11 in the brief.

## 5. Placeholders still open

Inactivity timeout seconds · shots per strip (default 4) · retake count (default 1) · strip size/DPI · printer model · kiosk hardware · payment provider · try-on provider and retention · media retention period · deletion SLA days · offline queue expiry hours · host/event name · frame designs · final consent text (lawyer) · BIPA review · COPPA policy · who pays the 10% fee · price (default $5) · codebase placement.
