// Kiosk state machine (brief §5):
// attract -> email -> consent -> intake -> style -> (preview) -> pay -> capture -> compose -> output -> reset
//
// Pure reducer: no I/O, no timers. The kiosk page runs the side effects
// (API calls, camera, printing) and feeds results back in as events.
// "reset" always returns the initial state; the page then does the hard
// wipe (see lib/booth/wipe.ts).

import type { BoothStyle, ConsentInput, Intake } from "./types";

export type Step =
  | "attract"
  | "email"
  | "consent"
  | "intake"
  | "style"
  | "pay"
  | "capture"
  | "compose"
  | "output"
  | "declined"
  | "blocked";

export interface KioskState {
  step: Step;
  sessionId: string | null;
  email: string;
  emailConfirming: boolean;
  consent: ConsentInput | null;
  intake: Intake | null;
  style: BoothStyle | null;
  paid: boolean;
  payError: boolean;
  /** Number of frames captured so far (the pixels live outside the reducer). */
  framesCaptured: number;
  delivered: boolean;
}

export const initialState: KioskState = {
  step: "attract",
  sessionId: null,
  email: "",
  emailConfirming: false,
  consent: null,
  intake: null,
  style: null,
  paid: false,
  payError: false,
  framesCaptured: 0,
  delivered: false,
};

export type KioskEvent =
  | { type: "START" }
  | { type: "EMAIL_ENTERED"; email: string }
  | { type: "EMAIL_EDIT" }
  | { type: "EMAIL_CONFIRMED" }
  | { type: "CONSENT_GIVEN"; consent: ConsentInput; sessionId: string }
  | { type: "CONSENT_DECLINED" }
  | { type: "UNDER_13" }
  | { type: "INTAKE_DONE"; intake: Intake }
  | { type: "STYLE_CHOSEN"; style: BoothStyle; mode: "PAID" | "FREE" }
  | { type: "PAYMENT_OK" }
  | { type: "PAYMENT_FAILED" }
  | { type: "FRAME_CAPTURED" }
  | { type: "CAPTURE_DONE" }
  | { type: "COMPOSED" }
  | { type: "DELIVERED" }
  | { type: "BACK" }
  | { type: "RESET" };

const BACK: Partial<Record<Step, Step>> = {
  email: "attract",
  consent: "email",
  intake: "consent",
  style: "intake",
  pay: "style",
};

export function reducer(state: KioskState, event: KioskEvent): KioskState {
  if (event.type === "RESET") return initialState;

  switch (state.step) {
    case "attract":
      if (event.type === "START") return { ...initialState, step: "email" };
      return state;

    case "email":
      if (event.type === "EMAIL_ENTERED")
        return { ...state, email: event.email, emailConfirming: true };
      if (event.type === "EMAIL_EDIT") return { ...state, emailConfirming: false };
      if (event.type === "EMAIL_CONFIRMED" && state.emailConfirming)
        return { ...state, emailConfirming: false, step: "consent" };
      break;

    case "consent":
      // The server creates the session only once consent is given, so a
      // guest who declines leaves nothing stored. Camera stays unreachable
      // until (a1) is given; see canUseCamera().
      if (event.type === "CONSENT_GIVEN" && event.consent.a1 && event.sessionId)
        return { ...state, consent: event.consent, sessionId: event.sessionId, step: "intake" };
      if (event.type === "CONSENT_DECLINED") return { ...initialState, step: "declined" };
      if (event.type === "UNDER_13") return { ...initialState, step: "blocked" };
      break;

    case "intake":
      if (event.type === "INTAKE_DONE") return { ...state, intake: event.intake, step: "style" };
      break;

    case "style":
      if (event.type === "STYLE_CHOSEN") {
        // Free mode never visits the pay step.
        const free = event.mode === "FREE";
        return { ...state, style: event.style, paid: free, step: free ? "capture" : "pay" };
      }
      break;

    case "pay":
      if (event.type === "PAYMENT_OK") return { ...state, paid: true, payError: false, step: "capture" };
      // A failed payment stays on pay with every selection kept.
      if (event.type === "PAYMENT_FAILED") return { ...state, payError: true };
      break;

    case "capture":
      if (event.type === "FRAME_CAPTURED")
        return { ...state, framesCaptured: state.framesCaptured + 1 };
      if (event.type === "CAPTURE_DONE") return { ...state, step: "compose" };
      break;

    case "compose":
      if (event.type === "COMPOSED") return { ...state, step: "output" };
      break;

    case "output":
      if (event.type === "DELIVERED") return { ...state, delivered: true };
      break;
  }

  if (event.type === "BACK" && BACK[state.step]) {
    const to = BACK[state.step]!;
    return { ...state, step: to, emailConfirming: false, payError: false };
  }
  return state;
}

/** The only states in which the kiosk may open the camera. */
export function canUseCamera(s: KioskState): boolean {
  return (
    !!s.sessionId &&
    !!s.consent?.a1 &&
    s.paid &&
    (s.step === "capture" || s.step === "compose")
  );
}
