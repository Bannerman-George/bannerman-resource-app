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

export type CycleType = "CONTENT_CYCLE" | "PRODUCTION_SCHEDULING_CYCLE";

export type ClientSlotGroup = "GROUP_A" | "GROUP_B" | "GROUP_C" | "GROUP_D";
export type SlotCode = "S1" | "S2" | "S1_S2";

export interface SopSlotGroupDef {
  code: ClientSlotGroup;
  label: string;
  weekNumber: 1 | 2 | 3 | 4;
  shortTag: string;
}

export const SOP_SLOT_GROUPS: readonly SopSlotGroupDef[] = [
  { code: "GROUP_A", label: "Group A", weekNumber: 1, shortTag: "A (W1)" },
  { code: "GROUP_B", label: "Group B", weekNumber: 2, shortTag: "B (W2)" },
  { code: "GROUP_C", label: "Group C", weekNumber: 3, shortTag: "C (W3)" },
  { code: "GROUP_D", label: "Group D", weekNumber: 4, shortTag: "D (W4)" },
];

export const CYCLE_TYPE_OPTIONS: ReadonlyArray<{
  code: CycleType;
  label: string;
  shortLabel: string;
  description: string;
  badgeStyle: string;
}> = [
  {
    code: "CONTENT_CYCLE",
    label: "Content Cycle",
    shortLabel: "Content Cycle (T-1 Wk)",
    description:
      "T-1 week (Mon–Sat) prior to Production & Scheduling Cycle · Content Writer prep, approval windows & production handover.",
    badgeStyle:
      "border-violet-300 bg-violet-50 text-violet-800 dark:border-violet-700 dark:bg-violet-950/50 dark:text-violet-300",
  },
  {
    code: "PRODUCTION_SCHEDULING_CYCLE",
    label: "Production & Scheduling Cycle",
    shortLabel: "Production & Scheduling",
    description:
      "28-day Mon–Sun cycle boundary (Mon–Sat operational shoots & execution, Final Out & publishing rollout).",
    badgeStyle:
      "border-[#4C499E]/30 bg-[#EEF2FF] text-[#4C499E] dark:border-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300",
  },
];

export function normalizeCycleType(raw: string | null | undefined): CycleType {
  return raw?.trim().toUpperCase() === "CONTENT_CYCLE"
    ? "CONTENT_CYCLE"
    : "PRODUCTION_SCHEDULING_CYCLE";
}

export function getCycleTypeMeta(raw: string | null | undefined) {
  const code = normalizeCycleType(raw);
  return (
    CYCLE_TYPE_OPTIONS.find((opt) => opt.code === code) ?? CYCLE_TYPE_OPTIONS[1]
  );
}

export type CadenceSlotKey =
  | "CONTENT_CYCLE_PREP"
  | "CONTENT_CYCLE_REVIEW_WINDOW"
  | "CONTENT_CYCLE_FINAL_APPROVAL"
  | "CONTENT_CYCLE_HANDOVER"
  | "MON_TUE_PERMANENT_SHOOT"
  | "WED_PLAN_INITIATION"
  | "THU_PIECE_WORK_PREP"
  | "THU_PRIMARY_EDIT_EOD"
  | "FRI_PIECE_WORK_SHOOT"
  | "SAT_DELIVERY_REPORT_EOD"
  | "WEEK3_ANALYTICS_HANDOVER"
  | "WEEK1_WAVE1_PREP"
  | "WEEK1_WAVE2_PREP"
  | "WEEK3_SAT_STRATEGY"
  | "WEEK4_NEXT_CYCLE_WAVE1"
  | "WEEK4_NEXT_CYCLE_WAVE2"
  | "WEEK4_SAT_CLOSEOUT";

export type ProductionCategory =
  | "MONTHLY_SHOOT"
  | "GROWTH_SHOOT"
  | "PIECE_WORK"
  | "EXTRA_SHOOT";

export type WaveType = "WAVE_1" | "WAVE_2" | "MILESTONE" | "MONTHLY_PLAN";

export type TaskExceptionStatus =
  | "BLOCKED"
  | "OVERDUE"
  | "AWAITING_CLIENT"
  | "AWAITING_INTERNAL_REVIEW"
  | "RESCHEDULED"
  | "CANCELLED";

export type DelayAttribution =
  | "NONE"
  | "CLIENT_DELAY"
  | "INTERNAL_DELAY"
  | "HOLIDAY_SHIFT";

export type ReminderStage =
  | "NONE"
  | "INITIAL_RELEASE"
  | "PRIOR_24H"
  | "DUE_DATE"
  | "OVERDUE";

export type ExecutionStatusCode =
  | "HAVENT_INITIATED"
  | "IN_PROGRESS"
  | "SENT_FOR_REVIEW"
  | "PENDING"
  | "IN_REVIEW"
  | "COMPLETE";

export function normalizeExecutionStatus(
  status: string | null | undefined
): "HAVENT_INITIATED" | "IN_PROGRESS" | "SENT_FOR_REVIEW" | "COMPLETE" {
  switch (status) {
    case "COMPLETE":
      return "COMPLETE";
    case "SENT_FOR_REVIEW":
    case "IN_REVIEW":
      return "SENT_FOR_REVIEW";
    case "IN_PROGRESS":
    case "PENDING":
      return "IN_PROGRESS";
    default:
      return "HAVENT_INITIATED";
  }
}

export function getExecutionStatusMeta(status: string | null | undefined) {
  const canonical = normalizeExecutionStatus(status);
  switch (canonical) {
    case "COMPLETE":
      return {
        canonical,
        label: "COMPLETE",
        badgeStyle: "border-emerald-200 bg-emerald-50 text-emerald-700",
      };
    case "SENT_FOR_REVIEW":
      return {
        canonical,
        label: "SENT_FOR_REVIEW",
        badgeStyle: "border-amber-200 bg-amber-50 text-amber-800",
      };
    case "IN_PROGRESS":
      return {
        canonical,
        label: "IN_PROGRESS",
        badgeStyle: "border-[#4C499E]/30 bg-[#EEF2FF] text-[#4C499E]",
      };
    default:
      return {
        canonical,
        label: "HAVENT_INITIATED",
        badgeStyle: "border-slate-200 bg-slate-100 text-slate-600",
      };
  }
}

export type EmployeeRoleScope =
  | "BRAND_STRATEGIST"
  | "MARKETING_STRATEGIST"
  | "SOCIAL_MEDIA_MANAGER"
  | "DESIGNER_L1"
  | "DESIGNER_L2"
  | "CONTENT_WRITER"
  | "PRODUCTION_MANAGER"
  | "VIDEOGRAPHER"
  | "VIDEO_EDITOR";

export const EMPLOYEE_ROLE_SCOPE_OPTIONS: readonly {
  code: EmployeeRoleScope;
  label: string;
  shortLabel: string;
  description: string;
  badgeStyle: string;
  legacyTrack: OperationalTrackKey | null;
}[] = [
  {
    code: "BRAND_STRATEGIST",
    label: "Brand Strategist",
    shortLabel: "Brand Strategist",
    description:
      "Brand positioning, profile optimization, content pillars, and next-cycle Wave 1 strategy.",
    badgeStyle: "border-purple-200 bg-purple-50 text-purple-800",
    legacyTrack: "CONTENT_STRATEGY",
  },
  {
    code: "MARKETING_STRATEGIST",
    label: "Marketing Strategist",
    shortLabel: "Marketing Strategist",
    description:
      "Campaign strategy, Wave performance analysis, Week 3 strategic direction, and funnel alignment.",
    badgeStyle: "border-cyan-200 bg-cyan-50 text-cyan-800",
    legacyTrack: "PERFORMANCE_ANALYSIS",
  },
  {
    code: "SOCIAL_MEDIA_MANAGER",
    label: "Social Media Manager",
    shortLabel: "Social Media Mgr",
    description:
      "Client approval windows, content confirmation, rollout scheduling, reminders, and cycle closeout.",
    badgeStyle: "border-emerald-200 bg-emerald-50 text-emerald-800",
    legacyTrack: "PERFORMANCE_ANALYSIS",
  },
  {
    code: "DESIGNER_L1",
    label: "Designer L1",
    shortLabel: "Designer L1",
    description:
      "Standard posters, carousels, thumbnails, and supporting visual deliverables.",
    badgeStyle: "border-fuchsia-200 bg-fuchsia-50 text-fuchsia-800",
    legacyTrack: "BASIC_DESIGNING",
  },
  {
    code: "DESIGNER_L2",
    label: "Designer L2",
    shortLabel: "Designer L2",
    description:
      "Senior campaign key visuals, brand kits, multi-slide motion posters, and L2 design QA.",
    badgeStyle: "border-pink-200 bg-pink-50 text-pink-800",
    legacyTrack: "BASIC_DESIGNING",
  },
  {
    code: "CONTENT_WRITER",
    label: "Content Writer",
    shortLabel: "Content Writer",
    description:
      "Hooks, video scripts, captions, Wave 1 & Wave 2 copy preparation, and content briefs.",
    badgeStyle: "border-indigo-200 bg-indigo-50 text-indigo-800",
    legacyTrack: "CONTENT_STRATEGY",
  },
  {
    code: "PRODUCTION_MANAGER",
    label: "Production Manager",
    shortLabel: "Prod Manager",
    description:
      "Pre-production logistics, locations, equipment readiness, crew coordination, and Final Out QA.",
    badgeStyle: "border-amber-200 bg-amber-50 text-amber-800",
    legacyTrack: "EDITING_PRODUCTION",
  },
  {
    code: "VIDEOGRAPHER",
    label: "Videographer",
    shortLabel: "Videographer",
    description:
      "Monthly retainer shoots, Growth shoots, extra shoots, and Friday piece-work filming.",
    badgeStyle: "border-orange-200 bg-orange-50 text-orange-800",
    legacyTrack: "EDITING_PRODUCTION",
  },
  {
    code: "VIDEO_EDITOR",
    label: "Video Editor",
    shortLabel: "Video Editor",
    description:
      "Post-production reels and video editing, client revision cuts, and Thursday EOD edit delivery.",
    badgeStyle: "border-rose-200 bg-rose-50 text-rose-800",
    legacyTrack: "EDITING_PRODUCTION",
  },
];

export const VALID_EMPLOYEE_ROLE_SCOPES = new Set<EmployeeRoleScope>(
  EMPLOYEE_ROLE_SCOPE_OPTIONS.map((o) => o.code)
);

const LEGACY_ROLE_SCOPE_EXPANSION: Record<string, readonly EmployeeRoleScope[]> = {
  CONTENT_WRITING: ["CONTENT_WRITER", "BRAND_STRATEGIST"],
  CONTENT_STRATEGY: ["CONTENT_WRITER", "BRAND_STRATEGIST"],
  EDITING_AND_PRODUCTION: ["PRODUCTION_MANAGER", "VIDEOGRAPHER", "VIDEO_EDITOR"],
  EDITING_PRODUCTION: ["PRODUCTION_MANAGER", "VIDEOGRAPHER", "VIDEO_EDITOR"],
  DESIGNING: ["DESIGNER_L1", "DESIGNER_L2"],
  BASIC_DESIGNING: ["DESIGNER_L1", "DESIGNER_L2"],
  PERFORMANCE_ANALYST: ["MARKETING_STRATEGIST", "SOCIAL_MEDIA_MANAGER"],
  PERFORMANCE_ANALYSIS: ["MARKETING_STRATEGIST", "SOCIAL_MEDIA_MANAGER"],
  ADMIN_OPERATIONS: ["PRODUCTION_MANAGER", "SOCIAL_MEDIA_MANAGER"],
};

