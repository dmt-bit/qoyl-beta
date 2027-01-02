// Booth data access. Two implementations behind one interface:
//   - SupabaseBoothStore: booth_* tables + private "booth-media" bucket.
//   - MemoryBoothStore: in-process, for local dev and tests (used when
//     BOOTH_MEMORY_STORE=true or Supabase keys are missing). Data is lost
//     on restart, which is the point.
//
// Server-only. The kiosk never talks to Supabase directly.

import { createHash, randomBytes, randomUUID } from "crypto";
import type { BoothEmail } from "./providers";
import type { BoothSession, BoothStyle, ConsentInput, MediaKind } from "./types";
import { boothFlags } from "./config";

export interface MediaRow {
  id: string;
  sessionId: string;
  kind: MediaKind;
  path: string;
  deleteAfter: string;
  frameIndex?: number | null;
}

/** Extra facts about a stored photo: which shot it is and, for styled ones, how it was made. */
export interface MediaMeta {
  frameIndex?: number;
  provider?: string;
  generationMs?: number;
}

export interface PaymentRow {
  sessionId: string;
  provider: string;
  amountCents: number;
  status: "succeeded" | "failed" | "pending" | "refunded";
  externalRef: string | null;
}

export interface JobRow {
  id: string;
  sessionId: string;
  kind: "deliver_email" | "style_match";
  status: "queued" | "done" | "failed";
  attempts: number;
}

/** "view": the QR on the printed strip, read-only. "claim": the emailed link, which can attach the session to an existing account. */
export type ClaimPurpose = "view" | "claim";

export interface ClaimRow {
  sessionId: string;
  purpose: ClaimPurpose;
  expiresAt: string;
  claimedAt: string | null;
}

/** A street-mode sign-up link: shown as a QR on the photographer's device, used once by the guest. */
export interface InviteRow {
  id: string;
  kioskId: string;
  expiresAt: string;
  sessionId: string | null;
}

