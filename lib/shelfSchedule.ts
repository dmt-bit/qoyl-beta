// What the routine asks for today and on the next few days, for the
// My Bathroom pop-ups. Uses the same calendar and step rules as the My
// Routine page (lib/routineCalendar.ts, lib/routineSteps.ts), so the two
// always agree.

import { generateWashCalendar, toIsoDate, type WashDay, type WashDayType } from "@/lib/routineCalendar";
import {
  estimateRefreshDayMinutes,
  estimateWashDayMinutes,
  generateRefreshDaySteps,
  generateRoutineStepsByWashType,
  getPreShampooStep,
  REFRESH_SCALP_CHECK_STEP,
  shouldShowScalpCheckStep,
  type RoutineStepDetail,
  type WashDayKey,
} from "@/lib/routineSteps";

export type ScheduleStep = {
  title: string;
  body: string;
  timerMinutes: string | null;
  // Routine product category this step uses; matches a shelf item's
  // routine_category so the pop-up can name the product to grab.
  productCategory: string | null;
};

export type ScheduleDay = {
  date: string; // ISO yyyy-mm-dd
  when: string; // "Today", "Tomorrow", or the weekday
  washType: WashDayType | "rest";
  label: string; // "Regular wash day"
  minutes: number | null;
  steps: ScheduleStep[];
};

export type ShelfSchedule = {
  today: ScheduleDay;
  upcoming: ScheduleDay[];
};

export type ScheduleProfile = {
  curl_type: string | null;
  porosity: string | null;
  scalp_condition: string | null;
  hair_concerns: string[] | null;
  routine_focus: string | null;
  // hair_profiles.routine_start_date (yyyy-mm-dd). Anchors the wash cycle,
  // exactly as /api/routine does; falls back to today when missing.
  routine_start_date: string | null;
};

const LABEL: Record<WashDayType | "rest", string> = {
  chelate: "Clarifying wash day",
  clarify: "Clarifying wash day",
  wash: "Regular wash day",
  protein: "Protein treatment day",
  refresh: "Refresh day",
  rest: "Rest day",
};

function washKey(type: WashDayType): WashDayKey {
  if (type === "chelate" || type === "clarify") return "clarifying";
  if (type === "protein") return "protein";
  if (type === "refresh") return "between";
  return "regular";
}

function toStep(s: RoutineStepDetail): ScheduleStep {
  return { title: s.title, body: s.body, timerMinutes: s.timerMinutes, productCategory: s.productCategory };
}

function whenLabel(offset: number, date: Date): string {
  if (offset === 0) return "Today";
  if (offset === 1) return "Tomorrow";
  return date.toLocaleDateString("en-US", { weekday: "long" });
}

export function buildShelfSchedule(
  profile: ScheduleProfile,
  options: { todayIso: string; hasPreShampoo: boolean; upcomingCount?: number; windowDays?: number }
): ShelfSchedule {
  const upcomingCount = options.upcomingCount ?? 3;
  const windowDays = options.windowDays ?? 7;

  // Noon avoids any date shift from time zone or daylight saving math.
  const anchor = new Date(`${options.todayIso}T12:00:00`);
  const routineStart = profile.routine_start_date ? new Date(`${profile.routine_start_date}T00:00:00`) : anchor;
  const calendar = generateWashCalendar(anchor, profile.curl_type, profile.porosity, profile.scalp_condition, routineStart);
  const byDate = new Map<string, WashDay>(calendar.map((d) => [d.date, d]));

  const stepsByKey = generateRoutineStepsByWashType(profile.curl_type);
  const refreshBase = generateRefreshDaySteps(profile.curl_type, profile.routine_focus, false);

  function dayFor(offset: number): ScheduleDay {
    const date = new Date(anchor);
    date.setDate(date.getDate() + offset);
    const iso = toIsoDate(date);
    const wd = byDate.get(iso);
    const when = whenLabel(offset, date);
    if (!wd) return { date: iso, when, washType: "rest", label: LABEL.rest, minutes: null, steps: [] };

    let steps: RoutineStepDetail[];
    let minutes: number;
    if (wd.washType === "refresh") {
      const showScalp = shouldShowScalpCheckStep(profile.scalp_condition, profile.hair_concerns, wd.daysSinceLastWash ?? null);
      steps = showScalp ? [refreshBase[0], refreshBase[1], REFRESH_SCALP_CHECK_STEP, refreshBase[2], refreshBase[3]] : refreshBase;
      minutes = estimateRefreshDayMinutes(steps.length);
    } else {
      const base = stepsByKey.find((w) => w.key === washKey(wd.washType))?.steps ?? [];
      // Pre-shampoo is Step 0 on every wash day, only for people who own one.
      steps = options.hasPreShampoo ? [getPreShampooStep(profile.curl_type), ...base] : base;
      minutes = estimateWashDayMinutes(steps);
    }
    return { date: iso, when, washType: wd.washType, label: LABEL[wd.washType], minutes, steps: steps.map(toStep) };
  }

  const upcoming: ScheduleDay[] = [];
  for (let offset = 1; offset <= windowDays && upcoming.length < upcomingCount; offset++) {
    const day = dayFor(offset);
    if (day.washType !== "rest") upcoming.push(day);
  }
  return { today: dayFor(0), upcoming };
}
