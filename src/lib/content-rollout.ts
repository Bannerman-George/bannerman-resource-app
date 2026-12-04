export type ClientPlanTier = "MOMENTUM" | "GROWTH" | "AUTHORITY" | "CUSTOM";

export type ClientGroupCode =
  | "GROUP_A"
  | "GROUP_B"
  | "GROUP_C"
  | "GROUP_D"
  | "STANDARD"
  | "CUSTOM";

export type OperationalTrackKey =
  | "CONTENT_STRATEGY"
  | "EDITING_PRODUCTION"
  | "BASIC_DESIGNING"
  | "PERFORMANCE_ANALYSIS";

export type CadenceSlotKey =
  | "MON_TUE_PERMANENT_SHOOT"
  | "WED_PLAN_INITIATION"
  | "THU_PIECE_WORK_PREP"
  | "THU_PRIMARY_EDIT_EOD"
  | "FRI_PIECE_WORK_SHOOT"
  | "SAT_DELIVERY_REPORT_EOD"
  | "WEEK3_ANALYTICS_HANDOVER";

export interface ClientGroupMeta {
  code: ClientGroupCode;
  label: string;
  defaultFocus: string;
  badgeStyle: string;
}

export const CLIENT_GROUP_OPTIONS: readonly ClientGroupMeta[] = [
  {
    code: "GROUP_A",
    label: "Group A",
    defaultFocus: "Fixed multi-client standard cycle + Friday piece work shoot",
    badgeStyle: "border-[#4C499E]/30 bg-[#EEF2FF] text-[#4C499E]",
  },
  {
    code: "GROUP_B",
    label: "Group B",
    defaultFocus: "High volume (8 videos) + Friday piece work shoot",
    badgeStyle: "border-[#D8BE18]/50 bg-[#D8BE18]/15 text-[#7A6600]",
  },
  {
    code: "GROUP_C",
    label: "Group C",
    defaultFocus: "Fixed multi-client standard cycle + Friday piece work shoot",
    badgeStyle: "border-emerald-200 bg-emerald-50 text-emerald-700",
  },
  {
    code: "GROUP_D",
    label: "Group D",
    defaultFocus: "Fixed client base + Friday piece work shoot",
    badgeStyle: "border-[#E06D53]/40 bg-[#E06D53]/10 text-[#B5472F]",
  },
  {
    code: "STANDARD",
    label: "Standard Cycle",
    defaultFocus: "Standard monthly production cadence",
    badgeStyle: "border-slate-200 bg-slate-100 text-slate-700",
  },
  {
    code: "CUSTOM",
    label: "Custom Campaign",
    defaultFocus: "Bespoke / event / seasonal production focus",
    badgeStyle: "border-amber-200 bg-amber-50 text-amber-800",
  },
];

export interface OperationalTrackMeta {
  key: OperationalTrackKey;
  label: string;
  shortLabel: string;
  summary: string;
}

export const OPERATIONAL_TRACKS: readonly OperationalTrackMeta[] = [
  {
    key: "CONTENT_STRATEGY",
    label: "Content Writer & Strategy",
    shortLabel: "Content & Strategy",
    summary:
      "Wed upcoming plan initiation, Thu Friday piece-work scripts & prep, Fri next-week content prep, Sat EOD confirmations & pre-prod lock.",
  },
  {
    key: "EDITING_PRODUCTION",
    label: "Editing & Production Team",
    shortLabel: "Editing & Production",
    summary:
      "Mon–Tue permanent shoots & same-day edit init, Thu EOD primary video edits confirmed, Fri piece work shoots, Sat EOD piece work edits & final sign-off.",
  },
  {
    key: "BASIC_DESIGNING",
    label: "Basic Designing",
    shortLabel: "Basic Designing",
    summary: "Poster works, carousel visuals, thumbnails, and basic design asset delivery.",
  },
  {
    key: "PERFORMANCE_ANALYSIS",
    label: "Performance Analyzer",
    shortLabel: "Performance & Scheduling",
    summary:
      "Ongoing approval follow-up & scheduling, Sat EOD campaign metrics & client reports, Week 3 Content Month analytical report & monthly plan handover.",
  },
];

export interface SopCadenceDefinition {
  slot: CadenceSlotKey;
  dayLabel: string;
  title: string;
  track: OperationalTrackKey;
  recommendedStage: StandardWorkflowStageKey;
  isPieceWork: boolean;
  description: string;
}