export interface BoothStore {
  // sessions
  createSession(s: Omit<BoothSession, "id" | "createdAt" | "completedAt">): Promise<BoothSession>;
  getSession(id: string): Promise<BoothSession | null>;
  updateSession(id: string, patch: Partial<BoothSession>): Promise<void>;
  // consent
  saveConsent(sessionId: string, consent: ConsentInput, version: string): Promise<void>;
  getConsent(sessionId: string): Promise<(ConsentInput & { version: string }) | null>;
  // profiles
  findAccountByEmail(email: string): Promise<{ userId: string | null; profileId: string | null }>;
  createBoothProfile(email: string, fields: Record<string, unknown>): Promise<string>;
  // media
  putMedia(sessionId: string, kind: MediaKind, bytes: Buffer, contentType: string, deleteAfter: string, meta?: MediaMeta): Promise<MediaRow>;
  /** Removes a shot's raw and styled photos (used when the guest retakes it). */
  deleteFrame(sessionId: string, frameIndex: number): Promise<number>;
  listMedia(sessionId: string): Promise<MediaRow[]>;
  signedUrl(path: string, seconds: number): Promise<string>;
  // payments
  getPayment(sessionId: string): Promise<PaymentRow | null>;
  savePayment(p: PaymentRow): Promise<void>;
  // idempotency
  getIdempotent(key: string): Promise<unknown | undefined>;
  putIdempotent(key: string, response: unknown): Promise<void>;
  // jobs + outbox
  enqueueJob(sessionId: string, kind: JobRow["kind"]): Promise<JobRow>;
  listJobs(sessionId: string): Promise<JobRow[]>;
  setJobStatus(jobId: string, status: JobRow["status"], error?: string): Promise<void>;
  addOutbox(email: BoothEmail): Promise<string>;
  // claim links
  createClaim(sessionId: string, expiresAt: string, purpose: ClaimPurpose): Promise<string>;
  findClaim(token: string): Promise<ClaimRow | null>;
  markClaimed(token: string): Promise<void>;
  // street-mode invites
  createInvite(kioskId: string, expiresAt: string): Promise<{ id: string; token: string }>;
  getInvite(id: string): Promise<InviteRow | null>;
  findInviteByToken(token: string): Promise<InviteRow | null>;
  /** Links the invite to its session. False if it was already used. */
  completeInvite(id: string, sessionId: string): Promise<boolean>;
  // styles
  listStyles(): Promise<BoothStyle[]>;
  // deletion (brief §7.9): everything tied to the session
  deleteSession(sessionId: string): Promise<{ mediaDeleted: number }>;
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

// ── Memory ───────────────────────────────────────────────────────────────────

const SAMPLE_STYLES: BoothStyle[] = [
  { id: "dev-twist-out", name: "Twist Out", imageUrl: null, hairTypes: ["3", "4"] },
  { id: "dev-silk-press", name: "Silk Press", imageUrl: null, hairTypes: [] },
  { id: "dev-knotless", name: "Knotless Braids", imageUrl: null, hairTypes: [] },
  { id: "dev-wash-go", name: "Wash and Go", imageUrl: null, hairTypes: ["2", "3", "4"] },
  { id: "dev-beach-waves", name: "Beach Waves", imageUrl: null, hairTypes: ["1", "2"] },
  { id: "dev-high-puff", name: "High Puff", imageUrl: null, hairTypes: ["3", "4"] },
];

interface MemoryDb {
  sessions: Map<string, BoothSession>;
  consents: Map<string, ConsentInput & { version: string }>;
  media: Map<string, MediaRow & { bytes: Buffer; contentType: string }>;
  payments: Map<string, PaymentRow>;
  idem: Map<string, unknown>;
  jobs: Map<string, JobRow>;
  outbox: (BoothEmail & { id: string; createdAt: string })[];
  claims: Map<string, ClaimRow>;
  profiles: Map<string, { id: string; email: string; userId: string | null }>;
  invites: Map<string, InviteRow & { tokenHash: string }>;
}

const g = globalThis as unknown as { __boothMemoryDb?: MemoryDb };

export function memoryDb(): MemoryDb {
  if (!g.__boothMemoryDb) {
    g.__boothMemoryDb = {
      sessions: new Map(),
      consents: new Map(),
      media: new Map(),
      payments: new Map(),
      idem: new Map(),
      jobs: new Map(),
      outbox: [],
      claims: new Map(),
      profiles: new Map(),
      invites: new Map(),
    };
  }
  return g.__boothMemoryDb;
}

class MemoryBoothStore implements BoothStore {
  private db = memoryDb();

