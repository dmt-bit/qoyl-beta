// Shared booth types, used by the kiosk UI, the API routes and the stores.

export type CurlType =
  | "1a" | "1b" | "1c"
  | "2a" | "2b" | "2c"
  | "3a" | "3b" | "3c"
  | "4a" | "4b" | "4c"
  | "not_sure";

export type Porosity = "low" | "medium" | "high" | "not sure";

export type StyleGoal =
  | "definition"
  | "length"
  | "volume"
  | "protective"
  | "sleek"
  | "something_new";

export interface Intake {
  curlType: CurlType;
  porosity: Porosity;
  goal: StyleGoal;
}

export interface ConsentInput {
  a1: boolean;
  a2: boolean;
  b: boolean;
  c: boolean;
  isMinor: boolean;
  guardianName?: string;
  guardianRelationship?: string;
  guardianConfirmed?: boolean;
  /** Typed full name, used as the guest's electronic signature (street mode). */
  signatureName?: string;
}

export interface BoothStyle {
  id: string;
  name: string;
  imageUrl: string | null;
  hairTypes: string[];
  description?: string | null;
}

export type SessionStatus =
  | "started"
  | "consented"
  | "intake_done"
  | "style_chosen"
  | "paid"
  | "captured"
  | "composed"
  | "delivered"
  | "declined"
  | "cancelled"
  | "deleted";

export interface BoothSession {
  id: string;
  kioskId: string;
  eventId: string | null;
  email: string;
  /** Set only when the email had no account (new booth profile) or after claim. */
  profileId: string | null;
  /** True when the email belongs to an existing account: data waits for the claim link. */
  pendingClaim: boolean;
  mode: "PAID" | "FREE";
  status: SessionStatus;
  chosenStyleId: string | null;
  chosenStyleName: string | null;
  intake: Intake | null;
  createdAt: string;
  completedAt: string | null;
  expiresAt: string;
}

export type MediaKind = "raw_frame" | "strip" | "generated_frame";
