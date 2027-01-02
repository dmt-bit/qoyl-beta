# Style Match Photo Booth: build notes

Branch: `booth-phase1`. Nothing here is deployed. No real emails, charges or production data.
Last updated: Jan 1, 2027 (street mode added).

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

## 4. Decisions so far (Daily, Dec 20)

- Booth lives at `/booth` inside qoyl-beta.
- An email that already has an account is attached only after the guest clicks the emailed link.
- Daily will provide dev Supabase keys.
- The `admin-signin` fix waits until after the booth (it's still open, see §1).

## 5. Built so far

| Piece | Where | Status |
|---|---|---|
| Flags and config (all off by default) | `lib/booth/config.ts` | Done |
| DRAFT copy and consent text, versioned | `content/booth/*.v0-DRAFT.json` | Done, needs Daily + lawyer |
| State machine + 10 unit tests | `lib/booth/machine.ts`, `npm run booth:test` | Done |
| Providers: simulated card reader, reference-card try-on, outbox email (Resend behind flag) | `lib/booth/providers.ts` | Done |
| Store: in-memory (dev) and Supabase | `lib/booth/store.ts` | Memory tested; Supabase written, untested until dev keys |
| Migration (not run) | `supabase/migrations/20261220_booth.sql` | Ready for review |
| API: config, kiosk pairing, session(+consent), intake, styles, style, pay, capture-upload, compose, deliver, reset, staff, claim | `app/api/booth/*` | Done |
| Kiosk UI: attract, email + on-screen keyboard, consent + guardian + under-13 block, 3-tap intake, style grid, pay, 4-cut camera with retakes, strip + QR, print, output, staff panel | `app/booth/*` | Done |
| Guest result page (QR = view only; email link can claim) | `app/booth/r/[token]` | Done |
| Site chrome off on /booth (no nav, no auth provider, no site SW) | `components/SiteChrome.tsx` | Done |
| 5 "AI" labels fixed; copy lint | `npm run copy:lint` | Done |

**Checks run (mock store, Chrome with a fake camera):** 24 guest-flow checks and 26 server-rule checks, all passing. They cover: no camera before consent, decline stores nothing, minors get no social option and need a guardian, under-13 is blocked, repeated pay taps charge once, one email per session, the QR link can't claim an account, signed media URLs, delete-by-session purges everything, and back-to-back guests leave no local trace.

Design changes from the brief (all small):
- The session is created when consent is given, not at the email step, so "decline stores nothing" holds.
- `/compose` creates the QR link before the strip is drawn. The strip itself is composed on the kiosk and uploaded via `/capture-upload` (kind `strip`).
- Two link types: the QR "view" link (read-only) and the emailed "claim" link (only it can attach to an existing account, and only by a button press, so email scanners can't trigger it).

## 5b. Hairstyle on every shot (Daily, Dec 21)

Decisions: the look is applied to each photo right after it's taken (shown during Keep/Retake), and all 4 printed photos are in the new hair. Originals go only to the guest's result page and email.

- `POST /api/booth/tryon` takes one shot, saves the original, runs the try-on provider, saves the styled photo, and returns it. A retake replaces that shot. If styling fails, the original comes back with "Try again" or "Keep it as is".
- `lib/booth/tryon.ts`, chosen by `BOOTH_TRYON`:
  - `reference` (default): no change.
  - `simulated`: a rehearsal mode that doesn't use fal.
  - `fal`: `fal-ai/image-editing/hair-change`, the model Style Match uses.
- **Privacy for fal:** the photo goes to fal inside the request, not through fal's public storage like `/api/style-match/tryon` does today. `sync_mode` asks fal to return the result inline, and anything fal hosts is copied into our private bucket. **Unverified:** fal's schema page couldn't be read here, so confirm with a real `FAL_KEY` that data-URI input and `sync_mode` are accepted, and check fal's retention terms (BIPA).
- **Cost:** $0.04 per photo at fal's listed price, so about $0.16 for a strip plus retakes. There's a per-session cap of `shots × (2 + retakes)` calls per server.
- **Telemetry:** a `booth_tryon` log line per call with provider, ms, ok and cost (nothing about the guest). `booth_media` stores `provider` and `generation_ms`.
- **Prompt:** built from the style's name plus the description from the `styles` table. [PLACEHOLDER] per-style tuned prompts, tested across straight to coily hair and all ages.
- **Consent (DRAFT v0.1):** (a1) now reads "Take my photo and show it in the look I picked, so I can get a copy." A vendor note with a [PLACEHOLDER] appears when styling is on. Needs the lawyer.
- **Checks:** walkthrough 26/26 (waiting screen, retake replaces the shot, 4 originals + 4 styled + strip stored), server rules 26/26, and the failure path returns the original.

## 5c. Street mode (Daily, Jan 1, 2027)

Goal: free strips on the street for social media, run from Daily's phone or iPad with a battery SELPHY.

- `/booth/street` on the photographer's device (paired once with the staff PIN): New guest -> a one-time QR (15 minutes) -> the guest signs up on THEIR phone at `/booth/join/<token>` -> the photographer sees "Ready to shoot" with the look -> 4 shots with the back camera (flip button for the front) -> strip -> Print opens the device's own print menu (AirPrint / Mopria) -> "Done, next guest" wipes and resets.
- Guest page: 18+ only (under 18 stops with nothing sent), email, consent boxes (a1 required; a2 only when flagged; @clubqoyl posting its own unticked box), and a typed full name as the electronic signature, stored as `booth_consents.signature_name`. Then the 3-tap quiz and one look. Nothing is stored until the last tap.
- Street sessions are always FREE (a giveaway), so no payment step and no card reader.
- Printing: new `BOOTH_PRINT_LAYOUT` (default `2up`) puts two strips side by side on one 4x6 sheet, for the kiosk too: the DNP cuts it, the SELPHY is cut by hand. `strip` keeps the old single 2x6 page.
- New: `booth_street_invites` table (in the migration), `/api/booth/street/{invite,join,styles}`, `lib/booth/sessionOps.ts` (quiz + style shared by kiosk and street).
- Checks: street walkthrough 13/13 on phone-size screens (guest and photographer), kiosk walkthrough 26/26 and server rules 26/26 still pass.
- Legal (for the lawyer): the Illinois Right of Publicity Act needs written consent to use someone's identity to promote Qoyl, per use. The @clubqoyl box plus signature is the draft for that. Street peddling rules apply only if strips are sold.

## 6. Not built yet (Phase 1 remainder)

1. Offline: booth-only service worker + encrypted IndexedDB queue (flag `BOOTH_OFFLINE_SW`).
2. Cron that deletes media past `delete_after` and retries failed jobs.
3. Switching event/frame/paid-free from the staff panel (needs `booth_events` wired to the kiosk). Today these are deployment settings.
4. A real payment provider (open decision). The pay route's in-process lock covers one server; the provider idempotency key covers the rest.
5. Running the Supabase store against the dev project once keys arrive.

## 7. Blocked / needs Daily

- **admin-signin hole** (not booth-specific). Also note: a booth guest who later signs in at `/auth` goes through that route today.
- Open decisions 1 to 11 in the brief.
- Marketing pages `/ai`, `/for-brands`, `/for-stylists` and the footer still say "AI". Outside the booth scope; flagging only.

## 8. Settings (env)

```
BOOTH_ENABLED=true                 # master switch; /booth 404s without it
BOOTH_KIOSK_SECRET=<32+ random chars>
BOOTH_STAFF_PIN=<pin>
BOOTH_MODE=FREE|PAID               # PAID pop-ups, FREE hosted events
BOOTH_PRICE_CENTS=500
BOOTH_HOST_NAME=                   # empty hides consent (c)
BOOTH_EVENT_LINE=                  # "[EVENT] · [VENUE] · [DATE]" for event frames
BOOTH_FRAME_TEMPLATE=signature|event
BOOTH_ORIENTATION=portrait|landscape
BOOTH_INACTIVITY_SECONDS=90        # [PLACEHOLDER]
BOOTH_SHOTS_PER_STRIP=4            # [PLACEHOLDER]
BOOTH_RETAKES_PER_SHOT=1           # OPEN DECISION
BOOTH_STRIP_WIDTH_IN=2  BOOTH_STRIP_HEIGHT_IN=6  BOOTH_STRIP_DPI=300   # [PLACEHOLDER]
BOOTH_MEDIA_RETENTION_DAYS=30      # [PLACEHOLDER]
BOOTH_CLAIM_LINK_DAYS=30
BOOTH_PHOTO_TO_STYLE_MATCH=false   # consent (a2); stays off until sign-off
BOOTH_TRYON=reference|simulated|fal  # fal needs FAL_KEY; off in production until BIPA sign-off
BOOTH_TRYON_TIMEOUT_S=30
BOOTH_SEND_EMAILS=false            # off = outbox only
BOOTH_PAYMENTS_LIVE=false
BOOTH_MEMORY_STORE=false           # true = in-memory dev store
```

Local try-out without a database: `BOOTH_ENABLED=true BOOTH_MEMORY_STORE=true` plus any placeholder `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY`, then open `/booth` (dev PIN `0000`). Emails can be previewed at `/api/booth/dev-outbox?html=1`.

## 9. Placeholders still open

Inactivity timeout seconds · shots per strip (default 4) · retake count (default 1) · strip size/DPI · printer model · kiosk hardware · payment provider · try-on provider and retention · media retention period · deletion SLA days · offline queue expiry hours · host/event name · frame designs · final consent text (lawyer) · BIPA review · COPPA policy · who pays the 10% fee · price (default $5).