export const SOP_WEEKLY_CADENCE: readonly SopCadenceDefinition[] = [
  {
    slot: "MON_TUE_PERMANENT_SHOOT",
    dayLabel: "Mon–Tue",
    title: "Permanent Client Shoot & Same-Day Edit Init",
    track: "EDITING_PRODUCTION",
    recommendedStage: "SHOOT",
    isPieceWork: false,
    description:
      "Execute permanent retainer shoots and initiate same-day editing ingest.",
  },
  {
    slot: "WED_PLAN_INITIATION",
    dayLabel: "Wednesday",
    title: "Initiate Upcoming Week Content Plan & Strategy",
    track: "CONTENT_STRATEGY",
    recommendedStage: "CONTENT_PREPARATION",
    isPieceWork: false,
    description:
      "Progress content strategy for the following week alongside active pre-production.",
  },
  {
    slot: "THU_PIECE_WORK_PREP",
    dayLabel: "Thursday",
    title: "Friday Piece Work Content Prep & Pre-Production",
    track: "CONTENT_STRATEGY",
    recommendedStage: "PRE_PRODUCTION",
    isPieceWork: true,
    description:
      "Dedicated scripts, structures, and pre-production requirements for Friday piece work shoots.",
  },
  {
    slot: "THU_PRIMARY_EDIT_EOD",
    dayLabel: "Thursday (EOD)",
    title: "Primary Client Video Edits Completed & Confirmed",
    track: "EDITING_PRODUCTION",
    recommendedStage: "FINAL_OUT",
    isPieceWork: false,
    description:
      "Finalize primary fixed-client video edits by Thursday EOD and route for Admin + Client approval.",
  },
  {
    slot: "FRI_PIECE_WORK_SHOOT",
    dayLabel: "Friday",
    title: "Friday Piece Work Shoot & Next-Week Content Prep",
    track: "EDITING_PRODUCTION",
    recommendedStage: "SHOOT",
    isPieceWork: true,
    description:
      "Conduct dedicated Friday piece work shoot; allocate remaining bandwidth to next week's content & pre-production.",
  },
  {
    slot: "SAT_DELIVERY_REPORT_EOD",
    dayLabel: "Saturday (EOD)",
    title: "Piece Work Edits, Plan Confirmation & Weekly Metrics",
    track: "PERFORMANCE_ANALYSIS",
    recommendedStage: "SCHEDULING",
    isPieceWork: true,
    description:
      "Complete piece work edits, secure client confirmations, lock next week's pre-prod assets, and compile client performance metrics.",
  },
  {
    slot: "WEEK3_ANALYTICS_HANDOVER",
    dayLabel: "Week 3 (Content Month)",
    title: "Monthly Performance Report & Content Plan Handover",
    track: "PERFORMANCE_ANALYSIS",
    recommendedStage: "CONTENT_CONFIRMATION",
    isPieceWork: false,
    description:
      "3rd week Content Month milestone: hand over monthly analytical performance report and upcoming monthly content plan to client.",
  },
];

export function getClientGroupMeta(
  code: string | null | undefined
): ClientGroupMeta | null {
  if (!code) return null;
  return CLIENT_GROUP_OPTIONS.find((g) => g.code === code) ?? null;
}

export function getOperationalTrackMeta(
  key: string | null | undefined
): OperationalTrackMeta | null {
  if (!key) return null;
  return OPERATIONAL_TRACKS.find((t) => t.key === key) ?? null;
}

export function getCadenceSlotMeta(
  slot: string | null | undefined
): SopCadenceDefinition | null {
  if (!slot) return null;
  return SOP_WEEKLY_CADENCE.find((c) => c.slot === slot) ?? null;
}

export type StandardWorkflowStageKey =
  | "PROFILE_OPTIMIZATION"
  | "CONTENT_PREPARATION"
  | "CONTENT_CONFIRMATION"
  | "PRE_PRODUCTION"
  | "SHOOT"
  | "EDIT"
  | "FINAL_OUT"
  | "SCHEDULING";

export interface WorkflowStageDefinition {
  key: StandardWorkflowStageKey;
  order: number;
  label: string;
  description: string;
  isApprovalGate: boolean;
}

export interface SubActivityItem {
  key: string;
  label: string;
  done: boolean;
  updatedAt?: string | null;
}

