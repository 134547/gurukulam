-- ============================================================================
-- S.V.N. Gurukulam Residential School — Complete Safe Additive Migration
-- Module 1: Biometric Staff Attendance (ZKTeco LX50 SSR USB + Local Sync)
-- Module 2: Monthly Tests & Marks Management (1st & 15th, Max 20 Marks)
--
-- Safe to run on BOTH a new project AND an existing Supabase (PostgreSQL) DB.
-- Non-destructive: uses IF NOT EXISTS everywhere; keeps ALL existing data.
-- Paste into Supabase Dashboard -> SQL Editor -> Run
-- ============================================================================

-- 1. Extend existing `public.teachers` with biometric ID & individual schedules
ALTER TABLE public.teachers
  ADD COLUMN IF NOT EXISTS teacher_shift_start TEXT NOT NULL DEFAULT '08:30';
ALTER TABLE public.teachers
  ADD COLUMN IF NOT EXISTS teacher_shift_end TEXT NOT NULL DEFAULT '15:00';
ALTER TABLE public.teachers
  ADD COLUMN IF NOT EXISTS biometric_enroll_id TEXT NOT NULL DEFAULT '';
ALTER TABLE public.teachers
  ADD COLUMN IF NOT EXISTS teacher_working_days JSONB NOT NULL DEFAULT '["Mon","Tue","Wed","Thu","Fri","Sat"]'::jsonb;
ALTER TABLE public.teachers
  ADD COLUMN IF NOT EXISTS teacher_grace_minutes INTEGER NOT NULL DEFAULT 15;
ALTER TABLE public.teachers
  ADD COLUMN IF NOT EXISTS teacher_late_threshold INTEGER NOT NULL DEFAULT 15;
ALTER TABLE public.teachers
  ADD COLUMN IF NOT EXISTS teacher_early_departure_minutes INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.teachers
  ADD COLUMN IF NOT EXISTS teacher_break_minutes INTEGER NOT NULL DEFAULT 0;

CREATE UNIQUE INDEX IF NOT EXISTS idx_teachers_unique_biometric_enroll_id
  ON public.teachers (LOWER(biometric_enroll_id))
  WHERE biometric_enroll_id <> '';

-- 2. Biometric Device Configuration (`public.biometric_device_config`)
CREATE TABLE IF NOT EXISTS public.biometric_device_config (
  id TEXT PRIMARY KEY DEFAULT 'zkteco_lx50_primary',
  device_model TEXT NOT NULL DEFAULT 'ZKTeco LX50',
  device_name TEXT NOT NULL DEFAULT 'School Main Gate Biometric (LX50)',
  connection_mode TEXT NOT NULL DEFAULT 'USB Flash Drive / Local Computer Sync',
  status TEXT NOT NULL DEFAULT 'Disconnected'
    CHECK (status IN ('Connected', 'Disconnected', 'Syncing', 'Error')),
  grace_minutes INTEGER NOT NULL DEFAULT 15,
  default_shift_start TEXT NOT NULL DEFAULT '08:30',
  default_shift_end TEXT NOT NULL DEFAULT '15:00',
  total_received INTEGER NOT NULL DEFAULT 0,
  pending_count INTEGER NOT NULL DEFAULT 0,
  failed_count INTEGER NOT NULL DEFAULT 0,
  last_synced_at TEXT NOT NULL DEFAULT '',
  last_synced_by TEXT NOT NULL DEFAULT '',
  last_error TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT ''
);

