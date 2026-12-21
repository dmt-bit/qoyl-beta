import type { Metadata } from "next";
import { notFound } from "next/navigation";
import copy from "@/content/booth/copy.v0-DRAFT.json";
import { boothFlags } from "@/lib/booth/config";
import { getBoothStore } from "@/lib/booth/store";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Your Qoyl photo strip", robots: { index: false, follow: false } };

// The guest's own result, opened from the strip's QR (view link) or the
// email (claim link). Shows only this session's strip and photos, through
// short-lived signed URLs. Only the emailed link can add it to an account.
export default async function BoothResult({
  params,
  searchParams,
}: {
  params: { token: string };
  searchParams: { claim?: string };
}) {
  if (!boothFlags.enabled()) notFound();
  const store = getBoothStore();
  const claim = await store.findClaim(params.token);
  if (!claim || new Date(claim.expiresAt).getTime() < Date.now()) notFound();
  const session = await store.getSession(claim.sessionId);
  if (!session || session.status === "deleted") notFound();

  const media = await store.listMedia(session.id);
  const stripRow = media.find((m) => m.kind === "strip");
  const byShot = (a: { frameIndex?: number | null }, b: { frameIndex?: number | null }) => (a.frameIndex ?? 0) - (b.frameIndex ?? 0);
  const styled = media.filter((m) => m.kind === "generated_frame").sort(byShot);
  const originals = media.filter((m) => m.kind === "raw_frame").sort(byShot);
  const sign = (rows: typeof media) => Promise.all(rows.map((f) => store.signedUrl(f.path, 3600)));
  const [stripUrl, styledUrls, originalUrls] = await Promise.all([
    stripRow ? store.signedUrl(stripRow.path, 3600) : Promise.resolve(null),
    sign(styled),
    sign(originals),
  ]);

  const canClaim = claim.purpose === "claim" && session.pendingClaim && !claim.claimedAt;
  const claimed = searchParams.claim === "done";

  return (
    <main className="min-h-[100dvh] bg-cream text-dark px-6 py-10">
      <div className="max-w-xl mx-auto space-y-8">
        <a href="/" className="font-display text-4xl font-bold">qoyl</a>
        <h1 className="font-display text-4xl font-semibold">Your photo strip</h1>
        {session.chosenStyleName && (
          <p className="text-xl">{copy.strip.match.replace("{style}", session.chosenStyleName)}</p>
        )}

        {claimed && <p className="rounded-2xl bg-warm p-4">Added to your Qoyl account.</p>}
        {searchParams.claim === "invalid" && (
          <p className="rounded-2xl bg-warm p-4">That link can&apos;t add this to an account. It may have expired.</p>
        )}

        {stripUrl && (
          <div className="space-y-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={stripUrl} alt="Your photo strip" className="w-48 mx-auto rounded-lg shadow-lg" />
            <a href={stripUrl} download="qoyl-strip.jpg" className="block text-center underline">
              Download your strip
            </a>
          </div>
        )}

        {[
          { title: session.chosenStyleName ? `In your ${session.chosenStyleName}` : "Your look", urls: styledUrls, name: "look" },
          { title: "Your original photos", urls: originalUrls, name: "original" },
        ]
          .filter((g) => g.urls.length > 0)
          .map((g) => (
            <section key={g.name} className="space-y-3">
              <h2 className="text-xl font-semibold">{g.title}</h2>
              <div className="grid grid-cols-2 gap-3">
                {g.urls.map((u, i) => (
                  <a key={i} href={u} download={`qoyl-${g.name}-${i + 1}.jpg`}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={u} alt={`${g.title}, photo ${i + 1}`} className="w-full rounded-lg" />
                  </a>
                ))}
              </div>
            </section>
          ))}

        {canClaim && (
          <form action="/api/booth/claim" method="post" className="rounded-2xl border-2 border-dark p-5 space-y-3">
            <p className="text-lg">This email already has a Qoyl account. Add this strip and look to it?</p>
            <input type="hidden" name="token" value={params.token} />
            <button className="rounded-full bg-dark text-cream px-6 py-3 font-semibold">Add to my account</button>
          </form>
        )}

        <div className="space-y-3">
          <a href="/style-match" className="block rounded-full bg-dark text-cream text-center px-6 py-4 font-semibold">
            See your Style Match and shop your look
          </a>
          <p className="text-sm text-muted">{copy.disclosure.cart}</p>
          <p className="text-sm text-muted">{copy.disclosure.fulfillmentFee}</p>
        </div>

        <p className="text-sm text-muted">
          Want your photos deleted? Email <a className="underline" href="mailto:hey@qoyl.live">hey@qoyl.live</a>.
        </p>
      </div>
    </main>
  );
}