export type OutOfScopeCode =
  | "EXTRA_SHOOT_DAY"
  | "EXTRA_LOCATION_OVER_4KM"
  | "EXTRA_EQUIPMENT"
  | "TALENT_MODEL_COST"
  | "EXTRA_DELIVERABLES"
  | "LATE_RESCHEDULE_UNDER_7D"
  | "EXTRA_REVISION_ROUND";

export interface OutOfScopeFlag {
  code: OutOfScopeCode;
  label: string;
  notes?: string | null;
  flaggedAt?: string | null;
}

export interface ClientProductionPolicy {
  shootDaysPerMonth: number;
  includedReels: number;
  includedPosters: number;
  includedLocations: number;
  onDemandMaxLocations: number;
  locationRadiusKm: number;
  baseEquipment: string;
  includedRevisionRounds: number;
  quickRefMinorRevisionsNote: string;
  approvalWindowHours: number;
  rescheduleNoticeDays: number;
}

export const OUT_OF_SCOPE_OPTIONS: readonly {
  code: OutOfScopeCode;
  label: string;
  description: string;
}[] = [
  {
    code: "EXTRA_SHOOT_DAY",
    label: "Extra Shoot Day",
    description: "Beyond the included 1 production day per Content Month.",
  },
  {
    code: "EXTRA_LOCATION_OVER_4KM",
    label: "Additional Location (> 4 km)",
    description: "Location outside the included practical shoot location / > 4 km travel.",
  },
  {
    code: "EXTRA_EQUIPMENT",
    label: "Extra Equipment",
    description: "Gear beyond the base camera + microphone production kit.",
  },
  {
    code: "TALENT_MODEL_COST",
    label: "Talent / Model Cost",
    description: "External actors, models, presenters, or studio/talent fees.",
  },
  {
    code: "EXTRA_DELIVERABLES",
    label: "Deliverables Beyond Scope",
    description: "Additional reels/posters beyond the standard 4 reels + 4 posters package.",
  },
  {
    code: "LATE_RESCHEDULE_UNDER_7D",
    label: "Reschedule < 7 Days Notice",
    description: "Shoot date change requested with less than 1 week notice (Content Month stays fixed).",
  },
  {
    code: "EXTRA_REVISION_ROUND",
    label: "Extra Revision Round",
    description: "Revisions exceeding the included review rounds.",
  },
];

export const STANDARD_PRODUCTION_POLICY: ClientProductionPolicy = {
  shootDaysPerMonth: 1,
  includedReels: 4,
  includedPosters: 4,
  includedLocations: 1,
  onDemandMaxLocations: 2,
  locationRadiusKm: 4,
  baseEquipment: "Camera + Microphone",
  includedRevisionRounds: 2,
  quickRefMinorRevisionsNote:
    "Standard policy allows 2 review/revision rounds (Quick Reference also notes 3 minor revisions; configurable per client without blocking workflow).",
  approvalWindowHours: 24,
  rescheduleNoticeDays: 7,
};

export function getDefaultProductionPolicy(
  tier?: ClientPlanTier | null
): ClientProductionPolicy {
  if (tier === "MOMENTUM") {
    return {
      ...STANDARD_PRODUCTION_POLICY,
      includedReels: 2,
      includedPosters: 3,
    };
  }
  if (tier === "AUTHORITY") {
    return {
      ...STANDARD_PRODUCTION_POLICY,
      shootDaysPerMonth: 2,
      includedReels: 5,
      includedPosters: 4,
    };
  }
  return { ...STANDARD_PRODUCTION_POLICY };
}