  async createSession(s: Omit<BoothSession, "id" | "createdAt" | "completedAt">) {
    const row: BoothSession = { ...s, id: randomUUID(), createdAt: new Date().toISOString(), completedAt: null };
    this.db.sessions.set(row.id, row);
    return row;
  }
  async getSession(id: string) {
    return this.db.sessions.get(id) ?? null;
  }
  async updateSession(id: string, patch: Partial<BoothSession>) {
    const s = this.db.sessions.get(id);
    if (s) this.db.sessions.set(id, { ...s, ...patch });
  }
  async saveConsent(sessionId: string, consent: ConsentInput, version: string) {
    this.db.consents.set(sessionId, { ...consent, version });
  }
  async getConsent(sessionId: string) {
    return this.db.consents.get(sessionId) ?? null;
  }
  async findAccountByEmail(email: string) {
    for (const p of Array.from(this.db.profiles.values()))
      if (p.email === email) return { userId: p.userId, profileId: p.id };
    // Dev convenience: emails at existing.test act as existing accounts.
    if (email.endsWith("@existing.test")) return { userId: "dev-user", profileId: "dev-profile" };
    return { userId: null, profileId: null };
  }
  async createBoothProfile(email: string) {
    const id = randomUUID();
    this.db.profiles.set(id, { id, email, userId: null });
    return id;
  }
  async putMedia(sessionId: string, kind: MediaKind, bytes: Buffer, contentType: string, deleteAfter: string, meta?: MediaMeta) {
    const id = randomUUID();
    const frameIndex = meta?.frameIndex ?? null;
    const row = { id, sessionId, kind, path: `${sessionId}/${kind}-${id}`, deleteAfter, frameIndex, bytes, contentType };
    this.db.media.set(row.path, row);
    return { id, sessionId, kind, path: row.path, deleteAfter, frameIndex };
  }
  async deleteFrame(sessionId: string, frameIndex: number) {
    let n = 0;
    for (const [k, m] of Array.from(this.db.media.entries()))
      if (m.sessionId === sessionId && m.frameIndex === frameIndex) {
        this.db.media.delete(k);
        n++;
      }
    return n;
  }
  async listMedia(sessionId: string) {
    return Array.from(this.db.media.values())
      .filter((m) => m.sessionId === sessionId)
      .map(({ id, sessionId, kind, path, deleteAfter, frameIndex }) => ({ id, sessionId, kind, path, deleteAfter, frameIndex }));
  }
  async signedUrl(path: string, seconds: number) {
    // Dev only: an HMAC-signed, expiring URL served by /api/booth/dev-media.
    const exp = Date.now() + seconds * 1000;
    const sig = hashToken(`${path}.${exp}.${process.env.BOOTH_KIOSK_SECRET ?? "dev"}`);
    return `/api/booth/dev-media?p=${encodeURIComponent(path)}&e=${exp}&s=${sig}`;
  }
  getMediaBytes(path: string) {
    return this.db.media.get(path) ?? null;
  }
  async getPayment(sessionId: string) {
    return this.db.payments.get(sessionId) ?? null;
  }
  async savePayment(p: PaymentRow) {
    this.db.payments.set(p.sessionId, p);
  }
  async getIdempotent(key: string) {
    return this.db.idem.get(key);
  }
  async putIdempotent(key: string, response: unknown) {
    this.db.idem.set(key, response);
  }
  async enqueueJob(sessionId: string, kind: JobRow["kind"]) {
    const existing = Array.from(this.db.jobs.values()).find((j) => j.sessionId === sessionId && j.kind === kind);
    if (existing) return existing; // one job per kind per session
    const job: JobRow = { id: randomUUID(), sessionId, kind, status: "queued", attempts: 0 };
    this.db.jobs.set(job.id, job);
    return job;
  }
  async listJobs(sessionId: string) {
    return Array.from(this.db.jobs.values()).filter((j) => j.sessionId === sessionId);
  }
  async setJobStatus(jobId: string, status: JobRow["status"]) {
    const j = this.db.jobs.get(jobId);
    if (j) this.db.jobs.set(jobId, { ...j, status, attempts: j.attempts + 1 });
  }
  async addOutbox(email: BoothEmail) {
    const id = randomUUID();
    this.db.outbox.push({ ...email, id, createdAt: new Date().toISOString() });
    return id;
  }
  async createClaim(sessionId: string, expiresAt: string, purpose: ClaimPurpose) {
    const token = randomBytes(24).toString("base64url");
    this.db.claims.set(hashToken(token), { sessionId, purpose, expiresAt, claimedAt: null });
    return token;
  }
  async findClaim(token: string) {
    return this.db.claims.get(hashToken(token)) ?? null;
  }
  async markClaimed(token: string) {
    const c = this.db.claims.get(hashToken(token));
    if (c && !c.claimedAt) c.claimedAt = new Date().toISOString();
  }
  async createInvite(kioskId: string, expiresAt: string) {
    const id = randomUUID();
    const token = randomBytes(18).toString("base64url");
    this.db.invites.set(id, { id, kioskId, expiresAt, sessionId: null, tokenHash: hashToken(token) });
    return { id, token };
  }
  async getInvite(id: string) {
    const i = this.db.invites.get(id);
    return i ? { id: i.id, kioskId: i.kioskId, expiresAt: i.expiresAt, sessionId: i.sessionId } : null;
  }
  async findInviteByToken(token: string) {
    const h = hashToken(token);
    for (const i of Array.from(this.db.invites.values()))
      if (i.tokenHash === h) return { id: i.id, kioskId: i.kioskId, expiresAt: i.expiresAt, sessionId: i.sessionId };
    return null;
  }
  async completeInvite(id: string, sessionId: string) {
    const i = this.db.invites.get(id);
    if (!i || i.sessionId) return false;
    i.sessionId = sessionId;
    return true;
  }
  async listStyles() {
    return SAMPLE_STYLES;
  }
  async deleteSession(sessionId: string) {
    let mediaDeleted = 0;
    for (const [k, m] of Array.from(this.db.media.entries()))
      if (m.sessionId === sessionId) {
        this.db.media.delete(k);
        mediaDeleted++;
      }
    this.db.consents.delete(sessionId);
    this.db.payments.delete(sessionId);
    for (const [k, j] of Array.from(this.db.jobs.entries())) if (j.sessionId === sessionId) this.db.jobs.delete(k);
    for (const [k, c] of Array.from(this.db.claims.entries())) if (c.sessionId === sessionId) this.db.claims.delete(k);
    this.db.outbox = this.db.outbox.filter((o) => o.sessionId !== sessionId);
    const s = this.db.sessions.get(sessionId);
    if (s) this.db.sessions.set(sessionId, { ...s, email: "", status: "deleted", intake: null });
    return { mediaDeleted };
  }
}

// ── Supabase ─────────────────────────────────────────────────────────────────

const BUCKET = "booth-media";

type Row = Record<string, unknown>;

function toSession(r: Row): BoothSession {
  return {
    id: r.id as string,
    kioskId: r.kiosk_id as string,
    eventId: (r.event_id as string) ?? null,
    email: r.email as string,
    profileId: (r.profile_id as string) ?? null,
    pendingClaim: !!r.pending_claim,
    mode: r.mode as "PAID" | "FREE",
    status: r.status as BoothSession["status"],
    chosenStyleId: (r.chosen_style_id as string) ?? null,
    chosenStyleName: (r.chosen_style_name as string) ?? null,
    intake: (r.intake as BoothSession["intake"]) ?? null,
    createdAt: r.created_at as string,
    completedAt: (r.completed_at as string) ?? null,
    expiresAt: r.expires_at as string,
  };
}

class SupabaseBoothStore implements BoothStore {
  private async db() {
    const { getSupabaseAdmin } = await import("@/lib/supabaseAdmin");
    return getSupabaseAdmin();
  }
  private static check<T>(res: { data: T; error: { message: string } | null }): T {
    if (res.error) throw new Error(res.error.message);
    return res.data;
  }

