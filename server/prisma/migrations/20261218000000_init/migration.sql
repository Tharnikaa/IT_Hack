-- Extensions required by Campus360 (supported on Supabase PostgreSQL)
CREATE EXTENSION IF NOT EXISTS btree_gist;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('ADMIN', 'FACULTY', 'MAINTENANCE_STAFF', 'STUDENT');
CREATE TYPE "RoomType" AS ENUM ('LECTURE_HALL', 'LAB', 'SEMINAR_ROOM', 'AUDITORIUM');
CREATE TYPE "ClassroomStatus" AS ENUM ('ACTIVE', 'UNDER_MAINTENANCE');
CREATE TYPE "MaintenanceSource" AS ENUM ('MANUAL', 'ISSUE');
CREATE TYPE "BookingStatus" AS ENUM ('PENDING_APPROVAL', 'CONFIRMED', 'REJECTED', 'CANCELLED', 'COMPLETED');
CREATE TYPE "IssueLocationType" AS ENUM ('CLASSROOM', 'CORRIDOR', 'WASHROOM', 'STAIRS_LIFT', 'OUTDOOR', 'OTHER');
CREATE TYPE "IssueCategory" AS ENUM ('PROJECTOR_SMART_BOARD', 'ELECTRICAL', 'FURNITURE_SHORTAGE', 'FURNITURE_DEFECT', 'CLEANING', 'OTHER', 'PLUMBING', 'AIR_CONDITIONING', 'INTERNET_NETWORK');
CREATE TYPE "IssuePriority" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');
CREATE TYPE "IssueStatus" AS ENUM ('PENDING', 'ASSIGNED', 'IN_PROGRESS', 'ON_HOLD', 'RESOLVED', 'CLOSED', 'REJECTED');
CREATE TYPE "IssueImageType" AS ENUM ('REPORTED', 'REPAIR_COMPLETED');
CREATE TYPE "AssignmentStatus" AS ENUM ('ASSIGNED', 'ACCEPTED', 'ON_HOLD', 'COMPLETED', 'DECLINED', 'REASSIGNED');
CREATE TYPE "NotificationType" AS ENUM ('BOOKING_REQUESTED', 'BOOKING_CONFIRMED', 'BOOKING_REJECTED', 'BOOKING_CANCELLED', 'BOOKING_CONFLICT', 'ISSUE_CREATED', 'ISSUE_ASSIGNED', 'ASSIGNMENT_DECLINED', 'ISSUE_STATUS_UPDATED', 'ISSUE_RESOLVED', 'ISSUE_REOPENED', 'ISSUE_OVERDUE', 'ISSUE_UNASSIGNED_ALERT');
CREATE TYPE "NotificationRefType" AS ENUM ('BOOKING', 'ISSUE');

-- 1. users
CREATE TABLE "users" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "full_name" VARCHAR(255) NOT NULL,
    "email" VARCHAR(255) NOT NULL,
    "password_hash" VARCHAR(255) NOT NULL,
    "role" "UserRole" NOT NULL DEFAULT 'STUDENT',
    "department" VARCHAR(120),
    "phone" VARCHAR(40),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "token_version" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");
CREATE INDEX "users_email_idx" ON "users"("email");
CREATE INDEX "users_role_idx" ON "users"("role");

-- 2. buildings
CREATE TABLE "buildings" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" VARCHAR(255) NOT NULL,
    "code" VARCHAR(50) NOT NULL,
    "block_name" VARCHAR(120),
    "description" TEXT,
    "deleted_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "buildings_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "buildings_name_active_key" ON "buildings"("name") WHERE "deleted_at" IS NULL;
CREATE UNIQUE INDEX "buildings_code_active_key" ON "buildings"("code") WHERE "deleted_at" IS NULL;

-- 3. floors
CREATE TABLE "floors" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "building_id" UUID NOT NULL,
    "floor_number" INTEGER NOT NULL,
    "floor_name" VARCHAR(120) NOT NULL,
    "layout_width" INTEGER NOT NULL DEFAULT 1000,
    "layout_height" INTEGER NOT NULL DEFAULT 600,
    "layout_json" JSONB,
    "deleted_at" TIMESTAMPTZ,
    CONSTRAINT "floors_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "floors_building_id_fkey" FOREIGN KEY ("building_id") REFERENCES "buildings"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "floors_building_floor_active_key" ON "floors"("building_id", "floor_number") WHERE "deleted_at" IS NULL;

-- 4. classrooms
CREATE TABLE "classrooms" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "room_code" VARCHAR(50) NOT NULL,
    "room_number" VARCHAR(50) NOT NULL,
    "floor_id" UUID NOT NULL,
    "seating_capacity" INTEGER NOT NULL,
    "room_type" "RoomType" NOT NULL,
    "status" "ClassroomStatus" NOT NULL DEFAULT 'ACTIVE',
    "maintenance_source" "MaintenanceSource",
    "maintenance_until" DATE,
    "photo_urls" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "map_x" INTEGER,
    "map_y" INTEGER,
    "map_width" INTEGER,
    "map_height" INTEGER,
    "deleted_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "classrooms_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "classrooms_floor_id_fkey" FOREIGN KEY ("floor_id") REFERENCES "floors"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "classrooms_room_code_active_key" ON "classrooms"("room_code") WHERE "deleted_at" IS NULL;