export function resolveClientProductionPolicy(
  tier: ClientPlanTier | null | undefined,
  override?: Partial<ClientProductionPolicy> | null
): ClientProductionPolicy {
  const base = getDefaultProductionPolicy(tier);
  if (!override) return base;
  return {
    shootDaysPerMonth:
      typeof override.shootDaysPerMonth === "number" && override.shootDaysPerMonth >= 0
        ? override.shootDaysPerMonth
        : base.shootDaysPerMonth,
    includedReels:
      typeof override.includedReels === "number" && override.includedReels >= 0
        ? override.includedReels
        : base.includedReels,
    includedPosters:
      typeof override.includedPosters === "number" && override.includedPosters >= 0
        ? override.includedPosters
        : base.includedPosters,
    includedLocations:
      typeof override.includedLocations === "number" && override.includedLocations >= 0
        ? override.includedLocations
        : base.includedLocations,
    onDemandMaxLocations:
      typeof override.onDemandMaxLocations === "number" &&
      override.onDemandMaxLocations >= 0
        ? override.onDemandMaxLocations
        : base.onDemandMaxLocations,
    locationRadiusKm:
      typeof override.locationRadiusKm === "number" && override.locationRadiusKm >= 0
        ? override.locationRadiusKm
        : base.locationRadiusKm,
    baseEquipment:
      typeof override.baseEquipment === "string" && override.baseEquipment.trim()
        ? override.baseEquipment.trim()
        : base.baseEquipment,
    includedRevisionRounds:
      typeof override.includedRevisionRounds === "number" &&
      override.includedRevisionRounds >= 1
        ? override.includedRevisionRounds
        : base.includedRevisionRounds,
    quickRefMinorRevisionsNote:
      typeof override.quickRefMinorRevisionsNote === "string" &&
      override.quickRefMinorRevisionsNote.trim()
        ? override.quickRefMinorRevisionsNote.trim()
        : base.quickRefMinorRevisionsNote,
    approvalWindowHours:
      typeof override.approvalWindowHours === "number" &&
      override.approvalWindowHours >= 1
        ? override.approvalWindowHours
        : base.approvalWindowHours,
    rescheduleNoticeDays:
      typeof override.rescheduleNoticeDays === "number" &&
      override.rescheduleNoticeDays >= 0
        ? override.rescheduleNoticeDays
        : base.rescheduleNoticeDays,
  };
}

export const STANDARD_WORKFLOW_STAGES: readonly WorkflowStageDefinition[] = [
  {
    key: "PROFILE_OPTIMIZATION",
    order: 1,
    label: "Profile Optimization",
    description: "Audit bios, highlights, links, and brand positioning across channels.",
    isApprovalGate: false,
  },
  {
    key: "CONTENT_PREPARATION",
    order: 2,
    label: "Content Preparation",
    description: "Concept/poster prep, client confirmation, designing, edits, and scheduling prep.",
    isApprovalGate: false,
  },
  {
    key: "CONTENT_CONFIRMATION",
    order: 3,
    label: "Content Confirmation",
    description: "Lock monthly scripts, hooks, shot lists, and deliverable calendar.",
    isApprovalGate: false,
  },
  {
    key: "PRE_PRODUCTION",
    order: 4,
    label: "Pre-production",
    description: "Locations, talent, props, crew, and shoot logistics readiness.",
    isApprovalGate: false,
  },
  {
    key: "SHOOT",
    order: 5,
    label: "Shoot",
    description: "Principal photography and video capture.",
    isApprovalGate: false,
  },
  {
    key: "EDIT",
    order: 6,
    label: "Edit",
    description: "Post-production, color grade, sound, motion graphics, and captions.",
    isApprovalGate: false,
  },
  {
    key: "FINAL_OUT",
    order: 7,
    label: "Final Out",
    description: "Primary approval checkpoint: strict Admin approval followed by Client sign-off.",
    isApprovalGate: true,
  },
  {
    key: "SCHEDULING",
    order: 8,
    label: "Scheduling",
    description: "Queue approved final assets for publishing according to rollout dates.",
    isApprovalGate: false,
  },
];

export const DEFAULT_CONTENT_PREP_SUBACTIVITIES: readonly Omit<
  SubActivityItem,
  "updatedAt"
>[] = [
  {
    key: "poster_concept_prep",
    label: "Poster & Concept Prep",
    done: false,
  },
  {
    key: "client_confirmation",
    label: "Client Confirmation",
    done: false,
  },
  {
    key: "designing",
    label: "Designing",
    done: false,
  },
  {
    key: "approval_edits",
    label: "Approval & Edits",
    done: false,
  },
  {
    key: "scheduling_prep",
    label: "Scheduling Prep",
    done: false,
  },
];

export const PLAN_TIER_META: Record<
  ClientPlanTier,
  {
    label: string;
    tagline: string;
    idealFor: string;
    deliverables: string;
    deliverableRangeLabel: string;
    deliverableMinCount: number | null;
    deliverableMaxCount: number | null;
    contentFocus: string;
    startingPriceInr: number;
  }
