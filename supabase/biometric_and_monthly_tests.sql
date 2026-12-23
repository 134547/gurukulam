-- ============================================================================
-- S.V.N Gurukulam Residential School — Safe Additive Migration
-- Module 1: Biometric Staff Attendance (ZKTeco LX50 Dual-Time Sync)
-- Module 2: Bi-Monthly Student Test Reports (1st & 15th, 20-Mark Tests)
--
-- Safe to run on an existing Supabase (PostgreSQL) database.
-- Does NOT modify, truncate, or delete any existing tables or records.
-- Paste into Supabase Dashboard -> SQL Editor -> Run
-- ============================================================================

-- 1. Extend existing `public.teachers` with shift timings & biometric enroll ID
ALTER TABLE public.teachers
  ADD COLUMN IF NOT EXISTS teacher_shift_start TEXT NOT NULL DEFAULT '08:30';

ALTER TABLE public.teachers
  ADD COLUMN IF NOT EXISTS teacher_shift_end TEXT NOT NULL DEFAULT '15:00';

ALTER TABLE public.teachers
  ADD COLUMN IF NOT EXISTS biometric_enroll_id TEXT NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_teachers_biometric_enroll_id
  ON public.teachers (biometric_enroll_id)
  WHERE biometric_enroll_id <> '';