CREATE INDEX "classrooms_floor_id_status_idx" ON "classrooms"("floor_id", "status");
CREATE INDEX "classrooms_seating_capacity_idx" ON "classrooms"("seating_capacity");

-- 5. facilities
CREATE TABLE "facilities" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" VARCHAR(120) NOT NULL,
    "icon" VARCHAR(80),
    CONSTRAINT "facilities_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "facilities_name_key" ON "facilities"("name");

-- 6. classroom_facilities
CREATE TABLE "classroom_facilities" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "classroom_id" UUID NOT NULL,
    "facility_id" UUID NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "is_operational" BOOLEAN NOT NULL DEFAULT true,
    CONSTRAINT "classroom_facilities_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "classroom_facilities_classroom_id_fkey" FOREIGN KEY ("classroom_id") REFERENCES "classrooms"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "classroom_facilities_facility_id_fkey" FOREIGN KEY ("facility_id") REFERENCES "facilities"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "classroom_facilities_classroom_id_facility_id_key" ON "classroom_facilities"("classroom_id", "facility_id");

-- 7. bookings
CREATE TABLE "bookings" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "classroom_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "purpose" TEXT,
    "expected_attendees" INTEGER,
    "booking_date" DATE NOT NULL,
    "start_time" TIME(0) NOT NULL,
    "end_time" TIME(0) NOT NULL,
    "status" "BookingStatus" NOT NULL DEFAULT 'CONFIRMED',
    "idempotency_key" VARCHAR(128),
    "approved_by" UUID,
    "rejection_reason" TEXT,
    "cancelled_by" UUID,
    "cancellation_reason" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "bookings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "bookings_classroom_id_fkey" FOREIGN KEY ("classroom_id") REFERENCES "classrooms"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "bookings_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "bookings_approved_by_fkey" FOREIGN KEY ("approved_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "bookings_cancelled_by_fkey" FOREIGN KEY ("cancelled_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "bookings_end_after_start_check" CHECK ("end_time" > "start_time")
);
CREATE UNIQUE INDEX "bookings_user_id_idempotency_key_key" ON "bookings"("user_id", "idempotency_key");
CREATE INDEX "bookings_classroom_id_booking_date_status_idx" ON "bookings"("classroom_id", "booking_date", "status");
CREATE INDEX "bookings_user_id_booking_date_idx" ON "bookings"("user_id", "booking_date");

-- Database-level exclusion constraint preventing overlapping CONFIRMED bookings
ALTER TABLE "bookings" ADD CONSTRAINT "no_overlapping_confirmed_bookings"
  EXCLUDE USING gist (
    "classroom_id" WITH =,
    tsrange(("booking_date" + "start_time"), ("booking_date" + "end_time"), '[)') WITH &&
  ) WHERE ("status" = 'CONFIRMED');

-- 8. maintenance_issues
CREATE TABLE "maintenance_issues" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "complaint_id" VARCHAR(32) NOT NULL,
    "reported_by" UUID NOT NULL,
    "building_id" UUID NOT NULL,
    "floor_id" UUID,
    "classroom_id" UUID,
    "location_type" "IssueLocationType" NOT NULL,
    "location_description" VARCHAR(255),
    "classroom_facility_id" UUID,
    "duplicate_of" UUID,
    "category" "IssueCategory" NOT NULL,
    "ai_predicted_category" "IssueCategory",
    "ai_confidence" DOUBLE PRECISION,
    "ai_summary" TEXT,
    "priority" "IssuePriority" NOT NULL,
    "is_safety_hazard" BOOLEAN NOT NULL DEFAULT false,
    "makes_room_unusable" BOOLEAN NOT NULL DEFAULT false,
    "room_blocked" BOOLEAN NOT NULL DEFAULT false,
    "unassigned_alert_at" TIMESTAMPTZ,
    "status" "IssueStatus" NOT NULL DEFAULT 'PENDING',
    "description" TEXT NOT NULL,
    "resolution_notes" TEXT,
    "resolved_at" TIMESTAMPTZ,
    "closed_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "maintenance_issues_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "maintenance_issues_reported_by_fkey" FOREIGN KEY ("reported_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "maintenance_issues_building_id_fkey" FOREIGN KEY ("building_id") REFERENCES "buildings"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "maintenance_issues_floor_id_fkey" FOREIGN KEY ("floor_id") REFERENCES "floors"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "maintenance_issues_classroom_id_fkey" FOREIGN KEY ("classroom_id") REFERENCES "classrooms"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "maintenance_issues_classroom_facility_id_fkey" FOREIGN KEY ("classroom_facility_id") REFERENCES "classroom_facilities"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "maintenance_issues_duplicate_of_fkey" FOREIGN KEY ("duplicate_of") REFERENCES "maintenance_issues"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "issues_classroom_location_check" CHECK (("location_type" = 'CLASSROOM') = ("classroom_id" IS NOT NULL)),
    CONSTRAINT "issues_location_presence_check" CHECK ("classroom_id" IS NOT NULL OR "location_description" IS NOT NULL),
    CONSTRAINT "issues_facility_requires_classroom_check" CHECK ("classroom_facility_id" IS NULL OR "classroom_id" IS NOT NULL)
);
CREATE UNIQUE INDEX "maintenance_issues_complaint_id_key" ON "maintenance_issues"("complaint_id");
CREATE INDEX "maintenance_issues_complaint_id_idx" ON "maintenance_issues"("complaint_id");
CREATE INDEX "maintenance_issues_status_idx" ON "maintenance_issues"("status");
CREATE INDEX "maintenance_issues_priority_idx" ON "maintenance_issues"("priority");
CREATE INDEX "maintenance_issues_category_idx" ON "maintenance_issues"("category");
CREATE INDEX "maintenance_issues_created_at_idx" ON "maintenance_issues"("created_at");
CREATE INDEX "maintenance_issues_classroom_id_idx" ON "maintenance_issues"("classroom_id");
CREATE INDEX "maintenance_issues_classroom_id_category_created_at_idx" ON "maintenance_issues"("classroom_id", "category", "created_at");

