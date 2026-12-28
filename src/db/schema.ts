import {
  pgTable,
  pgEnum,
  serial,
  text,
  integer,
  boolean,
  timestamp,
  date,
  jsonb,
  uniqueIndex,
  index,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import type {
  ClientProductionPolicy,
  CycleCloseoutSummary,
  EmployeeRoleScope,
  OutOfScopeFlag,
  SubActivityItem,
  TaskAuditEntry,
} from "@/lib/content-rollout";

export const userRoleEnum = pgEnum("user_role", ["ADMIN", "USER", "CLIENT"]);

export const accountStatusEnum = pgEnum("account_status", [
  "PENDING_APPROVAL",
  "ACTIVE",
  "REMOVED",
]);

export const clientPlanTierEnum = pgEnum("client_plan_tier", [
  "MOMENTUM",
  "GROWTH",
  "AUTHORITY",
  "CUSTOM",
]);

export const workflowModeEnum = pgEnum("workflow_mode", [
  "STANDARD_8_STAGE",
  "CUSTOM",
]);

export const monthlyPlanStatusEnum = pgEnum("monthly_plan_status", [
  "DRAFT",
  "PENDING_APPROVAL",
  "APPROVED",
  "CHANGES_REQUESTED",
]);

export const contentItemStatusEnum = pgEnum("content_item_status", [
  "PLANNED",
  "IN_PROGRESS",
  "READY_FOR_REVIEW",
  "APPROVED",
  "PUBLISHED",
]);

export const clientQueryStatusEnum = pgEnum("client_query_status", [
  "OPEN",
  "IN_REVIEW",
  "RESOLVED",
]);

export const calendarColorStateEnum = pgEnum("calendar_color_state", [
  "COMPLETE",
  "PENDING",
  "DEADLINE_MISSED",
  "HAVENT_INITIATED",
]);

export const executionStatusEnum = pgEnum("execution_status", [
  "HAVENT_INITIATED",
  "IN_PROGRESS",
  "SENT_FOR_REVIEW",
  "PENDING",
  "IN_REVIEW",
  "COMPLETE",
]);

export const finalOutStatusEnum = pgEnum("final_out_status", [
  "NOT_READY",
  "PENDING_ADMIN_APPROVAL",
  "ADMIN_CHANGES_REQUESTED",
  "PENDING_CLIENT_APPROVAL",
  "CLIENT_CHANGES_REQUESTED",
  "APPROVED",
]);

export const approvalDecisionEnum = pgEnum("approval_decision", [
  "SUBMITTED",
  "APPROVED",
  "CHANGES_REQUESTED",
]);

export const reviewStatusEnum = pgEnum("review_status", [
  "PENDING_REVIEW",
  "APPROVED",
  "REJECTED",
]);

export const issueStatusEnum = pgEnum("issue_status", [
  "OPEN",
  "IN_PROGRESS",
  "RESOLVED",
]);

export const handoverStatusEnum = pgEnum("handover_status", [
  "PENDING",
  "APPROVED",
  "REJECTED",
]);

export const users = pgTable(
  "users",
  {
    id: serial("id").primaryKey(),
    username: text("username").notNull().unique(),
    passwordHash: text("password_hash").notNull(),
    role: userRoleEnum("role").notNull().default("USER"),
    accountStatus: accountStatusEnum("account_status")
      .notNull()
      .default("PENDING_APPROVAL"),
    // Populated for CLIENT users to enforce strict single-tenant data isolation; null for ADMIN/USER
    clientId: integer("client_id").references((): AnyPgColumn => clients.id, {
      onDelete: "restrict",
    }),
    staffTrack: text("staff_track"),
    roleScopes: jsonb("role_scopes").$type<EmployeeRoleScope[] | null>(),
    weeklyCapacityHours: integer("weekly_capacity_hours").notNull().default(40),
    unavailableDates: jsonb("unavailable_dates").$type<string[] | null>(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("users_client_id_idx").on(table.clientId)]
);

export const clients = pgTable("clients", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  timelineLabel: text("timeline_label").notNull(),
  planTier: clientPlanTierEnum("plan_tier").notNull().default("MOMENTUM"),
  workflowMode: workflowModeEnum("workflow_mode")
    .notNull()
    .default("STANDARD_8_STAGE"),
  isWorkflowInitialized: boolean("is_workflow_initialized")
    .notNull()
    .default(false),
  // Defaults align with Momentum (₹15,000), Growth (₹35,000), Authority (₹75,000) while allowing custom overrides
  monthlyPriceInr: integer("monthly_price_inr").notNull().default(15000),
  // 1 = Group A (W1), 2 = Group B (W2), 3 = Group C (W3), 4 = Group D (W4)
  rolloutWeekSlot: integer("rollout_week_slot").notNull().default(1),
  slotCode: text("slot_code"),
  clientGroup: text("client_group"),
  operationalFocus: text("operational_focus"),
  productionPolicy: jsonb("production_policy").$type<ClientProductionPolicy | null>(),
  sundayExceptionAllowed: boolean("sunday_exception_allowed").notNull().default(false),
  sundayExceptionNote: text("sunday_exception_note"),
  holidayDates: jsonb("holiday_dates").$type<string[] | null>(),
  cycleStatus: text("cycle_status").notNull().default("ACTIVE"),
  closedOutAt: timestamp("closed_out_at", { withTimezone: true }),
  closeoutSummary: jsonb("closeout_summary").$type<CycleCloseoutSummary | null>(),
  startDate: date("start_date"),
  endDate: date("end_date"),
  contentCycleStartDate: date("content_cycle_start_date"),
  contentCycleEndDate: date("content_cycle_end_date"),
  notes: text("notes"),
  isPortalVisible: boolean("is_portal_visible").notNull().default(true),
  isArchived: boolean("is_archived").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const clientWorkflowStages = pgTable(
  "client_workflow_stages",
  {
    id: serial("id").primaryKey(),
    clientId: integer("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "cascade" }),
    stageKey: text("stage_key").notNull(),
    label: text("label").notNull(),
    sortOrder: integer("sort_order").notNull().default(1),
    isStandard: boolean("is_standard").notNull().default(true),
    isEnabled: boolean("is_enabled").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("client_workflow_stages_client_key_idx").on(
      table.clientId,
      table.stageKey
    ),
    index("client_workflow_stages_client_order_idx").on(
      table.clientId,
      table.sortOrder
    ),
  ]
);

export const clientAssignments = pgTable(
  "client_assignments",
  {
    id: serial("id").primaryKey(),
    clientId: integer("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "cascade" }),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    assignedBy: integer("assigned_by")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("client_assignments_client_user_idx").on(
      table.clientId,
      table.userId
    ),
  ]
);

// One monthly content plan per client & target month; approvalAnchorDate is the last day of the prior month (YYYY-MM-DD)
export const monthlyContentPlans = pgTable(
  "monthly_content_plans",
  {
    id: serial("id").primaryKey(),
    clientId: integer("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "cascade" }),
    targetYear: integer("target_year").notNull(),
    targetMonth: integer("target_month").notNull(), // 1..12
    approvalAnchorDate: date("approval_anchor_date").notNull(),
    planTierSnapshot: clientPlanTierEnum("plan_tier_snapshot").notNull(),
    waveType: text("wave_type").default("MONTHLY_PLAN"),
    weekNumber: integer("week_number"),
    isAdminVerified: boolean("is_admin_verified").notNull().default(false),
    adminVerifiedByUserId: integer("admin_verified_by_user_id").references(
      () => users.id,
      { onDelete: "set null" }
    ),
    adminVerifiedAt: timestamp("admin_verified_at", { withTimezone: true }),
    status: monthlyPlanStatusEnum("status")
      .notNull()
      .default("PENDING_APPROVAL"),
    overviewNotes: text("overview_notes"),
    clientFeedback: text("client_feedback"),
    writtenClientExceptionNote: text("written_client_exception_note"),
    reminderStage: text("reminder_stage").default("NONE"),
    versionNumber: integer("version_number").notNull().default(1),
    approvedByUserId: integer("approved_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    submittedForClientAt: timestamp("submitted_for_client_at", {
      withTimezone: true,
    }),
    approvalDueAt: timestamp("approval_due_at", { withTimezone: true }),
    followUpCount: integer("follow_up_count").notNull().default(0),
    lastFollowUpAt: timestamp("last_follow_up_at", { withTimezone: true }),
    noResponseAdvancedAt: timestamp("no_response_advanced_at", {
      withTimezone: true,
    }),
    revisionCount: integer("revision_count").notNull().default(0),
    createdByUserId: integer("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("monthly_content_plans_client_ym_idx").on(
      table.clientId,
      table.targetYear,
      table.targetMonth
    ),
    index("monthly_content_plans_anchor_idx").on(
      table.clientId,
      table.approvalAnchorDate
    ),
  ]
);

export const contentItems = pgTable(
  "content_items",
  {
    id: serial("id").primaryKey(),
    planId: integer("plan_id")
      .notNull()
      .references(() => monthlyContentPlans.id, { onDelete: "cascade" }),
    clientId: integer("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "cascade" }),
    scheduledDate: date("scheduled_date").notNull(),
    title: text("title").notNull(),
    channel: text("channel").notNull(),
    contentFormat: text("content_format").notNull(),
    briefOrCaption: text("brief_or_caption"),
    assetUrl: text("asset_url"),
    status: contentItemStatusEnum("status").notNull().default("PLANNED"),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("content_items_plan_date_idx").on(table.planId, table.scheduledDate),
    index("content_items_client_date_idx").on(
      table.clientId,
      table.scheduledDate
    ),
  ]
);

export const clientQueries = pgTable(
  "client_queries",
  {
    id: serial("id").primaryKey(),
    clientId: integer("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "cascade" }),
    createdByUserId: integer("created_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    planId: integer("plan_id").references(() => monthlyContentPlans.id, {
      onDelete: "set null",
    }),
    contentItemId: integer("content_item_id").references(() => contentItems.id, {
      onDelete: "set null",
    }),
    subject: text("subject").notNull(),
    message: text("message").notNull(),
    status: clientQueryStatusEnum("status").notNull().default("OPEN"),
    adminReply: text("admin_reply"),
    repliedByUserId: integer("replied_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    repliedAt: timestamp("replied_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("client_queries_client_status_idx").on(table.clientId, table.status),
  ]
);

export const calendarTasks = pgTable(
  "calendar_tasks",
  {
    id: serial("id").primaryKey(),
    clientId: integer("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "cascade" }),
    assignedUserId: integer("assigned_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    contentItemId: integer("content_item_id").references(() => contentItems.id, {
      onDelete: "set null",
    }),
    title: text("title").notNull(),
    description: text("description"),
    weekNumber: integer("week_number"),
    platform: text("platform"),
    contentType: text("content_type"),
    contentDetails: text("content_details"),
    stageKey: text("stage_key"),
    stageOrder: integer("stage_order"),
    cycleType: text("cycle_type")
      .notNull()
      .default("PRODUCTION_SCHEDULING_CYCLE"),
    operationalTrack: text("operational_track"),
    cadenceSlot: text("cadence_slot"),
    requiredRole: text("required_role"),
    prerequisiteTaskId: integer("prerequisite_task_id"),
    autoAssignmentNote: text("auto_assignment_note"),
    productionCategory: text("production_category"),
    waveType: text("wave_type"),
    estimatedHours: integer("estimated_hours"),
    shootLocation: text("shoot_location"),
    equipmentRequired: text("equipment_required"),
    isPieceWork: boolean("is_piece_work").notNull().default(false),
    subActivities: jsonb("sub_activities").$type<SubActivityItem[]>(),
    // Primary calendar display date (fallback display key; distinct 4 dates stored below)
    scheduleDate: date("schedule_date").notNull(),
    productionDeadline: date("production_deadline"),
    executionDate: date("execution_date"),
    approvalDueDate: date("approval_due_date"),
    approvalType: text("approval_type"),
    approverRole: text("approver_role"),
    publishDate: date("publish_date"),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
    submittedForClientAt: timestamp("submitted_for_client_at", {
      withTimezone: true,
    }),
    approvalDueAt: timestamp("approval_due_at", { withTimezone: true }),
    followUpCount: integer("follow_up_count").notNull().default(0),
    lastFollowUpAt: timestamp("last_follow_up_at", { withTimezone: true }),
    noResponseAdvancedAt: timestamp("no_response_advanced_at", {
      withTimezone: true,
    }),
    outOfScopeFlags: jsonb("out_of_scope_flags").$type<OutOfScopeFlag[] | null>(),
    extraScopeNotes: text("extra_scope_notes"),
    finalOutStatus: finalOutStatusEnum("final_out_status")
      .notNull()
      .default("NOT_READY"),
    finalOutAssetUrl: text("final_out_asset_url"),
    isClientVisible: boolean("is_client_visible").notNull().default(true),
    isAdminVerified: boolean("is_admin_verified").notNull().default(false),
    exceptionStatus: text("exception_status"),
    delayAttribution: text("delay_attribution").default("NONE"),
    isAtRisk: boolean("is_at_risk").notNull().default(false),
    versionNumber: integer("version_number").notNull().default(1),
    parentTaskId: integer("parent_task_id"),
    reminderStage: text("reminder_stage").default("NONE"),
    writtenClientExceptionNote: text("written_client_exception_note"),
    activityLog: jsonb("activity_log").$type<TaskAuditEntry[] | null>(),
    calendarColorState: calendarColorStateEnum("calendar_color_state")
      .notNull()
      .default("HAVENT_INITIATED"),
    executionStatus: executionStatusEnum("execution_status")
      .notNull()
      .default("HAVENT_INITIATED"),
    createdBy: integer("created_by")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("calendar_tasks_client_stage_idx").on(table.clientId, table.stageKey),
    index("calendar_tasks_client_cycle_idx").on(table.clientId, table.cycleType),
  ]
);

export const finalOutApprovals = pgTable(
  "final_out_approvals",
  {
    id: serial("id").primaryKey(),
    taskId: integer("task_id")
      .notNull()
      .references(() => calendarTasks.id, { onDelete: "cascade" }),
    clientId: integer("client_id")
      .notNull()
      .references(() => clients.id, { onDelete: "cascade" }),
    roundNumber: integer("round_number").notNull().default(1),
    actorUserId: integer("actor_user_id")
      .notNull()
      .references(() => users.id),
    actorRole: userRoleEnum("actor_role").notNull(),
    action: approvalDecisionEnum("action").notNull(),
    stageScope: text("stage_scope").notNull(), // STAFF_SUBMISSION | ADMIN_REVIEW | CLIENT_REVIEW
    assetUrl: text("asset_url"),
    remarks: text("remarks"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("final_out_approvals_task_idx").on(table.taskId, table.createdAt),
    index("final_out_approvals_client_idx").on(table.clientId),
  ]
);

export const statusUpdates = pgTable("status_updates", {
  id: serial("id").primaryKey(),
  taskId: integer("task_id")
    .notNull()
    .references(() => calendarTasks.id, { onDelete: "cascade" }),
  submittedBy: integer("submitted_by")
    .notNull()
    .references(() => users.id),
  proposedStatus: executionStatusEnum("proposed_status").notNull(),
  remarks: text("remarks").notNull(),
  reviewStatus: reviewStatusEnum("review_status")
    .notNull()
    .default("PENDING_REVIEW"),
  reviewedBy: integer("reviewed_by").references(() => users.id),
  adminRemarks: text("admin_remarks"),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const issues = pgTable("issues", {
  id: serial("id").primaryKey(),
  taskId: integer("task_id").references(() => calendarTasks.id, {
    onDelete: "set null",
  }),
  clientId: integer("client_id")
    .notNull()
    .references(() => clients.id, { onDelete: "cascade" }),
  raisedBy: integer("raised_by")
    .notNull()
    .references(() => users.id),
  title: text("title").notNull(),
  remarks: text("remarks").notNull(),
  status: issueStatusEnum("status").notNull().default("OPEN"),
  resolutionRemarks: text("resolution_remarks"),
  resolvedBy: integer("resolved_by").references(() => users.id),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const handoverRequests = pgTable("handover_requests", {
  id: serial("id").primaryKey(),
  taskId: integer("task_id")
    .notNull()
    .references(() => calendarTasks.id, { onDelete: "cascade" }),
  requestedBy: integer("requested_by")
    .notNull()
    .references(() => users.id),
  targetUserId: integer("target_user_id").references(() => users.id),
  remarks: text("remarks").notNull(),
  status: handoverStatusEnum("status").notNull().default("PENDING"),
  decidedBy: integer("decided_by").references(() => users.id),
  decisionRemarks: text("decision_remarks"),
  decidedAt: timestamp("decided_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const notifications = pgTable(
  "notifications",
  {
    id: serial("id").primaryKey(),
    recipientUserId: integer("recipient_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    actorUserId: integer("actor_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    clientId: integer("client_id").references(() => clients.id, {
      onDelete: "cascade",
    }),
    taskId: integer("task_id").references(() => calendarTasks.id, {
      onDelete: "cascade",
    }),
    type: text("type").notNull(),
    title: text("title").notNull(),
    message: text("message").notNull(),
    linkHref: text("link_href"),
    isRead: boolean("is_read").notNull().default(false),
    readAt: timestamp("read_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("notifications_recipient_read_idx").on(
      table.recipientUserId,
      table.isRead,
      table.createdAt
    ),
  ]
);