export function expandRoleScopeToken(rawToken: string): EmployeeRoleScope[] {
  const clean = rawToken.trim().toUpperCase();
  if (VALID_EMPLOYEE_ROLE_SCOPES.has(clean as EmployeeRoleScope)) {
    return [clean as EmployeeRoleScope];
  }
  const legacy = LEGACY_ROLE_SCOPE_EXPANSION[clean];
  return legacy ? [...legacy] : [];
}

export function isValidOrLegacyRoleScope(rawToken: string): boolean {
  const clean = rawToken.trim().toUpperCase();
  return (
    VALID_EMPLOYEE_ROLE_SCOPES.has(clean as EmployeeRoleScope) ||
    Object.prototype.hasOwnProperty.call(LEGACY_ROLE_SCOPE_EXPANSION, clean)
  );
}

export function getEmployeeRoleScopeMeta(code: string | null | undefined) {
  if (!code) return null;
  const clean = code.trim().toUpperCase();
  const direct = EMPLOYEE_ROLE_SCOPE_OPTIONS.find((o) => o.code === clean);
  if (direct) return direct;
  const expanded = LEGACY_ROLE_SCOPE_EXPANSION[clean];
  if (expanded && expanded.length > 0) {
    return (
      EMPLOYEE_ROLE_SCOPE_OPTIONS.find((o) => o.code === expanded[0]) ?? null
    );
  }
  return null;
}

export function legacyTrackToRoleScope(
  track: string | null | undefined
): EmployeeRoleScope | null {
  if (!track) return null;
  const clean = track.trim().toUpperCase();
  if (VALID_EMPLOYEE_ROLE_SCOPES.has(clean as EmployeeRoleScope)) {
    return clean as EmployeeRoleScope;
  }
  switch (clean) {
    case "CONTENT_STRATEGY":
      return "CONTENT_WRITER";
    case "EDITING_PRODUCTION":
      return "VIDEO_EDITOR";
    case "BASIC_DESIGNING":
      return "DESIGNER_L1";
    case "PERFORMANCE_ANALYSIS":
      return "SOCIAL_MEDIA_MANAGER";
    default:
      return null;
  }
}

export function roleScopeToLegacyTrack(
  scope: EmployeeRoleScope | null | undefined
): OperationalTrackKey | null {
  if (!scope) return null;
  return getEmployeeRoleScopeMeta(scope)?.legacyTrack ?? null;
}

export function normalizeEmployeeRoleScopes(
  rawScopes: unknown,
  legacyStaffTrack?: string | null
): EmployeeRoleScope[] {
  const result = new Set<EmployeeRoleScope>();
  if (Array.isArray(rawScopes)) {
    for (const item of rawScopes) {
      if (typeof item === "string") {
        for (const mapped of expandRoleScopeToken(item)) {
          result.add(mapped);
        }
      }
    }
  }
  if (result.size === 0 && legacyStaffTrack) {
    for (const mapped of expandRoleScopeToken(legacyStaffTrack)) {
      result.add(mapped);
    }
  }
  return Array.from(result);
}

export function getRequiredRoleForTask(input: {
  requiredRole?: string | null;
  cycleType?: string | null;
  stageKey?: string | null;
  operationalTrack?: string | null;
  contentType?: string | null;
  cadenceSlot?: string | null;
  approverRole?: string | null;
  title?: string | null;
  productionCategory?: string | null;
  isPieceWork?: boolean | null;
}): EmployeeRoleScope {
  if (
    input.cycleType === "CONTENT_CYCLE" ||
    input.cadenceSlot?.startsWith("CONTENT_CYCLE_")
  ) {
    return "CONTENT_WRITER";
  }

  if (input.requiredRole) {
    const clean = input.requiredRole.trim().toUpperCase() as EmployeeRoleScope;
    if (VALID_EMPLOYEE_ROLE_SCOPES.has(clean)) {
      return clean;
    }
  }

  const typeLower = (input.contentType ?? "").trim().toLowerCase();
  const titleLower = (input.title ?? "").trim().toLowerCase();
  const combinedText = `${typeLower} ${titleLower}`.trim();

  // Handle legacy DESIGNING token or poster/visual deliverables -> Designer L1 / Designer L2
  const isDesignContext =
    input.requiredRole?.trim().toUpperCase() === "DESIGNING" ||
    input.operationalTrack === "BASIC_DESIGNING" ||
    typeLower.includes("poster") ||
    typeLower.includes("graphic") ||
    typeLower.includes("design") ||
    typeLower.includes("carousel") ||
    typeLower.includes("thumbnail") ||
    typeLower.includes("static") ||
    typeLower.includes("visual");

  if (isDesignContext) {
    if (
      combinedText.includes("l2") ||
      combinedText.includes("senior") ||
      combinedText.includes("brand kit") ||
      combinedText.includes("key visual") ||
      combinedText.includes("campaign master")
    ) {
      return "DESIGNER_L2";
    }
    return "DESIGNER_L1";
  }

  // Handle legacy role tokens deterministically using stage/cadence context
  const legacyReq = input.requiredRole?.trim().toUpperCase();
  if (legacyReq === "EDITING_AND_PRODUCTION") {
    if (
      input.stageKey === "SHOOT" ||
      input.isPieceWork ||
      input.cadenceSlot === "FRI_PIECE_WORK_SHOOT" ||
      input.cadenceSlot === "MON_TUE_PERMANENT_SHOOT" ||
      input.productionCategory === "EXTRA_SHOOT"
    ) {
      return "VIDEOGRAPHER";
    }
    if (input.stageKey === "PRE_PRODUCTION" || input.stageKey === "FINAL_OUT") {
      return "PRODUCTION_MANAGER";
    }
    return "VIDEO_EDITOR";
  }
  if (legacyReq === "PERFORMANCE_ANALYST") {
    if (
      input.cadenceSlot === "WEEK3_SAT_STRATEGY" ||
      input.cadenceSlot === "WEEK3_ANALYTICS_HANDOVER" ||
      combinedText.includes("strategy") ||
      combinedText.includes("analytics")
    ) {
      return "MARKETING_STRATEGIST";
    }
    return "SOCIAL_MEDIA_MANAGER";
  }
  if (legacyReq === "CONTENT_WRITING") {
    if (
      input.stageKey === "PROFILE_OPTIMIZATION" ||
      input.cadenceSlot === "WEEK4_NEXT_CYCLE_WAVE1" ||
      combinedText.includes("brand")
    ) {
      return "BRAND_STRATEGIST";
    }
    return "CONTENT_WRITER";
  }
  if (legacyReq === "ADMIN_OPERATIONS") {
    return input.stageKey === "SCHEDULING" ||
      input.cadenceSlot === "WEEK4_SAT_CLOSEOUT"
      ? "SOCIAL_MEDIA_MANAGER"
      : "PRODUCTION_MANAGER";
  }

  // 1. Explicit cadenceSlot / stageKey checks (higher priority than loose title keywords)
  if (
    input.cadenceSlot === "WEEK3_SAT_STRATEGY" ||
    input.cadenceSlot === "WEEK3_ANALYTICS_HANDOVER"
  ) {
    return "MARKETING_STRATEGIST";
  }

  if (
    input.stageKey === "PROFILE_OPTIMIZATION" ||
    input.cadenceSlot === "WEEK4_NEXT_CYCLE_WAVE1"
  ) {
    return "BRAND_STRATEGIST";
  }

  if (
    input.stageKey === "CONTENT_CONFIRMATION" ||
    input.stageKey === "SCHEDULING" ||
    input.cadenceSlot === "SAT_DELIVERY_REPORT_EOD" ||
    input.cadenceSlot === "WEEK4_SAT_CLOSEOUT"
  ) {
    return "SOCIAL_MEDIA_MANAGER";
  }

  if (
    input.cadenceSlot === "THU_PIECE_WORK_PREP" ||
    input.stageKey === "PRE_PRODUCTION" ||
    input.stageKey === "FINAL_OUT"
  ) {
    return "PRODUCTION_MANAGER";
  }

  if (
    input.stageKey === "SHOOT" ||
    input.cadenceSlot === "MON_TUE_PERMANENT_SHOOT" ||
    input.cadenceSlot === "FRI_PIECE_WORK_SHOOT" ||
    input.productionCategory === "EXTRA_SHOOT" ||
    (input.isPieceWork === true && input.stageKey !== "EDIT")
  ) {
    return "VIDEOGRAPHER";
  }

  if (input.stageKey === "EDIT" || input.cadenceSlot === "THU_PRIMARY_EDIT_EOD") {
    return "VIDEO_EDITOR";
  }

  if (
    input.stageKey === "CONTENT_PREPARATION" ||
    input.cadenceSlot === "WEEK1_WAVE1_PREP" ||
    input.cadenceSlot === "WED_PLAN_INITIATION" ||
    input.cadenceSlot === "WEEK4_NEXT_CYCLE_WAVE2"
  ) {
    return "CONTENT_WRITER";
  }

  // 2. Fallback keyword & operational track heuristics for free-form custom tasks
  if (
    combinedText.includes("marketing strategy") ||
    combinedText.includes("funnel") ||
    combinedText.includes("analytics")
  ) {
    return "MARKETING_STRATEGIST";
  }

  if (
    combinedText.includes("brand strategy") ||
    combinedText.includes("positioning")
  ) {
    return "BRAND_STRATEGIST";
  }

  if (
    combinedText.includes("pre-prod") ||
    combinedText.includes("logistics")
  ) {
    return "PRODUCTION_MANAGER";
  }

  if (
    input.operationalTrack === "EDITING_PRODUCTION" ||
    combinedText.includes("reel") ||
    combinedText.includes("video") ||
    combinedText.includes("edit")
  ) {
    return "VIDEO_EDITOR";
  }

  if (input.operationalTrack === "PERFORMANCE_ANALYSIS") {
    return "SOCIAL_MEDIA_MANAGER";
  }

  if (input.operationalTrack === "CONTENT_STRATEGY") {
    return "CONTENT_WRITER";
  }

  return "CONTENT_WRITER";
}

export function getDependsOnStageKey(stageKey: string | null | undefined): string | null {
  switch (stageKey) {
    case "CONTENT_CONFIRMATION":
      return "CONTENT_PREPARATION";
    case "PRE_PRODUCTION":
      return "CONTENT_CONFIRMATION";
    case "SHOOT":
      return "PRE_PRODUCTION";
    case "EDIT":
      return "SHOOT";
    case "FINAL_OUT":
      return "EDIT";
    case "SCHEDULING":
      return "FINAL_OUT";
    default:
      return null;
  }
}

export interface TaskAuditEntry {
  at: string;
  actorUsername: string;
  actorRole: string;
  action: string;
  previousDates?: {
    productionDeadline?: string | null;
    executionDate?: string | null;
    approvalDueDate?: string | null;
    publishDate?: string | null;
  };
  newDates?: {
    productionDeadline?: string | null;
    executionDate?: string | null;
    approvalDueDate?: string | null;
    publishDate?: string | null;
  };
  reason?: string | null;
  delayAttribution?: DelayAttribution | null;
}

export interface CycleCloseoutSummary {
  closedByUsername: string;
  closedAt: string;
  totalTasks: number;
  completedTasks: number;
  overdueTasks: number;
  blockedTasks: number;
  cancelledTasks: number;
  clientDelayCount: number;
  internalDelayCount: number;
  outOfScopeCount: number;
  outstandingNotes: string | null;
}

export const PRODUCTION_CATEGORY_OPTIONS: readonly {
  code: ProductionCategory;
  label: string;
  defaultHours: number;
  requiresExtraScopeReview: boolean;
}[] = [
  {
    code: "MONTHLY_SHOOT",
    label: "Monthly Shoot",
    defaultHours: 8,
    requiresExtraScopeReview: false,
  },
  {
    code: "GROWTH_SHOOT",
    label: "Growth Shoot",
    defaultHours: 10,
    requiresExtraScopeReview: false,
  },
  {
    code: "PIECE_WORK",
    label: "Piece-work",
    defaultHours: 4,
    requiresExtraScopeReview: false,
  },
  {
    code: "EXTRA_SHOOT",
    label: "Extra Shoot",
    defaultHours: 8,
    requiresExtraScopeReview: true,
  },
];