  async createSession(s: Omit<BoothSession, "id" | "createdAt" | "completedAt">) {
    const db = await this.db();
    const data = SupabaseBoothStore.check(
      await db
        .from("booth_sessions")
        .insert({
          kiosk_id: s.kioskId,
          event_id: s.eventId,
          email: s.email,
          profile_id: s.profileId,
          pending_claim: s.pendingClaim,
          mode: s.mode,
          status: s.status,
          expires_at: s.expiresAt,
        })
        .select("*")
        .single()
    );
    return toSession(data as Row);
  }
  async getSession(id: string) {
    const db = await this.db();
    const { data } = await db.from("booth_sessions").select("*").eq("id", id).maybeSingle();
    return data ? toSession(data as Row) : null;
  }
  async updateSession(id: string, p: Partial<BoothSession>) {
    const db = await this.db();
    const row: Row = {};
    if (p.status !== undefined) row.status = p.status;
    if (p.profileId !== undefined) row.profile_id = p.profileId;
    if (p.pendingClaim !== undefined) row.pending_claim = p.pendingClaim;
    if (p.chosenStyleId !== undefined) row.chosen_style_id = p.chosenStyleId;
    if (p.chosenStyleName !== undefined) row.chosen_style_name = p.chosenStyleName;
    if (p.intake !== undefined) row.intake = p.intake;
    if (p.completedAt !== undefined) row.completed_at = p.completedAt;
    if (p.email !== undefined) row.email = p.email;
    SupabaseBoothStore.check(await db.from("booth_sessions").update(row).eq("id", id));
  }
  async saveConsent(sessionId: string, c: ConsentInput, version: string) {
    const db = await this.db();
    SupabaseBoothStore.check(
      await db.from("booth_consents").insert({
        session_id: sessionId,
        consent_version: version,
        a1: c.a1,
        a2: c.a2,
        b: c.b,
        c: c.c,
        is_minor: c.isMinor,
        guardian_name: c.guardianName ?? null,
        guardian_relationship: c.guardianRelationship ?? null,
        signature_name: c.signatureName ?? null,
      })
    );
  }
  async getConsent(sessionId: string) {
    const db = await this.db();
    const { data } = await db.from("booth_consents").select("*").eq("session_id", sessionId).maybeSingle();
    if (!data) return null;
    const r = data as Row;
    return {
      a1: !!r.a1, a2: !!r.a2, b: !!r.b, c: !!r.c, isMinor: !!r.is_minor,
      guardianName: (r.guardian_name as string) ?? undefined,
      guardianRelationship: (r.guardian_relationship as string) ?? undefined,
      signatureName: (r.signature_name as string) ?? undefined,
      version: r.consent_version as string,
    };
  }
  async findAccountByEmail(email: string) {
    const db = await this.db();
    const { data } = await db
      .from("hair_profiles")
      .select("id, user_id")
      .eq("email", email)
      .order("updated_at", { ascending: false })
      .limit(1);
    const row = (data?.[0] as Row) ?? null;
    return { userId: (row?.user_id as string) ?? null, profileId: (row?.id as string) ?? null };
  }
  async createBoothProfile(email: string, fields: Record<string, unknown>) {
    const db = await this.db();
    const data = SupabaseBoothStore.check(
      await db
        .from("hair_profiles")
        .insert({ email, profile_for: "self", source: "booth", ...fields, updated_at: new Date().toISOString() })
        .select("id")
        .single()
    );
    return (data as Row).id as string;
  }
  async putMedia(sessionId: string, kind: MediaKind, bytes: Buffer, contentType: string, deleteAfter: string, meta?: MediaMeta) {
    const db = await this.db();
    const path = `${sessionId}/${kind}-${randomUUID()}.${contentType === "image/png" ? "png" : "jpg"}`;
    SupabaseBoothStore.check(await db.storage.from(BUCKET).upload(path, bytes, { contentType, upsert: false }));
    const data = SupabaseBoothStore.check(
      await db
        .from("booth_media")
        .insert({
          session_id: sessionId,
          kind,
          storage_path: path,
          delete_after: deleteAfter,
          frame_index: meta?.frameIndex ?? null,
          provider: meta?.provider ?? null,
          generation_ms: meta?.generationMs ?? null,
        })
        .select("id")
        .single()
    );
    return { id: (data as Row).id as string, sessionId, kind, path, deleteAfter, frameIndex: meta?.frameIndex ?? null };
  }
  async deleteFrame(sessionId: string, frameIndex: number) {
    const db = await this.db();
    const { data } = await db.from("booth_media").select("id, storage_path").eq("session_id", sessionId).eq("frame_index", frameIndex);
    const rows = (data ?? []) as Row[];
    if (!rows.length) return 0;
    SupabaseBoothStore.check(await db.storage.from(BUCKET).remove(rows.map((r) => r.storage_path as string)));
    SupabaseBoothStore.check(await db.from("booth_media").delete().in("id", rows.map((r) => r.id as string)));
    return rows.length;
  }
  async listMedia(sessionId: string) {
    const db = await this.db();
    const { data } = await db.from("booth_media").select("*").eq("session_id", sessionId);
    return ((data ?? []) as Row[]).map((r) => ({
      id: r.id as string,
      sessionId,
      kind: r.kind as MediaKind,
      path: r.storage_path as string,
      deleteAfter: r.delete_after as string,
      frameIndex: (r.frame_index as number) ?? null,
    }));
  }
  async signedUrl(path: string, seconds: number) {
    const db = await this.db();
    const data = SupabaseBoothStore.check(await db.storage.from(BUCKET).createSignedUrl(path, seconds));
    if (!data?.signedUrl) throw new Error("signed URL failed");
    return data.signedUrl;
  }
  async getPayment(sessionId: string) {
    const db = await this.db();
    const { data } = await db.from("booth_payments").select("*").eq("session_id", sessionId).maybeSingle();
    if (!data) return null;
    const r = data as Row;
    return {
      sessionId,
      provider: r.provider as string,
      amountCents: r.amount as number,
      status: r.status as PaymentRow["status"],
      externalRef: (r.external_ref as string) ?? null,
    };
  }
  async savePayment(p: PaymentRow) {
    const db = await this.db();
    SupabaseBoothStore.check(
      await db.from("booth_payments").upsert(
        { session_id: p.sessionId, provider: p.provider, amount: p.amountCents, status: p.status, external_ref: p.externalRef },
        { onConflict: "session_id" }
      )
    );
  }
  async getIdempotent(key: string) {
    const db = await this.db();
    const { data } = await db.from("booth_idempotency").select("response").eq("key", key).maybeSingle();
    return data ? (data as Row).response : undefined;
  }
  async putIdempotent(key: string, response: unknown) {
    const db = await this.db();
    await db.from("booth_idempotency").upsert({ key, response }, { onConflict: "key", ignoreDuplicates: true });
  }
  async enqueueJob(sessionId: string, kind: JobRow["kind"]) {
    const db = await this.db();
    // unique (session_id, kind) makes this exactly-once under retries.
    await db.from("booth_jobs").upsert({ session_id: sessionId, kind }, { onConflict: "session_id,kind", ignoreDuplicates: true });
    const data = SupabaseBoothStore.check(
      await db.from("booth_jobs").select("*").eq("session_id", sessionId).eq("kind", kind).single()
    );
    const r = data as Row;
    return { id: r.id as string, sessionId, kind, status: r.status as JobRow["status"], attempts: r.attempts as number };
  }
  async listJobs(sessionId: string) {
    const db = await this.db();
    const { data } = await db.from("booth_jobs").select("*").eq("session_id", sessionId);
    return ((data ?? []) as Row[]).map((r) => ({
      id: r.id as string, sessionId, kind: r.kind as JobRow["kind"], status: r.status as JobRow["status"], attempts: r.attempts as number,
    }));
  }
  async setJobStatus(jobId: string, status: JobRow["status"], error?: string) {
    const db = await this.db();
    const { data } = await db.from("booth_jobs").select("attempts").eq("id", jobId).maybeSingle();
    await db
      .from("booth_jobs")
      .update({ status, last_error: error ?? null, attempts: (((data as Row | null)?.attempts as number) ?? 0) + 1 })
      .eq("id", jobId);
  }
  async addOutbox(email: BoothEmail) {
    const db = await this.db();
    const data = SupabaseBoothStore.check(
      await db
        .from("booth_outbox")
        .insert({ session_id: email.sessionId, to_email: email.to, subject: email.subject, html: email.html, text: email.text, kind: email.kind })
        .select("id")
        .single()
    );
    return (data as Row).id as string;
  }
  async createClaim(sessionId: string, expiresAt: string, purpose: ClaimPurpose) {
    const db = await this.db();
    const token = randomBytes(24).toString("base64url");
    SupabaseBoothStore.check(
      await db.from("booth_claims").insert({ session_id: sessionId, purpose, token_hash: hashToken(token), expires_at: expiresAt })
    );
    return token;
  }
  async findClaim(token: string) {
    const db = await this.db();
    const { data } = await db.from("booth_claims").select("*").eq("token_hash", hashToken(token)).maybeSingle();
    if (!data) return null;
    const r = data as Row;
    return { sessionId: r.session_id as string, purpose: r.purpose as ClaimPurpose, expiresAt: r.expires_at as string, claimedAt: (r.claimed_at as string) ?? null };
  }
  async markClaimed(token: string) {
    const db = await this.db();
    await db.from("booth_claims").update({ claimed_at: new Date().toISOString() }).eq("token_hash", hashToken(token)).is("claimed_at", null);
  }
  async createInvite(kioskId: string, expiresAt: string) {
    const db = await this.db();
    const token = randomBytes(18).toString("base64url");
    const data = SupabaseBoothStore.check(
      await db
        .from("booth_street_invites")
        .insert({ kiosk_id: kioskId, token_hash: hashToken(token), expires_at: expiresAt })
        .select("id")
        .single()
    );
    return { id: (data as Row).id as string, token };
  }
  private static toInvite(r: Row): InviteRow {
    return { id: r.id as string, kioskId: r.kiosk_id as string, expiresAt: r.expires_at as string, sessionId: (r.session_id as string) ?? null };
  }
  async getInvite(id: string) {
    const db = await this.db();
    const { data } = await db.from("booth_street_invites").select("*").eq("id", id).maybeSingle();
    return data ? SupabaseBoothStore.toInvite(data as Row) : null;
  }
  async findInviteByToken(token: string) {
    const db = await this.db();
    const { data } = await db.from("booth_street_invites").select("*").eq("token_hash", hashToken(token)).maybeSingle();
    return data ? SupabaseBoothStore.toInvite(data as Row) : null;
  }
  async completeInvite(id: string, sessionId: string) {
    const db = await this.db();
    // Only an unused invite is updated, so two submits can't both win.
    const { data } = await db
      .from("booth_street_invites")
      .update({ session_id: sessionId })
      .eq("id", id)
      .is("session_id", null)
      .select("id");
    return !!data && data.length === 1;
  }
  async listStyles() {
    const db = await this.db();
    const { data } = await db
      .from("styles")
      .select("id, name, description, image_url, hair_types_compatible")
      .order("name")
      .limit(200);
    return ((data ?? []) as Row[]).map((r) => ({
      id: r.id as string,
      name: r.name as string,
      imageUrl: (r.image_url as string) ?? null,
      hairTypes: (r.hair_types_compatible as string[]) ?? [],
      description: (r.description as string) ?? null,
    }));
  }
  async deleteSession(sessionId: string) {
    const db = await this.db();
    const media = await this.listMedia(sessionId);
    if (media.length) SupabaseBoothStore.check(await db.storage.from(BUCKET).remove(media.map((m) => m.path)));
    // booth_media, booth_consents, booth_payments, booth_jobs, booth_outbox and
    // booth_claims rows go with the session row (on delete cascade).
    SupabaseBoothStore.check(await db.from("booth_sessions").delete().eq("id", sessionId));
    return { mediaDeleted: media.length };
  }
}

let store: BoothStore | null = null;
export function getBoothStore(): BoothStore {
  if (!store) store = boothFlags.memoryStore() ? new MemoryBoothStore() : new SupabaseBoothStore();
  return store;
}
export function getMemoryStoreIfActive(): MemoryBoothStore | null {
  const s = getBoothStore();
  return s instanceof MemoryBoothStore ? s : null;
}