-- 9. issue_images
CREATE TABLE "issue_images" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "issue_id" UUID NOT NULL,
    "image_url" VARCHAR(500) NOT NULL,
    "image_type" "IssueImageType" NOT NULL,
    "uploaded_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "issue_images_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "issue_images_issue_id_fkey" FOREIGN KEY ("issue_id") REFERENCES "maintenance_issues"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "issue_images_uploaded_by_fkey" FOREIGN KEY ("uploaded_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- 10. issue_status_history
CREATE TABLE "issue_status_history" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "issue_id" UUID NOT NULL,
    "from_status" "IssueStatus",
    "to_status" "IssueStatus" NOT NULL,
    "changed_by" UUID NOT NULL,
    "note" TEXT,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "issue_status_history_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "issue_status_history_issue_id_fkey" FOREIGN KEY ("issue_id") REFERENCES "maintenance_issues"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "issue_status_history_changed_by_fkey" FOREIGN KEY ("changed_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "issue_status_history_issue_id_created_at_idx" ON "issue_status_history"("issue_id", "created_at");

-- 11. maintenance_staff
CREATE TABLE "maintenance_staff" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "specializations" "IssueCategory"[] NOT NULL DEFAULT ARRAY[]::"IssueCategory"[],
    "is_available" BOOLEAN NOT NULL DEFAULT true,
    "max_active_tasks" INTEGER NOT NULL DEFAULT 5,
    CONSTRAINT "maintenance_staff_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "maintenance_staff_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "maintenance_staff_user_id_key" ON "maintenance_staff"("user_id");

-- 12. staff_assignments
CREATE TABLE "staff_assignments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "issue_id" UUID NOT NULL,
    "staff_id" UUID NOT NULL,
    "assigned_by" UUID NOT NULL,
    "deadline" TIMESTAMPTZ NOT NULL,
    "accepted_at" TIMESTAMPTZ,
    "decline_reason" TEXT,
    "overdue_notified_at" TIMESTAMPTZ,
    "assignment_status" "AssignmentStatus" NOT NULL DEFAULT 'ASSIGNED',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "staff_assignments_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "staff_assignments_issue_id_fkey" FOREIGN KEY ("issue_id") REFERENCES "maintenance_issues"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "staff_assignments_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "maintenance_staff"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "staff_assignments_assigned_by_fkey" FOREIGN KEY ("assigned_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "staff_assignments_staff_id_assignment_status_idx" ON "staff_assignments"("staff_id", "assignment_status");
CREATE INDEX "staff_assignments_issue_id_idx" ON "staff_assignments"("issue_id");
CREATE UNIQUE INDEX "staff_assignments_one_active_per_issue_key" ON "staff_assignments"("issue_id") WHERE "assignment_status" IN ('ASSIGNED', 'ACCEPTED', 'ON_HOLD');

-- 13. notifications
CREATE TABLE "notifications" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "type" "NotificationType" NOT NULL,
    "title" VARCHAR(255) NOT NULL,
    "message" TEXT NOT NULL,
    "reference_type" "NotificationRefType",
    "reference_id" UUID,
    "is_read" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "notifications_user_id_is_read_created_at_idx" ON "notifications"("user_id", "is_read", "created_at");

-- 14. complaint_counters
CREATE TABLE "complaint_counters" (
    "year" INTEGER NOT NULL,
    "last_value" INTEGER NOT NULL,
    CONSTRAINT "complaint_counters_pkey" PRIMARY KEY ("year")
);