> = {
  MOMENTUM: {
    label: "Momentum Plan",
    tagline: "Presence",
    idealFor: "Local businesses & startups",
    deliverables: "Structured monthly visibility & clean professional presence",
    deliverableRangeLabel: "4–5 contents (videos & posters)",
    deliverableMinCount: 4,
    deliverableMaxCount: 5,
    contentFocus: "Premium visibility without complex storytelling",
    startingPriceInr: 15000,
  },
  GROWTH: {
    label: "Growth Plan",
    tagline: "Performance",
    idealFor: "Growing brands seeking stronger positioning",
    deliverables: "Strategic performance content built around business goals",
    deliverableRangeLabel: "6–8 contents (videos & posters)",
    deliverableMinCount: 6,
    deliverableMaxCount: 8,
    contentFocus: "Audience engagement where dynamic storytelling begins",
    startingPriceInr: 35000,
  },
  AUTHORITY: {
    label: "Authority Plan",
    tagline: "Perception",
    idealFor: "Established, premium, and luxury niches",
    deliverables: "Exceptional, high-touch custom campaign production",
    deliverableRangeLabel: "8+ contents (videos & posters)",
    deliverableMinCount: 8,
    deliverableMaxCount: null,
    contentFocus: "Deep narrative designed to influence market perception",
    startingPriceInr: 75000,
  },
  CUSTOM: {
    label: "Custom Plan",
    tagline: "Bespoke Campaigns",
    idealFor: "Event, seasonal, or specialized multi-format campaigns",
    deliverables: "Flexible stages, deliverables, and custom rollout schedules",
    deliverableRangeLabel: "Custom deliverables & campaign milestones",
    deliverableMinCount: null,
    deliverableMaxCount: null,
    contentFocus: "Tailored campaign lifecycle configured per client brief",
    startingPriceInr: 0,
  },
};

