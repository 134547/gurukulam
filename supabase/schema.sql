-- ============================================================================
-- Swami Vivekanand Gurukulam Residential School — Supabase Database Schema
-- Paste this entire script into your Supabase Dashboard -> SQL Editor -> Run
-- ============================================================================

-- 1. Users (Super Admin & Class Admins)
CREATE TABLE IF NOT EXISTS public.users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('super_admin', 'class_admin')),
  assigned_class TEXT NOT NULL DEFAULT 'ALL',
  class_teacher_name TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL DEFAULT '',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- 2. School Settings
CREATE TABLE IF NOT EXISTS public.school_settings (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  school_name TEXT NOT NULL,
  short_name TEXT NOT NULL,
  motto TEXT NOT NULL DEFAULT '',
  affiliation_no TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  default_session TEXT NOT NULL DEFAULT '2026-27',
  default_exam TEXT NOT NULL DEFAULT 'HALF YEARLY EXAMINATION',
  pass_percentage INTEGER NOT NULL DEFAULT 33,
  attendance_start_time TEXT NOT NULL DEFAULT '07:00',
  attendance_end_time TEXT NOT NULL DEFAULT '17:00',
  attendance_time_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  seeded BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- 3. School Classes
CREATE TABLE IF NOT EXISTS public.school_classes (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  name TEXT NOT NULL,
  order_index INTEGER NOT NULL DEFAULT 0,
  sections JSONB NOT NULL DEFAULT '["A"]'::jsonb,
  default_subjects JSONB NOT NULL DEFAULT '[]'::jsonb,
  class_teacher TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- 4. Students
CREATE TABLE IF NOT EXISTS public.students (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  name TEXT NOT NULL,
  class_name TEXT NOT NULL,
  section TEXT NOT NULL DEFAULT 'A',
  roll_no TEXT NOT NULL,
  admission_no TEXT NOT NULL DEFAULT '',
  father_name TEXT NOT NULL DEFAULT '',
  mother_name TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  gender TEXT NOT NULL DEFAULT 'Male' CHECK (gender IN ('Male', 'Female', 'Other')),
  session TEXT NOT NULL DEFAULT '2026-27',
  status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Inactive')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- 5. Teachers (with Super-Admin-locked face reference photo)
CREATE TABLE IF NOT EXISTS public.teachers (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  name TEXT NOT NULL,
  designation TEXT NOT NULL DEFAULT 'Assistant Teacher',
  specialization TEXT NOT NULL DEFAULT '',
  assigned_class TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  qualification TEXT NOT NULL DEFAULT '',
  photo_data_url TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'On Leave', 'Inactive')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- 6. Teacher Face-Verified Attendance
CREATE TABLE IF NOT EXISTS public.teacher_attendance (
  id TEXT PRIMARY KEY,
  date TEXT NOT NULL,
  teacher_id TEXT NOT NULL,
  teacher_name TEXT NOT NULL,
  assigned_class TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Present' CHECK (status IN ('Present', 'Absent', 'Late')),
  verified_by_face BOOLEAN NOT NULL DEFAULT FALSE,
  confidence INTEGER NOT NULL DEFAULT 0,
  marked_at TEXT NOT NULL,
  marked_by TEXT NOT NULL,
  edited_at TEXT NOT NULL DEFAULT ''
);

-- 7. Examinations
CREATE TABLE IF NOT EXISTS public.examinations (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  name TEXT NOT NULL,
  session TEXT NOT NULL,
  exam_date TEXT NOT NULL,
  classes_scope TEXT NOT NULL DEFAULT 'All Classes',
  status TEXT NOT NULL DEFAULT 'Upcoming' CHECK (status IN ('Upcoming', 'Ongoing', 'Completed')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- 8. Student Results & Report Cards
CREATE TABLE IF NOT EXISTS public.results (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  student_id TEXT NOT NULL DEFAULT '',
  student_name TEXT NOT NULL,
  class_name TEXT NOT NULL,
  section TEXT NOT NULL DEFAULT 'A',
  admission_no TEXT NOT NULL DEFAULT '',
  roll_no TEXT NOT NULL,
  father_name TEXT NOT NULL DEFAULT '',
  mother_name TEXT NOT NULL DEFAULT '',
  session TEXT NOT NULL,
  exam_name TEXT NOT NULL,
  subjects JSONB NOT NULL DEFAULT '[]'::jsonb,
  total_max INTEGER NOT NULL DEFAULT 0,
  total_obtained INTEGER NOT NULL DEFAULT 0,
  percentage REAL NOT NULL DEFAULT 0,
  grade TEXT NOT NULL DEFAULT 'D',
  status TEXT NOT NULL DEFAULT 'Fail' CHECK (status IN ('Pass', 'Fail')),
  height_feet TEXT NOT NULL DEFAULT '',
  weight_kg TEXT NOT NULL DEFAULT '',
  uniform TEXT NOT NULL DEFAULT '',
  hair TEXT NOT NULL DEFAULT '',
  nail TEXT NOT NULL DEFAULT '',
  shoes TEXT NOT NULL DEFAULT '',
  attendance TEXT NOT NULL DEFAULT '',
  home_work TEXT NOT NULL DEFAULT '',
  hand_writing TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- 9. Student Daily Class Attendance
CREATE TABLE IF NOT EXISTS public.student_attendance (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  date TEXT NOT NULL,
  class_name TEXT NOT NULL,
  section TEXT NOT NULL DEFAULT 'A',
  present_count INTEGER NOT NULL DEFAULT 0,
  absent_count INTEGER NOT NULL DEFAULT 0,
  late_count INTEGER NOT NULL DEFAULT 0,
  total_count INTEGER NOT NULL DEFAULT 0,
  entries JSONB NOT NULL DEFAULT '[]'::jsonb,
  marked_by TEXT NOT NULL DEFAULT '',
  edited_at TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- 10. Activity Logs
CREATE TABLE IF NOT EXISTS public.activity_logs (
  id TEXT PRIMARY KEY,
  seq BIGSERIAL NOT NULL,
  owner_id TEXT NOT NULL,
  actor_name TEXT NOT NULL,
  action TEXT NOT NULL,
  module TEXT NOT NULL,
  details TEXT NOT NULL,
  created_at TEXT NOT NULL
);

-- ============================================================================
-- Performance Indexes
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_users_role ON public.users (role);
CREATE INDEX IF NOT EXISTS idx_students_class_name ON public.students (class_name);
CREATE INDEX IF NOT EXISTS idx_results_class_name ON public.results (class_name);
CREATE INDEX IF NOT EXISTS idx_results_grade ON public.results (grade);
CREATE INDEX IF NOT EXISTS idx_teacher_attendance_date_teacher ON public.teacher_attendance (date, teacher_id);
CREATE INDEX IF NOT EXISTS idx_student_attendance_date ON public.student_attendance (date);
CREATE INDEX IF NOT EXISTS idx_activity_logs_seq ON public.activity_logs (seq DESC);

-- ============================================================================
-- Row Level Security (Locked down: server accesses via SUPABASE_SERVICE_ROLE_KEY)
-- ============================================================================
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.school_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.school_classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teachers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teacher_attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.examinations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;

-- Grant full schema, table, and sequence access to backend service_role
GRANT USAGE ON SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO service_role;

-- Reload PostgREST schema cache
NOTIFY pgrst, 'reload schema';

-- ============================================================================
-- Default Initial Seed Records (Safe to re-run — ON CONFLICT DO NOTHING)
-- ============================================================================
INSERT INTO public.users (
  id, username, name, role, assigned_class, class_teacher_name, password_hash, active, created_at, updated_at
) VALUES (
  'super_admin_primary',
  'shamshad',
  'Shamshad Ansari',
  'super_admin',
  'ALL',
  'Shamshad Ansari',
  '',
  TRUE,
  TO_CHAR(NOW(), 'DD Mon YYYY, HH12:MI AM'),
  TO_CHAR(NOW(), 'DD Mon YYYY, HH12:MI AM')
) ON CONFLICT (id) DO NOTHING;

INSERT INTO public.school_settings (
  id, owner_id, school_name, short_name, motto, affiliation_no, address,
  default_session, default_exam, pass_percentage,
  attendance_start_time, attendance_end_time, attendance_time_enabled,
  seeded, created_at, updated_at
) VALUES (
  'settings_default',
  'super_admin_primary',
  'Swami Vivekanand Gurukulam Residential School',
  'SV Gurukulam',
  'विद्या ददाति विनयम्',
  '1518002',
  'Near Block, Behind the Pintu Hotel, Chainpur, Palamu, Jharkhand',
  '2026-27',
  'HALF YEARLY EXAMINATION',
  33,
  '07:00',
  '17:00',
  TRUE,
  FALSE,
  TO_CHAR(NOW(), 'DD Mon YYYY, HH12:MI AM'),
  TO_CHAR(NOW(), 'DD Mon YYYY, HH12:MI AM')
) ON CONFLICT (id) DO NOTHING;

INSERT INTO public.examinations (
  id, owner_id, name, session, exam_date, classes_scope, status, created_at, updated_at
) VALUES
  ('exm_middle_exam', 'super_admin_primary', 'Middle Examination', '2026-27', '2026-08-15', 'All Classes', 'Upcoming', TO_CHAR(NOW(), 'DD Mon YYYY, HH12:MI AM'), TO_CHAR(NOW(), 'DD Mon YYYY, HH12:MI AM')),
  ('exm_half_yearly', 'super_admin_primary', 'Half Yearly Examination', '2026-27', '2026-10-15', 'All Classes', 'Upcoming', TO_CHAR(NOW(), 'DD Mon YYYY, HH12:MI AM'), TO_CHAR(NOW(), 'DD Mon YYYY, HH12:MI AM')),
  ('exm_final_year', 'super_admin_primary', 'Final Year Examination', '2026-27', '2027-03-15', 'All Classes', 'Upcoming', TO_CHAR(NOW(), 'DD Mon YYYY, HH12:MI AM'), TO_CHAR(NOW(), 'DD Mon YYYY, HH12:MI AM'))
ON CONFLICT (id) DO NOTHING;

-- Ensure private Supabase Storage bucket exists for Super Admin uploaded Result PDFs
INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('result-pdfs', 'result-pdfs', FALSE, 10485760)
ON CONFLICT (id) DO NOTHING;