-- 3. Individual Teacher Schedules & Biometric Mapping (`public.staff_schedules`)
CREATE TABLE IF NOT EXISTS public.staff_schedules (
  teacher_id TEXT PRIMARY KEY,
  teacher_name TEXT NOT NULL DEFAULT '',
  biometric_enroll_id TEXT NOT NULL DEFAULT '',
  working_days JSONB NOT NULL DEFAULT '["Mon","Tue","Wed","Thu","Fri","Sat"]'::jsonb,
  expected_arrival TEXT NOT NULL DEFAULT '08:30',
  expected_departure TEXT NOT NULL DEFAULT '15:00',
  grace_minutes INTEGER NOT NULL DEFAULT 15,
  late_threshold_minutes INTEGER NOT NULL DEFAULT 15,
  early_departure_minutes INTEGER NOT NULL DEFAULT 0,
  break_minutes INTEGER NOT NULL DEFAULT 0,
  updated_by TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT ''
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_staff_schedules_unique_enroll
  ON public.staff_schedules (LOWER(biometric_enroll_id))
  WHERE biometric_enroll_id <> '';

-- 4. Raw Biometric Attendance Punches (`public.biometric_logs`)
CREATE TABLE IF NOT EXISTS public.biometric_logs (
  id TEXT PRIMARY KEY,
  device_model TEXT NOT NULL DEFAULT 'ZKTeco LX50',
  enroll_id TEXT NOT NULL,
  teacher_id TEXT NOT NULL DEFAULT '',
  teacher_name TEXT NOT NULL DEFAULT '',
  punch_timestamp TEXT NOT NULL,
  punch_date TEXT NOT NULL,
  punch_time TEXT NOT NULL,
  verify_mode TEXT NOT NULL DEFAULT 'Fingerprint',
  punch_state TEXT NOT NULL DEFAULT 'Auto',
  source TEXT NOT NULL DEFAULT 'Biometric',
  sync_batch_id TEXT NOT NULL DEFAULT '',
  sync_status TEXT NOT NULL DEFAULT 'synced'
    CHECK (sync_status IN ('synced', 'pending', 'failed')),
  error_message TEXT NOT NULL DEFAULT '',
  raw_line TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT ''
);

ALTER TABLE public.biometric_logs
  ADD COLUMN IF NOT EXISTS sync_status TEXT NOT NULL DEFAULT 'synced';
ALTER TABLE public.biometric_logs
  ADD COLUMN IF NOT EXISTS error_message TEXT NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_biometric_logs_date_enroll
  ON public.biometric_logs (punch_date, enroll_id);
CREATE INDEX IF NOT EXISTS idx_biometric_logs_teacher_date
  ON public.biometric_logs (teacher_id, punch_date);
CREATE INDEX IF NOT EXISTS idx_biometric_logs_sync_status
  ON public.biometric_logs (sync_status);

-- 5. Daily Dual-Time Staff Attendance (`public.staff_attendance_daily`)
CREATE TABLE IF NOT EXISTS public.staff_attendance_daily (
  id TEXT PRIMARY KEY,
  attendance_date TEXT NOT NULL,
  teacher_id TEXT NOT NULL,
  teacher_name TEXT NOT NULL,
  enroll_id TEXT NOT NULL DEFAULT '',
  scheduled_start TEXT NOT NULL DEFAULT '08:30',
  scheduled_end TEXT NOT NULL DEFAULT '15:00',
  grace_minutes INTEGER NOT NULL DEFAULT 15,
  break_minutes INTEGER NOT NULL DEFAULT 0,
  check_in_time TEXT NOT NULL DEFAULT '',
  check_out_time TEXT NOT NULL DEFAULT '',
  working_minutes INTEGER NOT NULL DEFAULT 0,
  working_hours TEXT NOT NULL DEFAULT '0h 00m',
  punch_count INTEGER NOT NULL DEFAULT 0,
  is_late BOOLEAN NOT NULL DEFAULT FALSE,
  is_early_departure BOOLEAN NOT NULL DEFAULT FALSE,
  is_missing_in BOOLEAN NOT NULL DEFAULT FALSE,
  is_missing_out BOOLEAN NOT NULL DEFAULT FALSE,
  is_complete BOOLEAN NOT NULL DEFAULT FALSE,
  source TEXT NOT NULL DEFAULT 'Biometric'
    CHECK (source IN ('Biometric', 'Face Scan', 'Manual')),
  status TEXT NOT NULL DEFAULT 'Absent',
  is_overridden BOOLEAN NOT NULL DEFAULT FALSE,
  override_reason TEXT NOT NULL DEFAULT '',
  override_by TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT '',
  UNIQUE (attendance_date, teacher_id)
);

-- Drop narrow CHECK constraint from earlier draft if present, so all statuses work
ALTER TABLE public.staff_attendance_daily DROP CONSTRAINT IF EXISTS staff_attendance_daily_status_check;

ALTER TABLE public.staff_attendance_daily ADD COLUMN IF NOT EXISTS break_minutes INTEGER NOT NULL DEFAULT 0;
ALTER TABLE public.staff_attendance_daily ADD COLUMN IF NOT EXISTS is_late BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE public.staff_attendance_daily ADD COLUMN IF NOT EXISTS is_early_departure BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE public.staff_attendance_daily ADD COLUMN IF NOT EXISTS is_missing_in BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE public.staff_attendance_daily ADD COLUMN IF NOT EXISTS is_missing_out BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE public.staff_attendance_daily ADD COLUMN IF NOT EXISTS is_complete BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_staff_att_daily_date
  ON public.staff_attendance_daily (attendance_date DESC);
CREATE INDEX IF NOT EXISTS idx_staff_att_daily_teacher
  ON public.staff_attendance_daily (teacher_id, attendance_date DESC);

-- 6. Biometric Sync History Audit (`public.biometric_sync_history`)
CREATE TABLE IF NOT EXISTS public.biometric_sync_history (
  id TEXT PRIMARY KEY,
  device_model TEXT NOT NULL DEFAULT 'ZKTeco LX50',
  sync_mode TEXT NOT NULL DEFAULT 'USB Upload',
  file_name TEXT NOT NULL DEFAULT '',
  total_lines INTEGER NOT NULL DEFAULT 0,
  parsed_punches INTEGER NOT NULL DEFAULT 0,
  matched_punches INTEGER NOT NULL DEFAULT 0,
  failed_punches INTEGER NOT NULL DEFAULT 0,
  unmatched_enroll_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  affected_dates JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'Success',
  notes TEXT NOT NULL DEFAULT '',
  synced_by TEXT NOT NULL DEFAULT '',
  synced_at TEXT NOT NULL DEFAULT ''
);

ALTER TABLE public.biometric_sync_history
  ADD COLUMN IF NOT EXISTS failed_punches INTEGER NOT NULL DEFAULT 0;

-- 7. Attendance Override & Audit History (`public.attendance_audit_logs`)
CREATE TABLE IF NOT EXISTS public.attendance_audit_logs (
  id TEXT PRIMARY KEY,
  module TEXT NOT NULL DEFAULT 'Staff Attendance',
  record_id TEXT NOT NULL,
  action TEXT NOT NULL,
  before_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  after_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  reason TEXT NOT NULL DEFAULT '',
  actor_name TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT ''
);

-- 8. Monthly Tests (`public.monthly_tests`)
CREATE TABLE IF NOT EXISTS public.monthly_tests (
  id TEXT PRIMARY KEY,
  session TEXT NOT NULL DEFAULT '2026-27',
  month_key TEXT NOT NULL,
  test_day TEXT NOT NULL CHECK (test_day IN ('1', '15')),
  test_date TEXT NOT NULL,
  class_name TEXT NOT NULL,
  section TEXT NOT NULL DEFAULT 'A',
  subjects JSONB NOT NULL DEFAULT '[]'::jsonb,
  max_marks_per_subject INTEGER NOT NULL DEFAULT 20
    CHECK (max_marks_per_subject > 0 AND max_marks_per_subject <= 20),
  total_max_marks INTEGER NOT NULL DEFAULT 0,
  title TEXT NOT NULL DEFAULT '',
  is_finalized BOOLEAN NOT NULL DEFAULT FALSE,
  finalized_by TEXT NOT NULL DEFAULT '',
  finalized_at TEXT NOT NULL DEFAULT '',
  updated_by TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT '',
  UNIQUE (session, month_key, test_day, class_name, section)
);

ALTER TABLE public.monthly_tests ADD COLUMN IF NOT EXISTS is_finalized BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE public.monthly_tests ADD COLUMN IF NOT EXISTS finalized_by TEXT NOT NULL DEFAULT '';
ALTER TABLE public.monthly_tests ADD COLUMN IF NOT EXISTS finalized_at TEXT NOT NULL DEFAULT '';

-- 9. Monthly Test Marks (`public.monthly_test_marks`)
CREATE TABLE IF NOT EXISTS public.monthly_test_marks (
  id TEXT PRIMARY KEY,
  test_id TEXT NOT NULL REFERENCES public.monthly_tests(id) ON DELETE CASCADE,
  student_id TEXT NOT NULL,
  student_name TEXT NOT NULL,
  admission_no TEXT NOT NULL DEFAULT '',
  roll_no TEXT NOT NULL DEFAULT '',
  class_name TEXT NOT NULL,
  section TEXT NOT NULL DEFAULT 'A',
  subject_marks JSONB NOT NULL DEFAULT '{}'::jsonb,
  total_obtained REAL NOT NULL DEFAULT 0,
  total_max INTEGER NOT NULL DEFAULT 0,
  percentage REAL NOT NULL DEFAULT 0,
  grade TEXT NOT NULL DEFAULT 'D',
  remarks TEXT NOT NULL DEFAULT '',
  teacher_remarks TEXT NOT NULL DEFAULT '',
  absent_subjects_count INTEGER NOT NULL DEFAULT 0,
  incomplete_subjects_count INTEGER NOT NULL DEFAULT 0,
  updated_by TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT '',
  UNIQUE (test_id, student_id)
);

ALTER TABLE public.monthly_test_marks ADD COLUMN IF NOT EXISTS admission_no TEXT NOT NULL DEFAULT '';
ALTER TABLE public.monthly_test_marks ADD COLUMN IF NOT EXISTS teacher_remarks TEXT NOT NULL DEFAULT '';
ALTER TABLE public.monthly_test_marks ADD COLUMN IF NOT EXISTS incomplete_subjects_count INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_monthly_tests_lookup
  ON public.monthly_tests (session, month_key, test_day, class_name, section);
CREATE INDEX IF NOT EXISTS idx_monthly_test_marks_test
  ON public.monthly_test_marks (test_id);
CREATE INDEX IF NOT EXISTS idx_monthly_test_marks_student
  ON public.monthly_test_marks (student_id);

-- ============================================================================
-- Row Level Security & Backend Service Role Grants
-- ============================================================================
ALTER TABLE public.biometric_device_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.biometric_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_attendance_daily ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.biometric_sync_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_tests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_test_marks ENABLE ROW LEVEL SECURITY;

GRANT ALL PRIVILEGES ON TABLE public.biometric_device_config TO service_role;
GRANT ALL PRIVILEGES ON TABLE public.staff_schedules TO service_role;
GRANT ALL PRIVILEGES ON TABLE public.biometric_logs TO service_role;
GRANT ALL PRIVILEGES ON TABLE public.staff_attendance_daily TO service_role;
GRANT ALL PRIVILEGES ON TABLE public.biometric_sync_history TO service_role;
GRANT ALL PRIVILEGES ON TABLE public.attendance_audit_logs TO service_role;
GRANT ALL PRIVILEGES ON TABLE public.monthly_tests TO service_role;
GRANT ALL PRIVILEGES ON TABLE public.monthly_test_marks TO service_role;

NOTIFY pgrst, 'reload schema';
