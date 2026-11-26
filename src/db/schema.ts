import {
  pgTable,
  pgEnum,
  serial,
  text,
  integer,
  boolean,
  timestamp,
  date,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export const userRoleEnum = pgEnum("user_role", ["ADMIN", "USER"]);
export const accountStatusEnum = pgEnum("account_status", [
  "PENDING_APPROVAL",
  "ACTIVE",
  "REMOVED",
]);
export const calendarColorStateEnum = pgEnum("calendar_color_state", [
  "COMPLETE",
  "PENDING",
  "DEADLINE_MISSED",
  "HAVENT_INITIATED",
]);
export const executionStatusEnum = pgEnum("execution_status", [
  "HAVENT_INITIATED",
  "PENDING",
  "IN_REVIEW",
  "COMPLETE",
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

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  username: text("username").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  role: userRoleEnum("role").notNull().default("USER"),
  accountStatus: accountStatusEnum("account_status")
    .notNull()
    .default("PENDING_APPROVAL"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const clients = pgTable("clients", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  timelineLabel: text("timeline_label").notNull(),
  startDate: date("start_date"),
  endDate: date("end_date"),
  notes: text("notes"),
  isArchived: boolean("is_archived").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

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

export const calendarTasks = pgTable("calendar_tasks", {
  id: serial("id").primaryKey(),
  clientId: integer("client_id")
    .notNull()
    .references(() => clients.id, { onDelete: "cascade" }),
  assignedUserId: integer("assigned_user_id").references(() => users.id, {
    onDelete: "set null",
  }),
  title: text("title").notNull(),
  description: text("description"),
  weekNumber: integer("week_number"),
  platform: text("platform"),
  contentType: text("content_type"),
  contentDetails: text("content_details"),
  scheduleDate: date("schedule_date").notNull(),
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
});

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