import { test } from "node:test";
import assert from "node:assert/strict";
import { canUseCamera, initialState, reducer, type KioskEvent, type KioskState } from "./machine";
import { sanitizeConsent, isValidEmail } from "./validate";

const style = { id: "s1", name: "Twist out", imageUrl: null, hairTypes: ["4c"] };
const adultConsent = { a1: true, a2: false, b: true, c: false, isMinor: false };

function run(events: KioskEvent[], from: KioskState = initialState): KioskState {
  return events.reduce(reducer, from);
}

const toConsent: KioskEvent[] = [
  { type: "START" },
  { type: "EMAIL_ENTERED", email: "guest@example.com" },
  { type: "EMAIL_CONFIRMED" },
];

test("camera is unreachable until email and consent (a1) are complete", () => {
  let s = initialState;
  for (const e of toConsent) {
    s = reducer(s, e);
    assert.equal(canUseCamera(s), false, `after ${e.type}`);
  }
  // Trying to skip ahead from consent does nothing.
  s = reducer(s, { type: "CAPTURE_DONE" });
  assert.equal(s.step, "consent");
  // Consent without a1 is ignored.
  s = reducer(s, { type: "CONSENT_GIVEN", consent: { ...adultConsent, a1: false }, sessionId: "sess-1" });
  assert.equal(s.step, "consent");
  assert.equal(canUseCamera(s), false);
});

test("email must be entered and confirmed before consent", () => {
  const s = run([{ type: "START" }, { type: "EMAIL_CONFIRMED" }]);
  assert.equal(s.step, "email");
  assert.equal(s.sessionId, null);
});

test("declining consent exits with nothing kept", () => {
  const s = run([...toConsent, { type: "CONSENT_DECLINED" }]);
  assert.equal(s.step, "declined");
  assert.equal(s.email, "");
  assert.equal(s.sessionId, null);
});

test("under-13 is blocked", () => {
  const s = run([...toConsent, { type: "UNDER_13" }]);
  assert.equal(s.step, "blocked");
  assert.equal(s.email, "");
});

test("free mode skips payment and reaches the camera", () => {
  const s = run([
    ...toConsent,
    { type: "CONSENT_GIVEN", consent: adultConsent, sessionId: "sess-1" },
    { type: "INTAKE_DONE", intake: { curlType: "4c", porosity: "low", goal: "definition" } },
    { type: "STYLE_CHOSEN", style, mode: "FREE" },
  ]);
  assert.equal(s.step, "capture");
  assert.equal(canUseCamera(s), true);
});

test("paid mode: failed payment keeps selections, success opens camera", () => {
  let s = run([
    ...toConsent,
    { type: "CONSENT_GIVEN", consent: adultConsent, sessionId: "sess-1" },
    { type: "INTAKE_DONE", intake: { curlType: "3b", porosity: "high", goal: "volume" } },
    { type: "STYLE_CHOSEN", style, mode: "PAID" },
  ]);
  assert.equal(s.step, "pay");
  assert.equal(canUseCamera(s), false);
  s = reducer(s, { type: "PAYMENT_FAILED" });
  assert.equal(s.step, "pay");
  assert.equal(s.style?.id, "s1");
  assert.equal(s.intake?.curlType, "3b");
  s = reducer(s, { type: "PAYMENT_OK" });
  assert.equal(s.step, "capture");
  assert.equal(canUseCamera(s), true);
});

test("reset from any step returns the initial state", () => {
  const s = run([...toConsent, { type: "CONSENT_GIVEN", consent: adultConsent, sessionId: "sess-1" }, { type: "RESET" }]);
  assert.deepEqual(s, initialState);
});

test("minors: social posting forced off, guardian required", () => {
  const rules = { photoToStyleMatchEnabled: false, hostSharingEnabled: true };
  const noGuardian = sanitizeConsent({ ...adultConsent, isMinor: true }, rules);
  assert.equal(noGuardian.ok, false);
  const ok = sanitizeConsent(
    {
      ...adultConsent,
      b: true,
      a2: true,
      isMinor: true,
      guardianName: "Pat Doe",
      guardianRelationship: "Mother",
      guardianConfirmed: true,
    },
    rules
  );
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.consent.b, false, "no social posting for minors");
    assert.equal(ok.consent.a2, false, "a2 off while the flag is off");
  }
});

test("host sharing is dropped when the event has none", () => {
  const r = sanitizeConsent({ ...adultConsent, c: true }, { photoToStyleMatchEnabled: false, hostSharingEnabled: false });
  assert.equal(r.ok && r.consent.c, false);
});

test("email validation", () => {
  assert.equal(isValidEmail(" Guest@Example.com "), true);
  assert.equal(isValidEmail("guest@example"), false);
  assert.equal(isValidEmail("guest example.com"), false);
});

test("street mode: adults only, typed full-name signature required", () => {
  const rules = { photoToStyleMatchEnabled: false, hostSharingEnabled: false, adultsOnlyWithSignature: true };
  assert.equal(sanitizeConsent({ ...adultConsent, isMinor: true, signatureName: "Pat Doe" }, rules).ok, false);
  assert.equal(sanitizeConsent({ ...adultConsent }, rules).ok, false);
  assert.equal(sanitizeConsent({ ...adultConsent, signatureName: "Pat" }, rules).ok, false);
  const r = sanitizeConsent({ ...adultConsent, b: true, signatureName: "  Pat   Doe " }, rules);
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.equal(r.consent.signatureName, "Pat Doe");
    assert.equal(r.consent.b, true, "adults may opt in to social posting");
  }
});