export function getStageLabel(stageKey: string | null | undefined): string {
  if (!stageKey) return "Unstaged";
  const match = STANDARD_WORKFLOW_STAGES.find((s) => s.key === stageKey);
  if (match) return match.label;
  return stageKey
    .toLowerCase()
    .split("_")
    .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : ""))
    .join(" ");
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function formatDateYmd(
  year: number,
  month1To12: number,
  day: number
): string {
  const d = new Date(Date.UTC(year, month1To12 - 1, day));
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(
    d.getUTCDate()
  )}`;
}

export function getDaysInMonth(year: number, month1To12: number): number {
  return new Date(Date.UTC(year, month1To12, 0)).getUTCDate();
}

/**
 * Returns the last calendar day (YYYY-MM-DD) of the displayed month.
 * Clicking this cell on the end-client calendar opens the overview for the NEXT month.
 */
export function getLastDayOfMonthYmd(year: number, month1To12: number): string {
  const lastDay = getDaysInMonth(year, month1To12);
  return formatDateYmd(year, month1To12, lastDay);
}

/**
 * Given (year, month1To12), returns the next calendar month & year.
 */
export function getNextMonthPeriod(
  year: number,
  month1To12: number
): { year: number; month: number } {
  if (month1To12 === 12) {
    return { year: year + 1, month: 1 };
  }
  return { year, month: month1To12 + 1 };
}

/**
 * Returns the approvalAnchorDate (YYYY-MM-DD) for a target plan month,
 * which is the last day of the month immediately preceding (targetYear, targetMonth).
 */
export function getApprovalAnchorDateForTargetMonth(
  targetYear: number,
  targetMonth: number
): string {
  return formatDateYmd(targetYear, targetMonth - 1, 0);
}

/**
 * Computes the rollout date (YYYY-MM-DD) for a given weekNumber (1-based) in (targetYear, targetMonth).
 * Rule:
 * - Week 1: Saturday (6)
 * - Week 2: Sunday (0)
 * - Week 3: Monday (1)
 * - Week 4: Tuesday (2)
 * - Week N: weekday = (6 + (N - 1)) % 7, resetting to Saturday on a new month.
 */
export function getRolloutDateForWeek(
  targetYear: number,
  targetMonth: number,
  weekNumber: number
): string {
  const safeWeek = Math.max(1, weekNumber);
  const targetWeekday = (6 + (safeWeek - 1)) % 7;
  const firstDayWeekday = new Date(
    Date.UTC(targetYear, targetMonth - 1, 1)
  ).getUTCDay();

  const offsetToFirstMatch = (targetWeekday - firstDayWeekday + 7) % 7;
  const scheduledDay = 1 + offsetToFirstMatch + (safeWeek - 1) * 7;
  const maxDays = getDaysInMonth(targetYear, targetMonth);

  return formatDateYmd(targetYear, targetMonth, Math.min(scheduledDay, maxDays));
}

const SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

export function parseYmdUtcMs(ymd: string | null | undefined): number | null {
  if (!ymd) return null;
  const clean = ymd.slice(0, 10);
  const parts = clean.split("-").map(Number);
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return null;
  return Date.UTC(parts[0], parts[1] - 1, parts[2]);
}

export function addDaysYmd(ymd: string, deltaDays: number): string {
  const ms = parseYmdUtcMs(ymd);
  if (ms === null) return ymd;
  const d = new Date(ms + deltaDays * 86_400_000);
  return formatDateYmd(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

export function formatShortDateLabel(ymd: string | null | undefined): string {
  const ms = parseYmdUtcMs(ymd);
  if (ms === null) return ymd ?? "";
  const d = new Date(ms);
  return `${d.getUTCDate()} ${SHORT_MONTHS[d.getUTCMonth()]}`;
}

export function formatContentCycleRange(
  startDate: string | null | undefined,
  endDate: string | null | undefined,
  fallbackLabel?: string
): string {
  const sMs = parseYmdUtcMs(startDate);
  const eMs = parseYmdUtcMs(endDate);
  if (sMs !== null && eMs !== null) {
    const sd = new Date(sMs);
    const ed = new Date(eMs);
    if (sd.getUTCFullYear() === ed.getUTCFullYear()) {
      return `${formatShortDateLabel(startDate)} - ${formatShortDateLabel(endDate)}`;
    }
    return `${formatShortDateLabel(startDate)} ${sd.getUTCFullYear()} - ${formatShortDateLabel(endDate)} ${ed.getUTCFullYear()}`;
  }
  return fallbackLabel || "Unscheduled Cycle";
}

/**
 * Computes the 1-based Content Month week number for `targetYmd` relative to a client's `cycleStartYmd`.
 * Returns null if dates are invalid or target precedes cycle start.
 */
export function getContentCycleWeekNumber(
  targetYmd: string | null | undefined,
  cycleStartYmd: string | null | undefined
): number | null {
  const tMs = parseYmdUtcMs(targetYmd);
  const sMs = parseYmdUtcMs(cycleStartYmd);
  if (tMs === null || sMs === null) return null;
  const diffDays = Math.floor((tMs - sMs) / 86_400_000);
  if (diffDays < 0) return null;
  return Math.floor(diffDays / 7) + 1;
}

/**
 * Returns the 3rd-week milestone window (days +14..+20 from cycle start)
 * for monthly performance report & next content plan handover per the SOP.
 */
export function getWeek3HandoverWindow(
  cycleStartYmd: string | null | undefined
): { startDate: string; endDate: string } | null {
  const sMs = parseYmdUtcMs(cycleStartYmd);
  if (sMs === null || !cycleStartYmd) return null;
  const clean = cycleStartYmd.slice(0, 10);
  return {
    startDate: addDaysYmd(clean, 14),
    endDate: addDaysYmd(clean, 20),
  };
}

/**
 * Returns all YYYY-MM-DD dates in [startDate..endDate] (capped at 62 days for safe calendar rendering).
 */
export function buildCrossMonthCycleDates(
  startDate: string,
  endDate: string
): string[] {
  const sMs = parseYmdUtcMs(startDate);
  const eMs = parseYmdUtcMs(endDate);
  if (sMs === null || eMs === null || eMs < sMs) return [];
  const totalDays = Math.min(62, Math.floor((eMs - sMs) / 86_400_000) + 1);
  const cleanStart = startDate.slice(0, 10);
  const out: string[] = [];
  for (let i = 0; i < totalDays; i++) {
    out.push(addDaysYmd(cleanStart, i));
  }
  return out;
}

export function getWeekdayNameUtc(ymd: string): string {
  const ms = parseYmdUtcMs(ymd);
  if (ms === null) return "";
  const names = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  return names[new Date(ms).getUTCDay()] ?? "";
}

export function getUtcDayOfWeek(ymd: string): number | null {
  const ms = parseYmdUtcMs(ymd);
  if (ms === null) return null;
  return new Date(ms).getUTCDay();
}