-- 2. Raw Biometric Punches Log (`public.biometric_logs`)
-- Stores every raw punch received from ZKTeco LX50 USB exports or /api/biometric/sync
CREATE TABLE IF NOT EXISTS public.biometric_logs (
  id TEXT PRIMARY KEY,
  device_model TEXT NOT NULL DEFAULT 'ZKTeco LX50',
  enroll_id TEXT NOT NULL,
  teacher_id TEXT NOT NULL DEFAULT '',
  teacher_name TEXT NOT NULL DEFAULT '',
  punch_timestamp TEXT NOT NULL,          -- ISO-like local timestamp 'YYYY-MM-DD HH:MM:SS'
  punch_date TEXT NOT NULL,               -- 'YYYY-MM-DD'
  punch_time TEXT NOT NULL,               -- 'HH:MM:SS'
  verify_mode TEXT NOT NULL DEFAULT 'Fingerprint',
  punch_state TEXT NOT NULL DEFAULT 'Auto', -- 'In' | 'Out' | 'Auto'
  source TEXT NOT NULL DEFAULT 'Biometric', -- 'Biometric' | 'Face Scan' | 'Manual'
  sync_batch_id TEXT NOT NULL DEFAULT '',
  raw_line TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_biometric_logs_date_enroll
  ON public.biometric_logs (punch_date, enroll_id);

CREATE INDEX IF NOT EXISTS idx_biometric_logs_teacher_date
  ON public.biometric_logs (teacher_id, punch_date);

CREATE INDEX IF NOT EXISTS idx_biometric_logs_batch
  ON public.biometric_logs (sync_batch_id);

-- 3. Calculated Dual-Time Daily Staff Attendance (`public.staff_attendance_daily`)
CREATE TABLE IF NOT EXISTS public.staff_attendance_daily (
  id TEXT PRIMARY KEY,                    -- e.g. '{date}__{teacher_id}'
  attendance_date TEXT NOT NULL,          -- 'YYYY-MM-DD'
  teacher_id TEXT NOT NULL,
  teacher_name TEXT NOT NULL,
  enroll_id TEXT NOT NULL DEFAULT '',
  scheduled_start TEXT NOT NULL DEFAULT '08:30',
  scheduled_end TEXT NOT NULL DEFAULT '15:00',
  grace_minutes INTEGER NOT NULL DEFAULT 15,
  check_in_time TEXT NOT NULL DEFAULT '', -- 'HH:MM'
  check_out_time TEXT NOT NULL DEFAULT '', -- 'HH:MM'
  working_minutes INTEGER NOT NULL DEFAULT 0,
  working_hours TEXT NOT NULL DEFAULT '0h 00m',
  punch_count INTEGER NOT NULL DEFAULT 0,
  source TEXT NOT NULL DEFAULT 'Biometric'
    CHECK (source IN ('Biometric', 'Face Scan', 'Manual')),
  status TEXT NOT NULL DEFAULT 'Absent'
    CHECK (status IN ('Present', 'Late', 'Early Exit', 'Late & Early Exit', 'Half Day / Missing Punch', 'Absent', 'Leave')),
  is_overridden BOOLEAN NOT NULL DEFAULT FALSE,
  override_reason TEXT NOT NULL DEFAULT '',
  override_by TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT '',
  UNIQUE (attendance_date, teacher_id)
);

CREATE INDEX IF NOT EXISTS idx_staff_att_daily_date
  ON public.staff_attendance_daily (attendance_date DESC);

CREATE INDEX IF NOT EXISTS idx_staff_att_daily_teacher
  ON public.staff_attendance_daily (teacher_id, attendance_date DESC);

-- 4. Biometric Sync History Audit Table (`public.biometric_sync_history`)
CREATE TABLE IF NOT EXISTS public.biometric_sync_history (
  id TEXT PRIMARY KEY,
  device_model TEXT NOT NULL DEFAULT 'ZKTeco LX50',
  sync_mode TEXT NOT NULL DEFAULT 'USB Upload', -- 'USB Upload' | 'API Bridge' | 'Manual Sync'
  file_name TEXT NOT NULL DEFAULT '',
  total_lines INTEGER NOT NULL DEFAULT 0,
  parsed_punches INTEGER NOT NULL DEFAULT 0,
  matched_punches INTEGER NOT NULL DEFAULT 0,
  unmatched_enroll_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  affected_dates JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'Success',
  notes TEXT NOT NULL DEFAULT '',
  synced_by TEXT NOT NULL DEFAULT '',
  synced_at TEXT NOT NULL DEFAULT ''
);

-- 5. Bi-Monthly Test Schedule / Header (`public.monthly_tests`)
-- Fixed schedule: Test 1 = '1' (1st of month / 1 Tarik), Test 2 = '15' (15th of month / 15 Tarik)
CREATE TABLE IF NOT EXISTS public.monthly_tests (
  id TEXT PRIMARY KEY,
  session TEXT NOT NULL DEFAULT '2026-27',
  month_key TEXT NOT NULL,                -- 'YYYY-MM'
  test_day TEXT NOT NULL CHECK (test_day IN ('1', '15')),
  test_date TEXT NOT NULL,                -- 'YYYY-MM-01' or 'YYYY-MM-15'
  class_name TEXT NOT NULL,
  section TEXT NOT NULL DEFAULT 'A',
  subjects JSONB NOT NULL DEFAULT '[]'::jsonb, -- Array of subject names
  max_marks_per_subject INTEGER NOT NULL DEFAULT 20
    CHECK (max_marks_per_subject > 0 AND max_marks_per_subject <= 20),
  total_max_marks INTEGER NOT NULL DEFAULT 0,
  title TEXT NOT NULL DEFAULT '',
  updated_by TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT '',
  UNIQUE (session, month_key, test_day, class_name, section)
);

CREATE INDEX IF NOT EXISTS idx_monthly_tests_lookup
  ON public.monthly_tests (session, month_key, test_day, class_name, section);

-- 6. Bi-Monthly Test Student Marks (`public.monthly_test_marks`)
-- `subject_marks` stores JSON object: { "Maths": 18, "English": "AB", "Hindi": 16 }
CREATE TABLE IF NOT EXISTS public.monthly_test_marks (
  id TEXT PRIMARY KEY,                    -- '{test_id}__{student_id}'
  test_id TEXT NOT NULL REFERENCES public.monthly_tests(id) ON DELETE CASCADE,
  student_id TEXT NOT NULL,
  student_name TEXT NOT NULL,
  roll_no TEXT NOT NULL DEFAULT '',
  class_name TEXT NOT NULL,
  section TEXT NOT NULL DEFAULT 'A',
  subject_marks JSONB NOT NULL DEFAULT '{}'::jsonb,
  total_obtained INTEGER NOT NULL DEFAULT 0,
  total_max INTEGER NOT NULL DEFAULT 0,
  percentage REAL NOT NULL DEFAULT 0,
  grade TEXT NOT NULL DEFAULT 'D',
  remarks TEXT NOT NULL DEFAULT '',
  absent_subjects_count INTEGER NOT NULL DEFAULT 0,
  updated_by TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT '',
  UNIQUE (test_id, student_id)
);

CREATE INDEX IF NOT EXISTS idx_monthly_test_marks_test
  ON public.monthly_test_marks (test_id);

CREATE INDEX IF NOT EXISTS idx_monthly_test_marks_student
  ON public.monthly_test_marks (student_id);

-- ============================================================================
-- Row Level Security & Backend Service Role Grants
-- Backend accesses exclusively via SUPABASE_SERVICE_ROLE_KEY
-- ============================================================================
ALTER TABLE public.biometric_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_attendance_daily ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.biometric_sync_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_tests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_test_marks ENABLE ROW LEVEL SECURITY;

GRANT ALL PRIVILEGES ON TABLE public.biometric_logs TO service_role;
GRANT ALL PRIVILEGES ON TABLE public.staff_attendance_daily TO service_role;
GRANT ALL PRIVILEGES ON TABLE public.biometric_sync_history TO service_role;
GRANT ALL PRIVILEGES ON TABLE public.monthly_tests TO service_role;
GRANT ALL PRIVILEGES ON TABLE public.monthly_test_marks TO service_role;

-- Reload PostgREST schema cache so new columns & tables are usable immediately
NOTIFY pgrst, 'reload schema';