export const EXCEPTION_STATUS_OPTIONS: readonly {
  code: TaskExceptionStatus;
  label: string;
  badgeStyle: string;
}[] = [
  {
    code: "AWAITING_INTERNAL_REVIEW",
    label: "Awaiting Internal Review",
    badgeStyle: "border-[#4C499E]/30 bg-[#EEF2FF] text-[#4C499E]",
  },
  {
    code: "AWAITING_CLIENT",
    label: "Awaiting Client",
    badgeStyle: "border-amber-300 bg-amber-50 text-amber-800",
  },
  {
    code: "OVERDUE",
    label: "Client Approval Overdue",
    badgeStyle: "border-rose-300 bg-rose-50 text-rose-700",
  },
  {
    code: "BLOCKED",
    label: "Blocked",
    badgeStyle: "border-[#E06D53]/40 bg-[#E06D53]/10 text-[#B5472F]",
  },
  {
    code: "RESCHEDULED",
    label: "Rescheduled",
    badgeStyle: "border-[#D8BE18]/60 bg-[#D8BE18]/15 text-[#7A6600]",
  },
  {
    code: "CANCELLED",
    label: "Cancelled",
    badgeStyle: "border-slate-300 bg-slate-100 text-slate-600",
  },
];

export const DELAY_ATTRIBUTION_OPTIONS: readonly {
  code: DelayAttribution;
  label: string;
}[] = [
  { code: "NONE", label: "On Track / None" },
  { code: "CLIENT_DELAY", label: "Client Delay" },
  { code: "INTERNAL_DELAY", label: "Internal Delay" },
  { code: "HOLIDAY_SHIFT", label: "Holiday / Non-Op Shift" },
];

export function getExceptionStatusMeta(code: string | null | undefined) {
  if (!code) return null;
  return EXCEPTION_STATUS_OPTIONS.find((e) => e.code === code) ?? null;
}

export function getProductionCategoryLabel(code: string | null | undefined): string {
  if (!code) return "Standard";
  return PRODUCTION_CATEGORY_OPTIONS.find((c) => c.code === code)?.label ?? code;
}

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
    slot: "WEEK1_WAVE1_PREP",
    dayLabel: "Tuesday (Week N)",
    title: "Wave 1 Prep for Week N+1 (Due Friday)",
    track: "CONTENT_STRATEGY",
    recommendedStage: "CONTENT_PREPARATION",
    isPieceWork: false,
    description:
      "Prepare Wave 1 concepts, hooks, scripts, poster briefs & references for Week N+1; client approval due Friday of Week N.",
  },
  {
    slot: "WEEK1_WAVE2_PREP",
    dayLabel: "Thursday (Week N)",
    title: "Wave 2 Prep + Friday Piece-Work Pre-Prod (Due Next Tue)",
    track: "CONTENT_STRATEGY",
    recommendedStage: "PRE_PRODUCTION",
    isPieceWork: true,
    description:
      "Prepare Wave 2 for Week N+1 plus Friday piece-work scripts, requirements & pre-production; client approval due Tuesday of Week N+1.",
  },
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
    slot: "WEEK3_SAT_STRATEGY",
    dayLabel: "Week 3 Saturday",
    title: "Preliminary Performance Analysis & Next-Cycle Strategy",
    track: "PERFORMANCE_ANALYSIS",
    recommendedStage: "CONTENT_CONFIRMATION",
    isPieceWork: false,
    description:
      "Week 3 Saturday milestone: deliver preliminary performance analysis and strategic direction for next Content Month.",
  },
  {
    slot: "WEEK4_NEXT_CYCLE_WAVE1",
    dayLabel: "Week 4 Tuesday",
    title: "Next-Cycle Week 1 Wave 1 Prep (Due Week 4 Fri)",
    track: "CONTENT_STRATEGY",
    recommendedStage: "CONTENT_PREPARATION",
    isPieceWork: false,
    description:
      "Week 4 Tuesday: prepare Wave 1 concepts/scripts/briefs for next Content Month Week 1; approval due Week 4 Friday.",
  },
  {
    slot: "WEEK4_NEXT_CYCLE_WAVE2",
    dayLabel: "Week 4 Thursday",
    title: "Next-Cycle Week 1 Wave 2 Prep (Due Next Cycle Tue)",
    track: "CONTENT_STRATEGY",
    recommendedStage: "PRE_PRODUCTION",
    isPieceWork: false,
    description:
      "Week 4 Thursday: prepare Wave 2 + pre-production for next Content Month Week 1; approval due Tuesday of next cycle Week 1.",
  },
  {
    slot: "WEEK4_SAT_CLOSEOUT",
    dayLabel: "Week 4 Saturday",
    title: "Cycle Closeout, Final Reporting & Outstanding Audit",
    track: "PERFORMANCE_ANALYSIS",
    recommendedStage: "SCHEDULING",
    isPieceWork: false,
    description:
      "Week 4 Saturday: finalize cycle reporting, account for outstanding/delayed work, and complete cycle closeout.",
  },
];

export function getDefaultClientGroupForTier(
  tier?: ClientPlanTier | null
): ClientGroupCode {
  switch (tier) {
    case "GROWTH":
      return "GROUP_B";
    case "AUTHORITY":
      return "GROUP_D";
    case "CUSTOM":
      return "CUSTOM";
    default:
      return "GROUP_A";
  }
}

export function getClientGroupMeta(
  code: string | null | undefined
): ClientGroupMeta | null {
  if (!code) return null;
  return CLIENT_GROUP_OPTIONS.find((g) => g.code === code) ?? null;
}

export function groupCodeToWeekSlot(
  group: string | null | undefined
): 1 | 2 | 3 | 4 {
  switch (group?.trim().toUpperCase()) {
    case "GROUP_B":
      return 2;
    case "GROUP_C":
      return 3;
    case "GROUP_D":
      return 4;
    default:
      return 1;
  }
}

export function normalizeSlotCode(
  raw: string | null | undefined,
  planTier?: string | null
): SlotCode | null {
  const clean = raw?.trim().toUpperCase();
  if (clean === "S1" || clean === "S2" || clean === "S1_S2") {
    return clean;
  }
  if (planTier === "GROWTH") return "S1_S2";
  if (planTier === "MOMENTUM") return "S1";
  return null;
}

export interface SlotOccupantRef {
  id: number;
  name: string;
  planTier?: string | null;
  clientGroup?: string | null;
  slotCode?: string | null;
  rolloutWeekSlot?: number | null;
  isArchived?: boolean | null;
  cycleStatus?: string | null;
}

export interface SlotCellStatus {
  groupCode: ClientSlotGroup;
  groupLabel: string;
  weekNumber: 1 | 2 | 3 | 4;
  slot: "S1" | "S2";
  slotKey: string; // e.g., "GROUP_A:S1"
  linearIndex: number;
  isFree: boolean;
  occupant: {
    id: number;
    name: string;
    planTier: string;
    slotCode: SlotCode;
  } | null;
}

export function buildSlotMatrix(
  clientsList: readonly SlotOccupantRef[],
  excludeClientId?: number | null
): SlotCellStatus[] {
  const activeClients = clientsList.filter(
    (c) =>
      !c.isArchived &&
      c.cycleStatus !== "CLOSED" &&
      (excludeClientId === undefined || excludeClientId === null || c.id !== excludeClientId)
  );

  // Track slot occupation carefully across GROUP_A..GROUP_D x S1/S2
  const occupiedMap = new Map<
    string,
    { id: number; name: string; planTier: string; slotCode: SlotCode }
  >();

  for (const c of activeClients) {
    const group = c.clientGroup?.trim().toUpperCase() as ClientSlotGroup | undefined;
    if (!group || !SOP_SLOT_GROUPS.some((g) => g.code === group)) continue;
    const tier = (c.planTier ?? "MOMENTUM").toUpperCase();
    const resolvedSlot = normalizeSlotCode(c.slotCode, tier);

    if (tier === "GROWTH" || resolvedSlot === "S1_S2") {
      occupiedMap.set(`${group}:S1`, {
        id: c.id,
        name: c.name,
        planTier: tier,
        slotCode: "S1_S2",
      });
      occupiedMap.set(`${group}:S2`, {
        id: c.id,
        name: c.name,
        planTier: tier,
        slotCode: "S1_S2",
      });
    } else if (tier === "MOMENTUM" || resolvedSlot === "S1" || resolvedSlot === "S2") {
      const targetSlot: "S1" | "S2" =
        resolvedSlot === "S2"
          ? "S2"
          : resolvedSlot === "S1"
            ? "S1"
            : occupiedMap.has(`${group}:S1`)
              ? "S2"
              : "S1";
      if (!occupiedMap.has(`${group}:${targetSlot}`)) {
        occupiedMap.set(`${group}:${targetSlot}`, {
          id: c.id,
          name: c.name,
          planTier: tier,
          slotCode: targetSlot,
        });
      }
    }
  }

  const cells: SlotCellStatus[] = [];
  let idx = 0;
  for (const g of SOP_SLOT_GROUPS) {
    for (const s of ["S1", "S2"] as const) {
      const slotKey = `${g.code}:${s}`;
      const occ = occupiedMap.get(slotKey) ?? null;
      cells.push({
        groupCode: g.code,
        groupLabel: g.label,
        weekNumber: g.weekNumber,
        slot: s,
        slotKey,
        linearIndex: idx++,
        isFree: occ === null,
        occupant: occ,
      });
    }
  }
  return cells;
}

export function evaluateMomentumSlotAllocation(
  clientsList: readonly SlotOccupantRef[],
  chosenGroup: string | null | undefined,
  chosenSlot: string | null | undefined,
  excludeClientId?: number | null
): {
  ok: boolean;
  error?: string;
  chosenGroup: ClientSlotGroup;
  chosenSlot: "S1" | "S2";
  rolloutWeekSlot: 1 | 2 | 3 | 4;
  requiresFragmentationConfirmation: boolean;
  earlierEmptySlots: Array<{
    groupCode: ClientSlotGroup;
    groupLabel: string;
    slot: "S1" | "S2";
    weekNumber: 1 | 2 | 3 | 4;
  }>;
  matrix: SlotCellStatus[];
} {
  const matrix = buildSlotMatrix(clientsList, excludeClientId);
  const cleanGroup = (chosenGroup?.trim().toUpperCase() || "GROUP_A") as ClientSlotGroup;
  const cleanSlot: "S1" | "S2" =
    chosenSlot?.trim().toUpperCase() === "S2" ? "S2" : "S1";
  const target = matrix.find(
    (cell) => cell.groupCode === cleanGroup && cell.slot === cleanSlot
  );

  if (!target) {
    return {
      ok: false,
      error: "Momentum clients must choose Group A–D and Slot S1 or S2.",
      chosenGroup: "GROUP_A",
      chosenSlot: "S1",
      rolloutWeekSlot: 1,
      requiresFragmentationConfirmation: false,
      earlierEmptySlots: [],
      matrix,
    };
  }

  if (!target.isFree && target.occupant) {
    return {
      ok: false,
      error: `${target.groupLabel} ${target.slot} is already occupied by "${target.occupant.name}" (${target.occupant.planTier}). Choose another open slot.`,
      chosenGroup: cleanGroup,
      chosenSlot: cleanSlot,
      rolloutWeekSlot: target.weekNumber,
      requiresFragmentationConfirmation: false,
      earlierEmptySlots: [],
      matrix,
    };
  }

  const earlierEmptySlots = matrix
    .filter((c) => c.linearIndex < target.linearIndex && c.isFree)
    .map((c) => ({
      groupCode: c.groupCode,
      groupLabel: c.groupLabel,
      slot: c.slot,
      weekNumber: c.weekNumber,
    }));

  return {
    ok: true,
    chosenGroup: cleanGroup,
    chosenSlot: cleanSlot,
    rolloutWeekSlot: target.weekNumber,
    requiresFragmentationConfirmation: earlierEmptySlots.length > 0,
    earlierEmptySlots,
    matrix,
  };
}

