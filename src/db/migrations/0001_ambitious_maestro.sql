CREATE TYPE "public"."approval_decision" AS ENUM('SUBMITTED', 'APPROVED', 'CHANGES_REQUESTED');--> statement-breakpoint
CREATE TYPE "public"."client_plan_tier" AS ENUM('MOMENTUM', 'GROWTH', 'AUTHORITY', 'CUSTOM');--> statement-breakpoint
CREATE TYPE "public"."client_query_status" AS ENUM('OPEN', 'IN_REVIEW', 'RESOLVED');--> statement-breakpoint
CREATE TYPE "public"."content_item_status" AS ENUM('PLANNED', 'IN_PROGRESS', 'READY_FOR_REVIEW', 'APPROVED', 'PUBLISHED');--> statement-breakpoint
CREATE TYPE "public"."final_out_status" AS ENUM('NOT_READY', 'PENDING_ADMIN_APPROVAL', 'ADMIN_CHANGES_REQUESTED', 'PENDING_CLIENT_APPROVAL', 'CLIENT_CHANGES_REQUESTED', 'APPROVED');--> statement-breakpoint
CREATE TYPE "public"."monthly_plan_status" AS ENUM('DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'CHANGES_REQUESTED');--> statement-breakpoint
CREATE TYPE "public"."workflow_mode" AS ENUM('STANDARD_8_STAGE', 'CUSTOM');--> statement-breakpoint
ALTER TYPE "public"."user_role" ADD VALUE 'CLIENT';--> statement-breakpoint
CREATE TABLE "client_queries" (
	"id" serial PRIMARY KEY NOT NULL,
	"client_id" integer NOT NULL,
	"created_by_user_id" integer NOT NULL,
	"plan_id" integer,
	"content_item_id" integer,
	"subject" text NOT NULL,
	"message" text NOT NULL,
	"status" "client_query_status" DEFAULT 'OPEN' NOT NULL,
	"admin_reply" text,
	"replied_by_user_id" integer,
	"replied_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "client_workflow_stages" (
	"id" serial PRIMARY KEY NOT NULL,
	"client_id" integer NOT NULL,
	"stage_key" text NOT NULL,
	"label" text NOT NULL,
	"sort_order" integer DEFAULT 1 NOT NULL,
	"is_standard" boolean DEFAULT true NOT NULL,
	"is_enabled" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "content_items" (
	"id" serial PRIMARY KEY NOT NULL,
	"plan_id" integer NOT NULL,
	"client_id" integer NOT NULL,
	"scheduled_date" date NOT NULL,
	"title" text NOT NULL,
	"channel" text NOT NULL,
	"content_format" text NOT NULL,
	"brief_or_caption" text,
	"asset_url" text,
	"status" "content_item_status" DEFAULT 'PLANNED' NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "final_out_approvals" (
	"id" serial PRIMARY KEY NOT NULL,
	"task_id" integer NOT NULL,
	"client_id" integer NOT NULL,
	"round_number" integer DEFAULT 1 NOT NULL,
	"actor_user_id" integer NOT NULL,
	"actor_role" "user_role" NOT NULL,
	"action" "approval_decision" NOT NULL,
	"stage_scope" text NOT NULL,
	"asset_url" text,
	"remarks" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "monthly_content_plans" (
	"id" serial PRIMARY KEY NOT NULL,
	"client_id" integer NOT NULL,
	"target_year" integer NOT NULL,
	"target_month" integer NOT NULL,
	"approval_anchor_date" date NOT NULL,
	"plan_tier_snapshot" "client_plan_tier" NOT NULL,
	"status" "monthly_plan_status" DEFAULT 'PENDING_APPROVAL' NOT NULL,
	"overview_notes" text,
	"client_feedback" text,
	"approved_by_user_id" integer,
	"approved_at" timestamp with time zone,
	"created_by_user_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "calendar_tasks" ADD COLUMN "content_item_id" integer;--> statement-breakpoint
ALTER TABLE "calendar_tasks" ADD COLUMN "stage_key" text;--> statement-breakpoint
ALTER TABLE "calendar_tasks" ADD COLUMN "stage_order" integer;--> statement-breakpoint
ALTER TABLE "calendar_tasks" ADD COLUMN "sub_activities" jsonb;--> statement-breakpoint
ALTER TABLE "calendar_tasks" ADD COLUMN "production_deadline" date;--> statement-breakpoint
ALTER TABLE "calendar_tasks" ADD COLUMN "execution_date" date;--> statement-breakpoint
ALTER TABLE "calendar_tasks" ADD COLUMN "publish_date" date;--> statement-breakpoint
ALTER TABLE "calendar_tasks" ADD COLUMN "approved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "calendar_tasks" ADD COLUMN "final_out_status" "final_out_status" DEFAULT 'NOT_READY' NOT NULL;--> statement-breakpoint
ALTER TABLE "calendar_tasks" ADD COLUMN "final_out_asset_url" text;--> statement-breakpoint
ALTER TABLE "calendar_tasks" ADD COLUMN "is_client_visible" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN "plan_tier" "client_plan_tier" DEFAULT 'MOMENTUM' NOT NULL;--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN "workflow_mode" "workflow_mode" DEFAULT 'STANDARD_8_STAGE' NOT NULL;--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN "is_workflow_initialized" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN "monthly_price_inr" integer DEFAULT 15000 NOT NULL;--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN "rollout_week_slot" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "client_id" integer;--> statement-breakpoint
ALTER TABLE "client_queries" ADD CONSTRAINT "client_queries_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "client_queries" ADD CONSTRAINT "client_queries_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "client_queries" ADD CONSTRAINT "client_queries_plan_id_monthly_content_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."monthly_content_plans"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "client_queries" ADD CONSTRAINT "client_queries_content_item_id_content_items_id_fk" FOREIGN KEY ("content_item_id") REFERENCES "public"."content_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "client_queries" ADD CONSTRAINT "client_queries_replied_by_user_id_users_id_fk" FOREIGN KEY ("replied_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "client_workflow_stages" ADD CONSTRAINT "client_workflow_stages_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_items" ADD CONSTRAINT "content_items_plan_id_monthly_content_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."monthly_content_plans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "content_items" ADD CONSTRAINT "content_items_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "final_out_approvals" ADD CONSTRAINT "final_out_approvals_task_id_calendar_tasks_id_fk" FOREIGN KEY ("task_id") REFERENCES "public"."calendar_tasks"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "final_out_approvals" ADD CONSTRAINT "final_out_approvals_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "final_out_approvals" ADD CONSTRAINT "final_out_approvals_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "monthly_content_plans" ADD CONSTRAINT "monthly_content_plans_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "monthly_content_plans" ADD CONSTRAINT "monthly_content_plans_approved_by_user_id_users_id_fk" FOREIGN KEY ("approved_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "monthly_content_plans" ADD CONSTRAINT "monthly_content_plans_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "client_queries_client_status_idx" ON "client_queries" USING btree ("client_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "client_workflow_stages_client_key_idx" ON "client_workflow_stages" USING btree ("client_id","stage_key");--> statement-breakpoint
CREATE INDEX "client_workflow_stages_client_order_idx" ON "client_workflow_stages" USING btree ("client_id","sort_order");--> statement-breakpoint
CREATE INDEX "content_items_plan_date_idx" ON "content_items" USING btree ("plan_id","scheduled_date");--> statement-breakpoint
CREATE INDEX "content_items_client_date_idx" ON "content_items" USING btree ("client_id","scheduled_date");--> statement-breakpoint
CREATE INDEX "final_out_approvals_task_idx" ON "final_out_approvals" USING btree ("task_id","created_at");--> statement-breakpoint
CREATE INDEX "final_out_approvals_client_idx" ON "final_out_approvals" USING btree ("client_id");--> statement-breakpoint
CREATE UNIQUE INDEX "monthly_content_plans_client_ym_idx" ON "monthly_content_plans" USING btree ("client_id","target_year","target_month");--> statement-breakpoint
CREATE INDEX "monthly_content_plans_anchor_idx" ON "monthly_content_plans" USING btree ("client_id","approval_anchor_date");--> statement-breakpoint
ALTER TABLE "calendar_tasks" ADD CONSTRAINT "calendar_tasks_content_item_id_content_items_id_fk" FOREIGN KEY ("content_item_id") REFERENCES "public"."content_items"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_client_id_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."clients"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "calendar_tasks_client_stage_idx" ON "calendar_tasks" USING btree ("client_id","stage_key");--> statement-breakpoint
CREATE INDEX "users_client_id_idx" ON "users" USING btree ("client_id");