export function evaluateGrowthSlotAllocation(
  clientsList: readonly SlotOccupantRef[],
  preferredGroup?: string | null,
  excludeClientId?: number | null
): {
  ok: boolean;
  blocked: boolean;
  error?: string;
  assignedGroup: ClientSlotGroup | null;
  slotCode: "S1_S2";
  rolloutWeekSlot: 1 | 2 | 3 | 4;
  freeContiguousGroups: ClientSlotGroup[];
  matrix: SlotCellStatus[];
} {
  const matrix = buildSlotMatrix(clientsList, excludeClientId);
  const freeContiguousGroups: ClientSlotGroup[] = [];
  for (const g of SOP_SLOT_GROUPS) {
    const s1 = matrix.find((c) => c.groupCode === g.code && c.slot === "S1");
    const s2 = matrix.find((c) => c.groupCode === g.code && c.slot === "S2");
    if (s1?.isFree && s2?.isFree) {
      freeContiguousGroups.push(g.code);
    }
  }

  if (freeContiguousGroups.length === 0) {
    return {
      ok: false,
      blocked: true,
      error:
        "No group has two contiguous free slots (S1 + S2). Please free two contiguous slots in one group (Group A–D) before onboarding a Growth client.",
      assignedGroup: null,
      slotCode: "S1_S2",
      rolloutWeekSlot: 1,
      freeContiguousGroups,
      matrix,
    };
  }

  const cleanPref = preferredGroup?.trim().toUpperCase() as ClientSlotGroup | undefined;
  const assignedGroup =
    cleanPref && freeContiguousGroups.includes(cleanPref)
      ? cleanPref
      : freeContiguousGroups[0];

  return {
    ok: true,
    blocked: false,
    assignedGroup,
    slotCode: "S1_S2",
    rolloutWeekSlot: groupCodeToWeekSlot(assignedGroup),
    freeContiguousGroups,
    matrix,
  };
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
    idealFor: "Growing brands seeking stronger positioning & dedicated weekly cycles",
    deliverables:
      "Strategic performance content with dedicated weekly allocation & Friday piece-work shoot integration",
    deliverableRangeLabel: "6–8 contents (videos & posters, up to 8 high-volume videos)",
    deliverableMinCount: 6,
    deliverableMaxCount: 8,
    contentFocus:
      "Audience engagement, dynamic storytelling, dedicated weekly shoot/edit rhythm & piece-work integration",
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

export function isMondayYmd(ymd: string | null | undefined): boolean {
  if (!ymd) return false;
  return getUtcDayOfWeek(ymd.slice(0, 10)) === 1;
}

export function getNextMondayYmd(ymd: string): string {
  const clean = ymd.slice(0, 10);
  const dow = getUtcDayOfWeek(clean);
  if (dow === null || dow === 1) return clean;
  const delta = (8 - dow) % 7;
  return addDaysYmd(clean, delta === 0 ? 7 : delta);
}

/**
 * Given a Monday start date (YYYY-MM-DD), returns Week 4 Sunday (startDate + 27 days),
 * defining a 28-calendar-day Mon–Sun Production & Scheduling Cycle boundary
 * (e.g., Mon 11 Jan 2027 -> Sun 7 Feb 2027), while operational shoot/execution scheduling stays Mon–Sat unless Sunday exception is enabled.
 */
export function getContentCycleEndDate(mondayStartYmd: string): string {
  return addDaysYmd(mondayStartYmd.slice(0, 10), 27);
}

/**
 * Computes the dedicated T-1 week Content Cycle (Mon–Sat, 6 operational days)
 * immediately preceding the client's Production & Scheduling Cycle start Monday,
 * skipping Sundays (unless `sundayExceptionAllowed`) and respecting configured holidays.
 */
export function getContentPrepCycleWindow(
  productionStartYmd: string | null | undefined,
  opts?: {
    sundayExceptionAllowed?: boolean;
    holidayDates?: readonly string[] | null;
  }
): {
  startDate: string;
  endDate: string;
  operationalDays: string[];
  label: string;
} | null {
  if (!productionStartYmd) return null;
  const prodStart = productionStartYmd.slice(0, 10);
  if (parseYmdUtcMs(prodStart) === null) return null;

  const nominalMon = addDaysYmd(prodStart, -7);
  const nominalSat = addDaysYmd(prodStart, -2);
  const allSpanDays = buildCrossMonthCycleDates(nominalMon, nominalSat);
  const operationalDays = allSpanDays.filter(
    (ymd) => isOperationalDate(ymd, opts).operational
  );

  const startDate = operationalDays[0] ?? nominalMon;
  const endDate = operationalDays[operationalDays.length - 1] ?? nominalSat;
  return {
    startDate,
    endDate,
    operationalDays,
    label: formatContentCycleRange(startDate, endDate),
  };
}

export interface ProjectedContentMilestone {
  key: "PREP" | "APPROVAL" | "HANDOVER";
  cadenceSlot:
    | "CONTENT_CYCLE_PREP"
    | "CONTENT_CYCLE_REVIEW_WINDOW"
    | "CONTENT_CYCLE_HANDOVER";
  label: string;
  date: string;
  weekday: string;
}

export interface ProjectedRollingCycle {
  cycleNumber: number; // 1..6
  startDate: string; // Monday
  endDate: string; // Week 4 Sunday (+27)
  timelineLabel: string;
  t1StartDate: string;
  t1EndDate: string;
  t1Label: string;
  slotTag: "S1" | "S2";
  contentMilestones: ProjectedContentMilestone[];
  week3HandoverWindow: { startDate: string; endDate: string };
}

/**
 * Computes 6 consecutive Sunday-ending 28-day Production & Scheduling Cycles
 * and their linked T-1 Content Cycles (slot-aware: S1 Tue/Thu/Fri vs S2 Thu/Fri/Sat).
 */
export function buildSixMonthRollingCycles(
  anchorStartYmd: string | null | undefined,
  opts?: {
    slotCode?: string | null;
    planTier?: string | null;
    sundayExceptionAllowed?: boolean;
    holidayDates?: readonly string[] | null;
    months?: number;
  }
): ProjectedRollingCycle[] {
  if (!anchorStartYmd) return [];
  const cleanAnchor = anchorStartYmd.slice(0, 10);
  if (parseYmdUtcMs(cleanAnchor) === null) return [];

  const totalMonths = Math.max(1, Math.min(12, opts?.months ?? 6));
  const opOpts = {
    sundayExceptionAllowed: Boolean(opts?.sundayExceptionAllowed),
    holidayDates: opts?.holidayDates ?? null,
  };
  const slotTag: "S1" | "S2" =
    normalizeSlotCode(opts?.slotCode, opts?.planTier) === "S2" ? "S2" : "S1";

  const cycles: ProjectedRollingCycle[] = [];
  for (let i = 0; i < totalMonths; i++) {
    const startDate = addDaysYmd(cleanAnchor, i * 28);
    const endDate = getContentCycleEndDate(startDate);
    const t1Window = getContentPrepCycleWindow(startDate, opOpts);
    const t1Mon = addDaysYmd(startDate, -7);
    const safeDay = (candidate: string) =>
      proposeNextValidOperationalDate(candidate, opOpts).suggestedDate;

    const milestones: ProjectedContentMilestone[] =
      slotTag === "S2"
        ? [
            {
              key: "PREP",
              cadenceSlot: "CONTENT_CYCLE_PREP",
              label: "S2 Content Prep (Thu)",
              date: safeDay(addDaysYmd(t1Mon, 3)),
              weekday: getWeekdayNameUtc(safeDay(addDaysYmd(t1Mon, 3))),
            },
            {
              key: "APPROVAL",
              cadenceSlot: "CONTENT_CYCLE_REVIEW_WINDOW",
              label: "S2 Content Approval (Fri)",
              date: safeDay(addDaysYmd(t1Mon, 4)),
              weekday: getWeekdayNameUtc(safeDay(addDaysYmd(t1Mon, 4))),
            },
            {
              key: "HANDOVER",
              cadenceSlot: "CONTENT_CYCLE_HANDOVER",
              label: "S2 Final Approval & Handover (Sat)",
              date: safeDay(addDaysYmd(t1Mon, 5)),
              weekday: getWeekdayNameUtc(safeDay(addDaysYmd(t1Mon, 5))),
            },
          ]
        : [
            {
              key: "PREP",
              cadenceSlot: "CONTENT_CYCLE_PREP",
              label: "S1 Content Prep (Tue)",
              date: safeDay(addDaysYmd(t1Mon, 1)),
              weekday: getWeekdayNameUtc(safeDay(addDaysYmd(t1Mon, 1))),
            },
            {
              key: "APPROVAL",
              cadenceSlot: "CONTENT_CYCLE_REVIEW_WINDOW",
              label: "S1 Content Approval (Thu)",
              date: safeDay(addDaysYmd(t1Mon, 3)),
              weekday: getWeekdayNameUtc(safeDay(addDaysYmd(t1Mon, 3))),
            },
            {
              key: "HANDOVER",
              cadenceSlot: "CONTENT_CYCLE_HANDOVER",
              label: "S1 Final Approval & Handover (Fri)",
              date: safeDay(addDaysYmd(t1Mon, 4)),
              weekday: getWeekdayNameUtc(safeDay(addDaysYmd(t1Mon, 4))),
            },
          ];

    const w3 = getWeek3HandoverWindow(startDate) ?? {
      startDate: addDaysYmd(startDate, 14),
      endDate: addDaysYmd(startDate, 19),
    };

    cycles.push({
      cycleNumber: i + 1,
      startDate,
      endDate,
      timelineLabel: formatContentCycleRange(startDate, endDate),
      t1StartDate: t1Window?.startDate ?? t1Mon,
      t1EndDate: t1Window?.endDate ?? addDaysYmd(t1Mon, 5),
      t1Label:
        t1Window?.label ??
        formatContentCycleRange(t1Mon, addDaysYmd(t1Mon, 5)),
      slotTag,
      contentMilestones: milestones,
      week3HandoverWindow: w3,
    });
  }
  return cycles;
}

export function isOperationalDate(
  ymd: string,
  opts?: {
    sundayExceptionAllowed?: boolean;
    holidayDates?: readonly string[] | null;
  }
): { operational: boolean; reason: "SUNDAY_NON_OPERATIONAL" | "HOLIDAY" | null } {
  const clean = ymd.slice(0, 10);
  const dow = getUtcDayOfWeek(clean);
  if (dow === 0 && !opts?.sundayExceptionAllowed) {
    return { operational: false, reason: "SUNDAY_NON_OPERATIONAL" };
  }
  const holidays = opts?.holidayDates ?? [];
  if (holidays.includes(clean)) {
    return { operational: false, reason: "HOLIDAY" };
  }
  return { operational: true, reason: null };
}

/**
 * Checks whether a target date falls on a non-operational Sunday or holiday and proposes
 * the next valid operational date for Admin confirmation without mutating silently.
 */
export function proposeNextValidOperationalDate(
  ymd: string,
  opts?: {
    sundayExceptionAllowed?: boolean;
    holidayDates?: readonly string[] | null;
  }
): {
  valid: boolean;
  reason: "SUNDAY_NON_OPERATIONAL" | "HOLIDAY" | null;
  suggestedDate: string;
} {
  const clean = ymd.slice(0, 10);
  const initialCheck = isOperationalDate(clean, opts);
  if (initialCheck.operational) {
    return { valid: true, reason: null, suggestedDate: clean };
  }
  let cursor = clean;
  for (let i = 1; i <= 14; i++) {
    const candidate = addDaysYmd(clean, i);
    const check = isOperationalDate(candidate, opts);
    if (check.operational) {
      cursor = candidate;
      break;
    }
  }
  return {
    valid: false,
    reason: initialCheck.reason,
    suggestedDate: cursor,
  };
}

/**
 * Returns the nearest operational Friday on or after `referenceYmd` for piece-work defaults.
 * Respects holidays and Sunday non-operational constraints via proposeNextValidOperationalDate.
 */
export function getPreferredPieceWorkFridayDate(
  referenceYmd: string,
  opts?: {
    sundayExceptionAllowed?: boolean;
    holidayDates?: readonly string[] | null;
  }
): string {
  const clean = referenceYmd.slice(0, 10);
  const dow = getUtcDayOfWeek(clean);
  const daysUntilFri = dow === null ? 0 : (5 - dow + 7) % 7;
  const candidateFriday = addDaysYmd(clean, daysUntilFri);
  return proposeNextValidOperationalDate(candidateFriday, opts).suggestedDate;
}

/**
 * Resolves the primary operational calendar display date for a task:
 * - "INTERNAL" (Staff & Admin calendars):
 *     - Publishing / rollout items (SOCIAL_MEDIA_MANAGER / SCHEDULING / closeout) -> publishDate
 *     - Approval checkpoints (CONTENT_CONFIRMATION) -> approvalDueDate
 *     - Strategy, content prep, design, filming, pre-prod, Final Out & editing roles -> executionDate (or productionDeadline)
 * - "CLIENT" (End Client portal calendar):
 *     - Client approval checkpoints -> approvalDueDate (when present)
 *     - Client-visible deliverables -> publishDate
 */
export function getCalendarDisplayDateForTask(
  task: {
    cycleType?: string | null;
    requiredRole?: string | null;
    stageKey?: string | null;
    operationalTrack?: string | null;
    contentType?: string | null;
    cadenceSlot?: string | null;
    approvalType?: string | null;
    approverRole?: string | null;
    title?: string | null;
    productionCategory?: string | null;
    isPieceWork?: boolean | null;
    productionDeadline?: string | null;
    executionDate?: string | null;
    approvalDueDate?: string | null;
    publishDate?: string | null;
    scheduleDate?: string | null;
  },
  audience: "INTERNAL" | "CLIENT" = "INTERNAL"
): string {
  const norm = (val: string | null | undefined) =>
    val ? String(val).slice(0, 10) : null;

  const prod = norm(task.productionDeadline);
  const exec = norm(task.executionDate);
  const appr = norm(task.approvalDueDate);
  const pub = norm(task.publishDate);
  const sched = norm(task.scheduleDate);

  const isApprovalCheckpoint =
    task.stageKey === "CONTENT_CONFIRMATION" ||
    task.approvalType === "WAVE_1_PLAN" ||
    task.approvalType === "WAVE_2_PLAN" ||
    task.approvalType === "CYCLE_HANDOVER";

  if (audience === "CLIENT") {
    if (isApprovalCheckpoint && appr) {
      return appr;
    }
    return pub || appr || exec || sched || "";
  }

  if (
    task.cycleType === "CONTENT_CYCLE" ||
    task.cadenceSlot?.startsWith("CONTENT_CYCLE_")
  ) {
    return exec || prod || appr || pub || sched || "";
  }

  const effectiveRole = getRequiredRoleForTask(task);
  if (task.stageKey === "CONTENT_CONFIRMATION") {
    return appr || exec || pub || sched || "";
  }
  if (
    effectiveRole === "SOCIAL_MEDIA_MANAGER" ||
    task.stageKey === "SCHEDULING" ||
    task.cadenceSlot === "SAT_DELIVERY_REPORT_EOD" ||
    task.cadenceSlot === "WEEK4_SAT_CLOSEOUT"
  ) {
    return pub || appr || exec || sched || "";
  }

  return exec || prod || pub || sched || "";
}

/**
 * Ensures all 4 lifecycle dates (`productionDeadline`, `executionDate`, `approvalDueDate`, `publishDate`)
 * land on valid Mon–Sat non-holiday operational days and stay strictly distinct in sequence.
 */
export function resolveStaggeredLifecycleDates(params: {
  productionDeadline: string;
  executionDate: string;
  approvalDueDate: string;
  publishDate: string;
  sundayExceptionAllowed?: boolean;
  holidayDates?: readonly string[] | null;
}): {
  productionDeadline: string;
  executionDate: string;
  approvalDueDate: string;
  publishDate: string;
} {
  const opOpts = {
    sundayExceptionAllowed: Boolean(params.sundayExceptionAllowed),
    holidayDates: params.holidayDates ?? null,
  };
  const opOnOrAfter = (candidateYmd: string, minExclusiveYmd?: string): string => {
    const clean = candidateYmd.slice(0, 10);
    const floor =
      minExclusiveYmd && clean <= minExclusiveYmd
        ? addDaysYmd(minExclusiveYmd, 1)
        : clean;
    return proposeNextValidOperationalDate(floor, opOpts).suggestedDate;
  };

  const productionDeadline = opOnOrAfter(params.productionDeadline);
  const executionDate = opOnOrAfter(params.executionDate, productionDeadline);
  const approvalDueDate = opOnOrAfter(params.approvalDueDate, executionDate);
  const publishDate = opOnOrAfter(params.publishDate, approvalDueDate);

  return {
    productionDeadline,
    executionDate,
    approvalDueDate,
    publishDate,
  };
}

/**
 * Finds the YYYY-MM-DD date for targetWeekday (0=Sun..6=Sat) within a given Content Month week (1-based)
 * starting at `baseStartYmd`.
 */
export function getRecommendedWeeklyScheduleDate(
  baseStartYmd: string,
  targetWeekday0To6: number,
  weekNumber: number = 1
): string {
  const clean = baseStartYmd.slice(0, 10);
  const startDow = getUtcDayOfWeek(clean);
  if (startDow === null) return clean;
  const safeWeek = Math.max(1, weekNumber);
  const offsetDays =
    ((targetWeekday0To6 - startDow + 7) % 7) + (safeWeek - 1) * 7;
  return addDaysYmd(clean, offsetDays);
}

/**
 * Generates exact 2027 Guide rolling Wave 1/Wave 2 & Week 3/Week 4 milestone dates
 * from a Monday Content Month start date.
 */
export function getRollingCycleMilestones(mondayStartYmd: string) {
  const clean = mondayStartYmd.slice(0, 10);
  const waves = [1, 2, 3].map((wk) => {
    const weekMonday = addDaysYmd(clean, (wk - 1) * 7);
    return {
      sourceWeek: wk,
      targetWeek: wk + 1,
      wave1PrepDate: addDaysYmd(weekMonday, 1), // Tuesday Week N
      wave1ApprovalDueDate: addDaysYmd(weekMonday, 4), // Friday Week N
      wave2PrepDate: addDaysYmd(weekMonday, 3), // Thursday Week N
      pieceWorkShootDate: addDaysYmd(weekMonday, 4), // Friday Week N
      wave2ApprovalDueDate: addDaysYmd(weekMonday, 8), // Tuesday Week N+1
    };
  });

  return {
    cycleStartDate: clean,
    cycleEndDate: getContentCycleEndDate(clean),
    waves,
    week3SatStrategyDate: addDaysYmd(clean, 19), // Week 3 Saturday
    week4TueNextWave1Prep: addDaysYmd(clean, 22), // Week 4 Tuesday
    week4FriNextWave1ApprovalDue: addDaysYmd(clean, 25), // Week 4 Friday
    week4ThuNextWave2Prep: addDaysYmd(clean, 24), // Week 4 Thursday
    nextCycleWeek1TueWave2ApprovalDue: addDaysYmd(clean, 29), // Next Cycle Wk 1 Tue
    week4SatCloseoutDate: addDaysYmd(clean, 26), // Week 4 Saturday
  };
}

const STAGE_SOP_DEFAULTS: Record<
  string,
  {
    track: OperationalTrackKey;
    cadenceSlot: CadenceSlotKey;
    productionCategory: ProductionCategory;
    waveType: WaveType;
    isPieceWork: boolean;
    weekday: number;
    weekOffset: number;
    prodOffsetDays: number;
    approvalOffsetDays: number;
    publishOffsetDays: number;
    estimatedHours: number;
    approvalType: string;
    approverRole: string;
  }
> = {
  PROFILE_OPTIMIZATION: {
    track: "CONTENT_STRATEGY",
    cadenceSlot: "WEEK1_WAVE1_PREP",
    productionCategory: "MONTHLY_SHOOT",
    waveType: "WAVE_1",
    isPieceWork: false,
    weekday: 2, // Tue Wk 1
    weekOffset: 1,
    prodOffsetDays: -1, // Mon Wk 1
    approvalOffsetDays: 2, // Thu Wk 1
    publishOffsetDays: 3, // Fri Wk 1
    estimatedHours: 3,
    approvalType: "WAVE_1_PLAN",
    approverRole: "ADMIN_THEN_CLIENT",
  },
  CONTENT_PREPARATION: {
    track: "CONTENT_STRATEGY",
    cadenceSlot: "WEEK1_WAVE1_PREP",
    productionCategory: "MONTHLY_SHOOT",
    waveType: "WAVE_1",
    isPieceWork: false,
    weekday: 2, // Tue Wk 1
    weekOffset: 1,
    prodOffsetDays: -1, // Mon Wk 1
    approvalOffsetDays: 3, // Fri Wk 1
    publishOffsetDays: 6, // Mon Wk 2
    estimatedHours: 6,
    approvalType: "WAVE_1_PLAN",
    approverRole: "ADMIN_THEN_CLIENT",
  },
  CONTENT_CONFIRMATION: {
    track: "PERFORMANCE_ANALYSIS",
    cadenceSlot: "WEEK1_WAVE1_PREP",
    productionCategory: "MONTHLY_SHOOT",
    waveType: "WAVE_1",
    isPieceWork: false,
    weekday: 4, // Thu Wk 1
    weekOffset: 1,
    prodOffsetDays: -1, // Wed Wk 1
    approvalOffsetDays: 1, // Fri Wk 1
    publishOffsetDays: 2, // Sat Wk 1
    estimatedHours: 2,
    approvalType: "WAVE_1_PLAN",
    approverRole: "CLIENT",
  },
  PRE_PRODUCTION: {
    track: "CONTENT_STRATEGY",
    cadenceSlot: "WEEK1_WAVE2_PREP",
    productionCategory: "MONTHLY_SHOOT",
    waveType: "WAVE_2",
    isPieceWork: false,
    weekday: 4, // Thu Wk 1
    weekOffset: 1,
    prodOffsetDays: -1, // Wed Wk 1
    approvalOffsetDays: 5, // Tue Wk 2
    publishOffsetDays: 7, // Thu Wk 2
    estimatedHours: 5,
    approvalType: "WAVE_2_PLAN",
    approverRole: "ADMIN_THEN_CLIENT",
  },
  SHOOT: {
    track: "EDITING_PRODUCTION",
    cadenceSlot: "MON_TUE_PERMANENT_SHOOT",
    productionCategory: "MONTHLY_SHOOT",
    waveType: "MILESTONE",
    isPieceWork: false,
    weekday: 1, // Mon Wk 2
    weekOffset: 2,
    prodOffsetDays: -2, // Sat Wk 1
    approvalOffsetDays: 2, // Wed Wk 2
    publishOffsetDays: 5, // Sat Wk 2
    estimatedHours: 8,
    approvalType: "FINAL_OUT",
    approverRole: "ADMIN_THEN_CLIENT",
  },
  EDIT: {
    track: "EDITING_PRODUCTION",
    cadenceSlot: "THU_PRIMARY_EDIT_EOD",
    productionCategory: "MONTHLY_SHOOT",
    waveType: "MILESTONE",
    isPieceWork: false,
    weekday: 3, // Wed Wk 2
    weekOffset: 2,
    prodOffsetDays: -1, // Tue Wk 2
    approvalOffsetDays: 2, // Fri Wk 2
    publishOffsetDays: 6, // Tue Wk 3
    estimatedHours: 6,
    approvalType: "FINAL_OUT",
    approverRole: "ADMIN_THEN_CLIENT",
  },
  FINAL_OUT: {
    track: "EDITING_PRODUCTION",
    cadenceSlot: "THU_PRIMARY_EDIT_EOD",
    productionCategory: "MONTHLY_SHOOT",
    waveType: "MILESTONE",
    isPieceWork: false,
    weekday: 5, // Fri Wk 2
    weekOffset: 2,
    prodOffsetDays: -1, // Thu Wk 2
    approvalOffsetDays: 3, // Mon Wk 3
    publishOffsetDays: 5, // Wed Wk 3
    estimatedHours: 3,
    approvalType: "FINAL_OUT",
    approverRole: "ADMIN_THEN_CLIENT",
  },
  SCHEDULING: {
    track: "PERFORMANCE_ANALYSIS",
    cadenceSlot: "SAT_DELIVERY_REPORT_EOD",
    productionCategory: "MONTHLY_SHOOT",
    waveType: "MILESTONE",
    isPieceWork: false,
    weekday: 6, // Sat Wk 2
    weekOffset: 2,
    prodOffsetDays: -1, // Fri Wk 2
    approvalOffsetDays: 3, // Tue Wk 3
    publishOffsetDays: 5, // Thu Wk 3
    estimatedHours: 2,
    approvalType: "FINAL_OUT",
    approverRole: "ADMIN_THEN_CLIENT",
  },
};

export function buildStarterTasksForStages(params: {
  clientId: number;
  clientName: string;
  planTier: ClientPlanTier;
  slotCode?: SlotCode | string | null;
  stages: Array<{ stageKey: string; label: string; sortOrder: number }>;
  baseStartDate: string;
  assignedUserId: number | null;
  createdBy: number;
  defaultContentPrepSubActivities: readonly Omit<SubActivityItem, "updatedAt">[];
  sundayExceptionAllowed?: boolean;
  holidayDates?: readonly string[] | null;
}) {
  const {
    clientId,
    clientName,
    planTier,
    slotCode = null,
    stages,
    baseStartDate,
    assignedUserId,
    createdBy,
    defaultContentPrepSubActivities,
    sundayExceptionAllowed = false,
    holidayDates = null,
  } = params;

  const cleanStart = baseStartDate.slice(0, 10);
  const tierLabel = PLAN_TIER_META[planTier].label;
  const opOpts = { sundayExceptionAllowed, holidayDates };
  const safeOpDate = (d: string) =>
    proposeNextValidOperationalDate(d, opOpts).suggestedDate;
  const milestones = getRollingCycleMilestones(cleanStart);
  const createdTimestamp = new Date().toISOString();

  const tasks: Array<{
    clientId: number;
    assignedUserId: number | null;
    title: string;
    description: string;
    weekNumber: number;
    contentType: string | null;
    stageKey: string;
    stageOrder: number;
    cycleType: CycleType;
    operationalTrack: OperationalTrackKey | null;
    cadenceSlot: CadenceSlotKey | null;
    requiredRole: EmployeeRoleScope;
    dependsOnStageKey: string | null;
    productionCategory: ProductionCategory;
    waveType: WaveType;
    estimatedHours: number;
    shootLocation: string | null;
    equipmentRequired: string | null;
    isPieceWork: boolean;
    subActivities: SubActivityItem[] | null;
    scheduleDate: string;
    productionDeadline: string;
    executionDate: string;
    approvalDueDate: string;
    approvalType: string;
    approverRole: string;
    publishDate: string;
    finalOutStatus: "NOT_READY";
    isClientVisible: boolean;
    isAdminVerified: boolean;
    exceptionStatus: TaskExceptionStatus | null;
    delayAttribution: DelayAttribution;
    versionNumber: number;
    calendarColorState: "HAVENT_INITIATED";
    executionStatus: "HAVENT_INITIATED";
    activityLog: TaskAuditEntry[];
    createdBy: number;
  }> = stages.map((stage) => {
    const sop = STAGE_SOP_DEFAULTS[stage.stageKey];
    const weekNumber = sop?.weekOffset ?? 1;
    const rawExec = sop
      ? getRecommendedWeeklyScheduleDate(cleanStart, sop.weekday, weekNumber)
      : addDaysYmd(cleanStart, 1);
    const rawProd = sop
      ? addDaysYmd(rawExec, sop.prodOffsetDays)
      : cleanStart;
    // Distinct rolling approval due dates:
    // Wave 1 (Tue Wk N) -> Fri Wk N; Wave 2 (Thu Wk N) -> Tue Wk N+1
    const rawApprovalDue =
      sop?.waveType === "WAVE_1" && stage.stageKey !== "PROFILE_OPTIMIZATION"
        ? milestones.waves[0].wave1ApprovalDueDate
        : sop?.waveType === "WAVE_2"
          ? milestones.waves[0].wave2ApprovalDueDate
          : addDaysYmd(rawExec, sop?.approvalOffsetDays ?? 1);
    const rawPub = addDaysYmd(rawExec, sop?.publishOffsetDays ?? 3);

    const {
      productionDeadline: prodDeadline,
      executionDate: execDate,
      approvalDueDate,
      publishDate: pubDate,
    } = resolveStaggeredLifecycleDates({
      productionDeadline: rawProd,
      executionDate: rawExec,
      approvalDueDate: rawApprovalDue,
      publishDate: rawPub,
      sundayExceptionAllowed,
      holidayDates,
    });

    const prodCategory: ProductionCategory =
      planTier === "GROWTH" &&
      (stage.stageKey === "SHOOT" || stage.stageKey === "EDIT")
        ? "GROWTH_SHOOT"
        : sop?.productionCategory ?? "MONTHLY_SHOOT";

    const requiredRole = getRequiredRoleForTask({
      stageKey: stage.stageKey,
      operationalTrack: sop?.track ?? null,
      cadenceSlot: sop?.cadenceSlot ?? null,
      approverRole: sop?.approverRole ?? null,
      title: `${stage.label} — ${clientName}`,
      productionCategory: prodCategory,
      isPieceWork: sop?.isPieceWork ?? false,
    });
    const scheduleDate = getCalendarDisplayDateForTask(
      {
        requiredRole,
        stageKey: stage.stageKey,
        cadenceSlot: sop?.cadenceSlot ?? null,
        approvalType: sop?.approvalType ?? "FINAL_OUT",
        productionDeadline: prodDeadline,
        executionDate: execDate,
        approvalDueDate,
        publishDate: pubDate,
      },
      "INTERNAL"
    );

    return {
      clientId,
      assignedUserId,
      title: `${stage.label} — ${clientName}`,
      description: `${tierLabel} stage ${stage.sortOrder} (2027 Rolling SOP)`,
      weekNumber,
      contentType: null,
      stageKey: stage.stageKey,
      stageOrder: stage.sortOrder,
      cycleType: "PRODUCTION_SCHEDULING_CYCLE" as const,
      operationalTrack: sop?.track ?? null,
      cadenceSlot: sop?.cadenceSlot ?? null,
      requiredRole,
      dependsOnStageKey: getDependsOnStageKey(stage.stageKey),
      productionCategory: prodCategory,
      waveType: sop?.waveType ?? "MILESTONE",
      estimatedHours: sop?.estimatedHours ?? 4,
      shootLocation:
        stage.stageKey === "SHOOT" ? "Primary Practical Location (1–2 max)" : null,
      equipmentRequired:
        stage.stageKey === "SHOOT" ? "Camera + Microphone" : null,
      isPieceWork: sop?.isPieceWork ?? false,
      subActivities:
        stage.stageKey === "CONTENT_PREPARATION"
          ? defaultContentPrepSubActivities.map((a) => ({ ...a }))
          : null,
      scheduleDate,
      productionDeadline: prodDeadline,
      executionDate: execDate,
      approvalDueDate,
      approvalType: sop?.approvalType ?? "FINAL_OUT",
      approverRole: sop?.approverRole ?? "ADMIN_THEN_CLIENT",
      publishDate: pubDate,
      finalOutStatus: "NOT_READY" as const,
      isClientVisible: !(sop?.isPieceWork ?? false),
      isAdminVerified: false,
      exceptionStatus: null,
      delayAttribution: "NONE" as const,
      versionNumber: 1,
      calendarColorState: "HAVENT_INITIATED" as const,
      executionStatus: "HAVENT_INITIATED" as const,
      activityLog: [
        {
          at: createdTimestamp,
          actorUsername: "system",
          actorRole: "ADMIN",
          action: "CYCLE_GENERATED",
          newDates: {
            productionDeadline: prodDeadline,
            executionDate: execDate,
            approvalDueDate,
            publishDate: pubDate,
          },
          reason: "Generated from Monday-start 28-day Content Month & rolling waves.",
          delayAttribution: "NONE",
        },
      ],
      createdBy,
    };
  });

  // Add rolling Friday Piece-Work shoot for GROWTH or standard 8-stage cycles
  if (planTier === "GROWTH" || stages.some((s) => s.stageKey === "SHOOT")) {
    const w1 = milestones.waves[0];
    const pwDates = resolveStaggeredLifecycleDates({
      productionDeadline: w1.wave2PrepDate, // Thu Wk 1
      executionDate: w1.pieceWorkShootDate, // Fri Wk 1
      approvalDueDate: w1.wave2ApprovalDueDate, // Tue Wk 2
      publishDate: addDaysYmd(w1.wave2ApprovalDueDate, 1), // Wed Wk 2
      sundayExceptionAllowed,
      holidayDates,
    });
    tasks.push({
      clientId,
      assignedUserId,
      title: `Week 1 Friday Piece-Work Shoot — ${clientName}`,
      description:
        "Thu Week 1 pre-production + Friday piece-work shoot; Week 2 rollout & Tue Week 2 approval window.",
      weekNumber: 1,
      contentType: "Reel",
      stageKey: "SHOOT",
      stageOrder: 5,
      cycleType: "PRODUCTION_SCHEDULING_CYCLE" as const,
      operationalTrack: "EDITING_PRODUCTION",
      cadenceSlot: "FRI_PIECE_WORK_SHOOT",
      requiredRole: "VIDEOGRAPHER",
      dependsOnStageKey: "PRE_PRODUCTION",
      productionCategory: "PIECE_WORK",
      waveType: "WAVE_2",
      estimatedHours: 4,
      shootLocation: "Client / On-Demand Location",
      equipmentRequired: "Camera + Microphone",
      isPieceWork: true,
      subActivities: null,
      scheduleDate: pwDates.executionDate,
      productionDeadline: pwDates.productionDeadline,
      executionDate: pwDates.executionDate,
      approvalDueDate: pwDates.approvalDueDate,
      approvalType: "PIECE_WORK_PREPROD",
      approverRole: "ADMIN_THEN_CLIENT",
      publishDate: pwDates.publishDate,
      finalOutStatus: "NOT_READY" as const,
      isClientVisible: false,
      isAdminVerified: false,
      exceptionStatus: null,
      delayAttribution: "NONE" as const,
      versionNumber: 1,
      calendarColorState: "HAVENT_INITIATED" as const,
      executionStatus: "HAVENT_INITIATED" as const,
      activityLog: [],
      createdBy,
    });
  }

  // Add staggered Weeks 2–4 Posters & Reel deliverables when standard stages are configured
  if (stages.length >= 4 && planTier !== "CUSTOM") {
    const deliverableBlueprints: Array<{
      title: string;
      description: string;
      weekNumber: number;
      contentType: string;
      stageKey: string;
      stageOrder: number;
      track: OperationalTrackKey;
      requiredRole: EmployeeRoleScope;
      waveType: WaveType;
      estimatedHours: number;
      prodOffset: number;
      execOffset: number;
      apprOffset: number;
      pubOffset: number;
    }> = [
      {
        title: `Week 2 Poster Design #1 — ${clientName}`,
        description: "Week 2 visual poster deliverable (Designer L1).",
        weekNumber: 2,
        contentType: "Poster",
        stageKey: "CONTENT_PREPARATION",
        stageOrder: 2,
        track: "BASIC_DESIGNING",
        requiredRole: "DESIGNER_L1",
        waveType: "WAVE_1",
        estimatedHours: 4,
        prodOffset: 2, // Wed Wk 1
        execOffset: 4, // Fri Wk 1
        apprOffset: 7, // Mon Wk 2
        pubOffset: 9, // Wed Wk 2
      },
      {
        title: `Week 3 Creative Poster #2 — ${clientName}`,
        description: "Week 3 campaign poster deliverable (Designer L1).",
        weekNumber: 3,
        contentType: "Poster",
        stageKey: "CONTENT_PREPARATION",
        stageOrder: 2,
        track: "BASIC_DESIGNING",
        requiredRole: "DESIGNER_L1",
        waveType: "WAVE_2",
        estimatedHours: 4,
        prodOffset: 10, // Thu Wk 2
        execOffset: 12, // Sat Wk 2
        apprOffset: 15, // Tue Wk 3
        pubOffset: 17, // Thu Wk 3
      },
      {
        title: `Week 3 Reel Edit & Rollout — ${clientName}`,
        description: "Week 3 primary reel edit, verification & publishing slot.",
        weekNumber: 3,
        contentType: "Reel",
        stageKey: "EDIT",
        stageOrder: 6,
        track: "EDITING_PRODUCTION",
        requiredRole: "VIDEO_EDITOR",
        waveType: "MILESTONE",
        estimatedHours: 5,
        prodOffset: 14, // Mon Wk 3
        execOffset: 16, // Wed Wk 3
        apprOffset: 18, // Fri Wk 3
        pubOffset: 19, // Sat Wk 3
      },
      {
        title: `Week 4 Campaign Key Visual — ${clientName}`,
        description: "Week 4 senior campaign visual asset (Designer L2).",
        weekNumber: 4,
        contentType: "Senior Campaign Key Visual",
        stageKey: "CONTENT_PREPARATION",
        stageOrder: 2,
        track: "BASIC_DESIGNING",
        requiredRole: "DESIGNER_L2",
        waveType: "MILESTONE",
        estimatedHours: 4,
        prodOffset: 15, // Tue Wk 3
        execOffset: 17, // Thu Wk 3
        apprOffset: 21, // Mon Wk 4
        pubOffset: 23, // Wed Wk 4
      },
      {
        title: `Week 4 Reel Edit & Rollout — ${clientName}`,
        description: "Week 4 closing reel edit & rollout deliverable.",
        weekNumber: 4,
        contentType: "Reel",
        stageKey: "EDIT",
        stageOrder: 6,
        track: "EDITING_PRODUCTION",
        requiredRole: "VIDEO_EDITOR",
        waveType: "MILESTONE",
        estimatedHours: 5,
        prodOffset: 19, // Sat Wk 3
        execOffset: 21, // Mon Wk 4
        apprOffset: 23, // Wed Wk 4
        pubOffset: 25, // Fri Wk 4
      },
    ];

    for (const bp of deliverableBlueprints) {
      const dates = resolveStaggeredLifecycleDates({
        productionDeadline: addDaysYmd(cleanStart, bp.prodOffset),
        executionDate: addDaysYmd(cleanStart, bp.execOffset),
        approvalDueDate: addDaysYmd(cleanStart, bp.apprOffset),
        publishDate: addDaysYmd(cleanStart, bp.pubOffset),
        sundayExceptionAllowed,
        holidayDates,
      });
      tasks.push({
        clientId,
        assignedUserId,
        title: bp.title,
        description: bp.description,
        weekNumber: bp.weekNumber,
        contentType: bp.contentType,
        stageKey: bp.stageKey,
        stageOrder: bp.stageOrder,
        cycleType: "PRODUCTION_SCHEDULING_CYCLE" as const,
        operationalTrack: bp.track,
        cadenceSlot: null,
        requiredRole: bp.requiredRole,
        dependsOnStageKey: getDependsOnStageKey(bp.stageKey),
        productionCategory: planTier === "GROWTH" ? "GROWTH_SHOOT" : "MONTHLY_SHOOT",
        waveType: bp.waveType,
        estimatedHours: bp.estimatedHours,
        shootLocation: null,
        equipmentRequired: null,
        isPieceWork: false,
        subActivities: null,
        scheduleDate: dates.executionDate,
        productionDeadline: dates.productionDeadline,
        executionDate: dates.executionDate,
        approvalDueDate: dates.approvalDueDate,
        approvalType: "CLIENT_FINAL_OUT",
        approverRole: "ADMIN_THEN_CLIENT",
        publishDate: dates.publishDate,
        finalOutStatus: "NOT_READY" as const,
        isClientVisible: true,
        isAdminVerified: false,
        exceptionStatus: null,
        delayAttribution: "NONE" as const,
        versionNumber: 1,
        calendarColorState: "HAVENT_INITIATED" as const,
        executionStatus: "HAVENT_INITIATED" as const,
        activityLog: [],
        createdBy,
      });
    }
  }

  if (stages.length > 0) {
    const w3Dates = resolveStaggeredLifecycleDates({
      productionDeadline: addDaysYmd(cleanStart, 17), // Thu Wk 3
      executionDate: addDaysYmd(cleanStart, 18), // Fri Wk 3
      approvalDueDate: milestones.week3SatStrategyDate, // Sat Wk 3
      publishDate: addDaysYmd(cleanStart, 21), // Mon Wk 4
      sundayExceptionAllowed,
      holidayDates,
    });
    const w4Wave1Dates = resolveStaggeredLifecycleDates({
      productionDeadline: addDaysYmd(cleanStart, 21), // Mon Wk 4
      executionDate: milestones.week4TueNextWave1Prep, // Tue Wk 4
      approvalDueDate: milestones.week4FriNextWave1ApprovalDue, // Fri Wk 4
      publishDate: milestones.week4SatCloseoutDate, // Sat Wk 4
      sundayExceptionAllowed,
      holidayDates,
    });
    const w4Wave2Dates = resolveStaggeredLifecycleDates({
      productionDeadline: addDaysYmd(cleanStart, 23), // Wed Wk 4
      executionDate: milestones.week4ThuNextWave2Prep, // Thu Wk 4
      approvalDueDate: milestones.nextCycleWeek1TueWave2ApprovalDue, // Next Wk1 Tue
      publishDate: addDaysYmd(milestones.nextCycleWeek1TueWave2ApprovalDue, 2), // Next Wk1 Thu
      sundayExceptionAllowed,
      holidayDates,
    });
    const w4CloseDates = resolveStaggeredLifecycleDates({
      productionDeadline: addDaysYmd(cleanStart, 23), // Wed Wk 4
      executionDate: addDaysYmd(cleanStart, 24), // Thu Wk 4
      approvalDueDate: addDaysYmd(cleanStart, 25), // Fri Wk 4
      publishDate: milestones.week4SatCloseoutDate, // Sat Wk 4
      sundayExceptionAllowed,
      holidayDates,
    });
    const _unusedSafeOp = safeOpDate;
    void _unusedSafeOp;

    tasks.push(
      {
        clientId,
        assignedUserId,
        title: `Week 3 Sat Preliminary Analysis & Strategy — ${clientName}`,
        description:
          "Preliminary performance analysis & next-cycle strategic direction.",
        weekNumber: 3,
        contentType: null,
        stageKey: "CONTENT_CONFIRMATION",
        stageOrder: 3,
        cycleType: "PRODUCTION_SCHEDULING_CYCLE" as const,
        operationalTrack: "PERFORMANCE_ANALYSIS",
        cadenceSlot: "WEEK3_SAT_STRATEGY",
        requiredRole: "MARKETING_STRATEGIST",
        dependsOnStageKey: null,
        productionCategory: "MONTHLY_SHOOT",
        waveType: "MILESTONE",
        estimatedHours: 3,
        shootLocation: null,
        equipmentRequired: null,
        isPieceWork: false,
        subActivities: null,
        scheduleDate: w3Dates.executionDate,
        productionDeadline: w3Dates.productionDeadline,
        executionDate: w3Dates.executionDate,
        approvalDueDate: w3Dates.approvalDueDate,
        approvalType: "CYCLE_HANDOVER",
        approverRole: "ADMIN_THEN_CLIENT",
        publishDate: w3Dates.publishDate,
        finalOutStatus: "NOT_READY" as const,
        isClientVisible: true,
        isAdminVerified: false,
        exceptionStatus: null,
        delayAttribution: "NONE" as const,
        versionNumber: 1,
        calendarColorState: "HAVENT_INITIATED" as const,
        executionStatus: "HAVENT_INITIATED" as const,
        activityLog: [],
        createdBy,
      },
      {
        clientId,
        assignedUserId,
        title: `Week 4 Tue Next-Cycle Week 1 Wave 1 Prep — ${clientName}`,
        description:
          "Prepare Wave 1 (concepts, hooks, scripts, poster briefs) for Next Cycle Week 1; client approval due Week 4 Friday.",
        weekNumber: 4,
        contentType: null,
        stageKey: "CONTENT_PREPARATION",
        stageOrder: 2,
        cycleType: "PRODUCTION_SCHEDULING_CYCLE" as const,
        operationalTrack: "CONTENT_STRATEGY",
        cadenceSlot: "WEEK4_NEXT_CYCLE_WAVE1",
        requiredRole: "BRAND_STRATEGIST",
        dependsOnStageKey: null,
        productionCategory: "MONTHLY_SHOOT",
        waveType: "WAVE_1",
        estimatedHours: 5,
        shootLocation: null,
        equipmentRequired: null,
        isPieceWork: false,
        subActivities: null,
        scheduleDate: w4Wave1Dates.executionDate,
        productionDeadline: w4Wave1Dates.productionDeadline,
        executionDate: w4Wave1Dates.executionDate,
        approvalDueDate: w4Wave1Dates.approvalDueDate,
        approvalType: "WAVE_1_PLAN",
        approverRole: "ADMIN_THEN_CLIENT",
        publishDate: w4Wave1Dates.publishDate,
        finalOutStatus: "NOT_READY" as const,
        isClientVisible: true,
        isAdminVerified: false,
        exceptionStatus: null,
        delayAttribution: "NONE" as const,
        versionNumber: 1,
        calendarColorState: "HAVENT_INITIATED" as const,
        executionStatus: "HAVENT_INITIATED" as const,
        activityLog: [],
        createdBy,
      },
      {
        clientId,
        assignedUserId,
        title: `Week 4 Thu Next-Cycle Week 1 Wave 2 Prep — ${clientName}`,
        description:
          "Prepare Wave 2 for Next Cycle Week 1 + pre-production; client approval due Tuesday of Next Cycle Week 1.",
        weekNumber: 4,
        contentType: null,
        stageKey: "PRE_PRODUCTION",
        stageOrder: 4,
        cycleType: "PRODUCTION_SCHEDULING_CYCLE" as const,
        operationalTrack: "CONTENT_STRATEGY",
        cadenceSlot: "WEEK4_NEXT_CYCLE_WAVE2",
        requiredRole: "CONTENT_WRITER",
        dependsOnStageKey: null,
        productionCategory: "MONTHLY_SHOOT",
        waveType: "WAVE_2",
        estimatedHours: 5,
        shootLocation: null,
        equipmentRequired: null,
        isPieceWork: false,
        subActivities: null,
        scheduleDate: w4Wave2Dates.executionDate,
        productionDeadline: w4Wave2Dates.productionDeadline,
        executionDate: w4Wave2Dates.executionDate,
        approvalDueDate: w4Wave2Dates.approvalDueDate,
        approvalType: "WAVE_2_PLAN",
        approverRole: "ADMIN_THEN_CLIENT",
        publishDate: w4Wave2Dates.publishDate,
        finalOutStatus: "NOT_READY" as const,
        isClientVisible: true,
        isAdminVerified: false,
        exceptionStatus: null,
        delayAttribution: "NONE" as const,
        versionNumber: 1,
        calendarColorState: "HAVENT_INITIATED" as const,
        executionStatus: "HAVENT_INITIATED" as const,
        activityLog: [],
        createdBy,
      },
      {
        clientId,
        assignedUserId,
        title: `Week 4 Sat Cycle Closeout & Final Reporting — ${clientName}`,
        description:
          "Cycle closeout check, performance report delivery, and outstanding work accounting.",
        weekNumber: 4,
        contentType: null,
        stageKey: "SCHEDULING",
        stageOrder: 8,
        cycleType: "PRODUCTION_SCHEDULING_CYCLE" as const,
        operationalTrack: "PERFORMANCE_ANALYSIS",
        cadenceSlot: "WEEK4_SAT_CLOSEOUT",
        requiredRole: "SOCIAL_MEDIA_MANAGER",
        dependsOnStageKey: "FINAL_OUT",
        productionCategory: "MONTHLY_SHOOT",
        waveType: "MILESTONE",
        estimatedHours: 3,
        shootLocation: null,
        equipmentRequired: null,
        isPieceWork: false,
        subActivities: null,
        scheduleDate: w4CloseDates.publishDate,
        productionDeadline: w4CloseDates.productionDeadline,
        executionDate: w4CloseDates.executionDate,
        approvalDueDate: w4CloseDates.approvalDueDate,
        approvalType: "CYCLE_HANDOVER",
        approverRole: "ADMIN",
        publishDate: w4CloseDates.publishDate,
        finalOutStatus: "NOT_READY" as const,
        isClientVisible: true,
        isAdminVerified: false,
        exceptionStatus: null,
        delayAttribution: "NONE" as const,
        versionNumber: 1,
        calendarColorState: "HAVENT_INITIATED" as const,
        executionStatus: "HAVENT_INITIATED" as const,
        activityLog: [],
        createdBy,
      }
    );
  }

  if (stages.length > 0) {
    const contentCycleItems = buildContentCycleTasks({
      clientId,
      clientName,
      productionStartDate: cleanStart,
      assignedUserId,
      createdBy,
      slotCode,
      planTier,
      sundayExceptionAllowed,
      holidayDates,
    });
    tasks.push(...contentCycleItems);
  }

  return tasks;
}

/**
 * Computes the 3 sequential Content-Writer-only milestones for the T-1 week
 * Content Cycle immediately preceding `productionStartDate`:
 * - S1 (and S1_S2/default): Content Prep (Tue), Content Approval (Thu), Final Approval & Handover (Fri)
 * - S2: Content Prep (Thu), Content Approval (Fri), Final Approval & Handover (Sat)
 */
export function buildContentCycleTasks(params: {
  clientId: number;
  clientName: string;
  productionStartDate: string;
  assignedUserId: number | null;
  createdBy: number;
  slotCode?: SlotCode | string | null;
  planTier?: ClientPlanTier | string | null;
  sundayExceptionAllowed?: boolean;
  holidayDates?: readonly string[] | null;
}) {
  const {
    clientId,
    clientName,
    productionStartDate,
    assignedUserId,
    createdBy,
    slotCode = null,
    planTier = null,
    sundayExceptionAllowed = false,
    holidayDates = null,
  } = params;

  const cleanProdStart = productionStartDate.slice(0, 10);
  const opOpts = { sundayExceptionAllowed, holidayDates };
  const prepWindow = getContentPrepCycleWindow(cleanProdStart, opOpts);
  const mon = addDaysYmd(cleanProdStart, -7);
  const opDay = (candidate: string) =>
    proposeNextValidOperationalDate(candidate, opOpts).suggestedDate;

  const effectiveSlot =
    normalizeSlotCode(slotCode, planTier) === "S2" ? "S2" : "S1";

  const t1Mon = opDay(mon);
  const t1Tue = opDay(addDaysYmd(mon, 1));
  const t1Wed = opDay(addDaysYmd(mon, 2));
  const t1Thu = opDay(addDaysYmd(mon, 3));
  const t1Fri = opDay(addDaysYmd(mon, 4));
  const t1Sat = opDay(addDaysYmd(mon, 5));
  const prodWk1Mon = opDay(cleanProdStart);

  // S1: Content Prep (Tue), Content Approval (Thu), Final Approval & Handover (Fri)
  // S2: Content Prep (Thu), Content Approval (Fri), Final Approval & Handover (Sat)
  const prepProd = effectiveSlot === "S2" ? t1Wed : t1Mon;
  const prepExec = effectiveSlot === "S2" ? t1Thu : t1Tue;
  const prepAppr = effectiveSlot === "S2" ? t1Fri : t1Wed;
  const prepPub = effectiveSlot === "S2" ? t1Sat : t1Thu;

  const revProd = effectiveSlot === "S2" ? t1Wed : t1Wed;
  const revExec = effectiveSlot === "S2" ? t1Fri : t1Thu;
  const revAppr = effectiveSlot === "S2" ? t1Sat : t1Fri;
  const revPub = effectiveSlot === "S2" ? prodWk1Mon : t1Sat;

  const handProd = effectiveSlot === "S2" ? t1Thu : t1Wed;
  const handExec = effectiveSlot === "S2" ? t1Sat : t1Fri;
  const handAppr = effectiveSlot === "S2" ? opDay(addDaysYmd(mon, 6)) : t1Sat;
  const handPub = prodWk1Mon;

  const createdTimestamp = new Date().toISOString();
  const baseAudit: TaskAuditEntry = {
    at: createdTimestamp,
    actorUsername: "system",
    actorRole: "ADMIN",
    action: "CYCLE_GENERATED",
    reason: `Generated T-1 week Content Cycle [${effectiveSlot}] (${prepWindow?.label ?? `${mon} – ${handExec}`}) ahead of Production & Scheduling Cycle (${cleanProdStart}).`,
    delayAttribution: "NONE",
  };

  return [
    {
      clientId,
      assignedUserId,
      title: `Content Prep [${effectiveSlot}] — ${clientName}`,
      description:
        effectiveSlot === "S2"
          ? "Content Cycle Slot S2 (T-1 Wk Thu): Draft monthly content plan, reel scripts, captions, hooks, and creative briefs."
          : "Content Cycle Slot S1 (T-1 Wk Tue): Draft monthly content plan, reel scripts, captions, hooks, and creative briefs.",
      weekNumber: 0,
      contentType: "Content Plan",
      stageKey: "CONTENT_PREPARATION",
      stageOrder: 1,
      cycleType: "CONTENT_CYCLE" as const,
      operationalTrack: "CONTENT_STRATEGY" as const,
      cadenceSlot: "CONTENT_CYCLE_PREP" as const,
      requiredRole: "CONTENT_WRITER" as const,
      dependsOnStageKey: null,
      productionCategory: "MONTHLY_SHOOT" as const,
      waveType: "MONTHLY_PLAN" as const,
      estimatedHours: 4,
      shootLocation: null,
      equipmentRequired: null,
      isPieceWork: false,
      subActivities: null,
      scheduleDate: prepExec,
      productionDeadline: prepProd,
      executionDate: prepExec,
      approvalDueDate: prepAppr,
      approvalType: "CONTENT_CYCLE_PREP",
      approverRole: "ADMIN",
      publishDate: prepPub,
      finalOutStatus: "NOT_READY" as const,
      isClientVisible: false,
      isAdminVerified: false,
      exceptionStatus: null,
      delayAttribution: "NONE" as const,
      versionNumber: 1,
      calendarColorState: "HAVENT_INITIATED" as const,
      executionStatus: "HAVENT_INITIATED" as const,
      activityLog: [baseAudit],
      createdBy,
    },
    {
      clientId,
      assignedUserId,
      title: `Content Approval [${effectiveSlot}] — ${clientName}`,
      description:
        effectiveSlot === "S2"
          ? "Content Cycle Slot S2 (T-1 Wk Fri): Non-blocking internal review and client feedback approval window."
          : "Content Cycle Slot S1 (T-1 Wk Thu): Non-blocking internal review and client feedback approval window (S1/S2 Thursday overlap allowed).",
      weekNumber: 0,
      contentType: "Approval Window",
      stageKey: "CONTENT_CONFIRMATION",
      stageOrder: 2,
      cycleType: "CONTENT_CYCLE" as const,
      operationalTrack: "CONTENT_STRATEGY" as const,
      cadenceSlot: "CONTENT_CYCLE_REVIEW_WINDOW" as const,
      requiredRole: "CONTENT_WRITER" as const,
      dependsOnStageKey: null,
      productionCategory: "MONTHLY_SHOOT" as const,
      waveType: "MONTHLY_PLAN" as const,
      estimatedHours: 2,
      shootLocation: null,
      equipmentRequired: null,
      isPieceWork: false,
      subActivities: null,
      scheduleDate: revExec,
      productionDeadline: revProd,
      executionDate: revExec,
      approvalDueDate: revAppr,
      approvalType: "CONTENT_CYCLE_REVIEW",
      approverRole: "ADMIN",
      publishDate: revPub,
      finalOutStatus: "NOT_READY" as const,
      isClientVisible: false,
      isAdminVerified: false,
      exceptionStatus: null,
      delayAttribution: "NONE" as const,
      versionNumber: 1,
      calendarColorState: "HAVENT_INITIATED" as const,
      executionStatus: "HAVENT_INITIATED" as const,
      activityLog: [baseAudit],
      createdBy,
    },
    {
      clientId,
      assignedUserId,
      title: `Final Approval & Handover [${effectiveSlot}] — ${clientName}`,
      description:
        effectiveSlot === "S2"
          ? "Content Cycle Slot S2 (T-1 Wk Sat): Internal final sign-off and creative direction handover into Stage 4 Pre-production & Production & Scheduling Cycle."
          : "Content Cycle Slot S1 (T-1 Wk Fri): Internal final sign-off and creative direction handover into Stage 4 Pre-production & Production & Scheduling Cycle.",
      weekNumber: 0,
      contentType: "Production Handover",
      stageKey: "PRE_PRODUCTION",
      stageOrder: 3,
      cycleType: "CONTENT_CYCLE" as const,
      operationalTrack: "CONTENT_STRATEGY" as const,
      cadenceSlot: "CONTENT_CYCLE_HANDOVER" as const,
      requiredRole: "CONTENT_WRITER" as const,
      dependsOnStageKey: null,
      productionCategory: "MONTHLY_SHOOT" as const,
      waveType: "MILESTONE" as const,
      estimatedHours: 2,
      shootLocation: null,
      equipmentRequired: null,
      isPieceWork: false,
      subActivities: null,
      scheduleDate: handExec,
      productionDeadline: handProd,
      executionDate: handExec,
      approvalDueDate: handAppr,
      approvalType: "CYCLE_HANDOVER",
      approverRole: "ADMIN",
      publishDate: handPub,
      finalOutStatus: "NOT_READY" as const,
      isClientVisible: false,
      isAdminVerified: false,
      exceptionStatus: null,
      delayAttribution: "NONE" as const,
      versionNumber: 1,
      calendarColorState: "HAVENT_INITIATED" as const,
      executionStatus: "HAVENT_INITIATED" as const,
      activityLog: [baseAudit],
      createdBy,
    },
  ];
}
