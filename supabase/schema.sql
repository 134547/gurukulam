-- ============================================================================
-- Swami Vivekanand Gurukulam Residential School — Complete Supabase SQL Schema
-- Safe to run on BOTH a new project AND an existing Supabase database!
-- Paste this entire script into Supabase Dashboard -> SQL Editor -> Run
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
  photo_data_url TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

ALTER TABLE public.users ADD COLUMN IF NOT EXISTS photo_data_url TEXT NOT NULL DEFAULT '';

-- 2. School Settings (Core Profile & Attendance Window)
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

-- Safe column upgrades for existing school_settings tables
ALTER TABLE public.school_settings ADD COLUMN IF NOT EXISTS attendance_start_time TEXT NOT NULL DEFAULT '07:00';
ALTER TABLE public.school_settings ADD COLUMN IF NOT EXISTS attendance_end_time TEXT NOT NULL DEFAULT '17:00';
ALTER TABLE public.school_settings ADD COLUMN IF NOT EXISTS attendance_time_enabled BOOLEAN NOT NULL DEFAULT TRUE;

-- 3. School Classes & Subject Mapping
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

-- 4. Students Directory & Admissions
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

-- 10. Activity Logs & Audit Trail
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

-- 11. Class-Wise Fee Structure (Super Admin Settings -> Fees & Payment)
CREATE TABLE IF NOT EXISTS public.class_fees (
  class_name TEXT PRIMARY KEY,
  monthly_fee NUMERIC(12, 2) NOT NULL DEFAULT 0,
  annual_fee NUMERIC(12, 2) NOT NULL DEFAULT 0,
  total_fee NUMERIC(12, 2) NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT ''
);

-- 12. Student-Wise Fee Ledger & Discounts
CREATE TABLE IF NOT EXISTS public.student_fees (
  student_id TEXT PRIMARY KEY,
  custom_total_fee NUMERIC(12, 2),
  discount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  paid_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '',
  payments JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TEXT NOT NULL DEFAULT ''
);

-- 13. Individual Fee Payment Receipts Ledger
CREATE TABLE IF NOT EXISTS public.fee_payments (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  payment_date TEXT NOT NULL,
  month_label TEXT NOT NULL DEFAULT '',
  mode TEXT NOT NULL DEFAULT 'Cash' CHECK (mode IN ('Cash', 'UPI', 'Bank', 'Cheque', 'Online')),
  receipt_no TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  recorded_by TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT ''
);

-- 14. Portal ERP Settings (All 20 Administrative & Operational Modules)
CREATE TABLE IF NOT EXISTS public.portal_settings (
  id TEXT PRIMARY KEY DEFAULT 'portal_settings_default',
  config JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_by TEXT NOT NULL DEFAULT 'Admin',
  updated_at TEXT NOT NULL DEFAULT ''
);

-- 15. Uploaded Result PDF Archive Metadata
CREATE TABLE IF NOT EXISTS public.uploaded_result_pdfs (
  id TEXT PRIMARY KEY,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL DEFAULT 'application/pdf',
  file_size INTEGER NOT NULL DEFAULT 0,
  student_name TEXT NOT NULL DEFAULT '',
  class_name TEXT NOT NULL DEFAULT '',
  roll_no TEXT NOT NULL DEFAULT '',
  exam_name TEXT NOT NULL DEFAULT '',
  result_id TEXT NOT NULL DEFAULT '',
  uploaded_by TEXT NOT NULL DEFAULT '',
  uploaded_at TEXT NOT NULL DEFAULT ''
);

-- 16. Transport Routes & Vehicles
CREATE TABLE IF NOT EXISTS public.transport_routes (
  id TEXT PRIMARY KEY,
  route_name TEXT NOT NULL,
  vehicle_no TEXT NOT NULL DEFAULT '',
  driver_name TEXT NOT NULL DEFAULT '',
  driver_phone TEXT NOT NULL DEFAULT '',
  stops TEXT NOT NULL DEFAULT '',
  monthly_fee NUMERIC(12, 2) NOT NULL DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TEXT NOT NULL DEFAULT ''
);

-- 17. Hostel Allocations & Residential Records
CREATE TABLE IF NOT EXISTS public.hostel_allocations (
  id TEXT PRIMARY KEY,
  student_id TEXT NOT NULL,
  student_name TEXT NOT NULL,
  class_name TEXT NOT NULL DEFAULT '',
  wing_block TEXT NOT NULL DEFAULT '',
  room_no TEXT NOT NULL DEFAULT '',
  bed_no TEXT NOT NULL DEFAULT '',
  monthly_hostel_fee NUMERIC(12, 2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Vacated')),
  admitted_on TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT ''
);

-- 18. Library Books Inventory
CREATE TABLE IF NOT EXISTS public.library_books (
  id TEXT PRIMARY KEY,
  isbn TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  author TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT '',
  total_copies INTEGER NOT NULL DEFAULT 1,
  available_copies INTEGER NOT NULL DEFAULT 1,
  shelf_no TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT ''
);

-- 19. Library Book Issue, Return & Fine Transactions
CREATE TABLE IF NOT EXISTS public.library_transactions (
  id TEXT PRIMARY KEY,
  book_id TEXT NOT NULL,
  borrower_id TEXT NOT NULL,
  borrower_name TEXT NOT NULL,
  borrower_type TEXT NOT NULL DEFAULT 'Student' CHECK (borrower_type IN ('Student', 'Teacher', 'Staff')),
  issued_on TEXT NOT NULL,
  due_date TEXT NOT NULL,
  returned_on TEXT NOT NULL DEFAULT '',
  fine_amount NUMERIC(12, 2) NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'Issued' CHECK (status IN ('Issued', 'Returned', 'Overdue'))
);

-- 20. Academic Calendar & Holidays
CREATE TABLE IF NOT EXISTS public.school_holidays (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  holiday_date TEXT NOT NULL,
  event_type TEXT NOT NULL DEFAULT 'Holiday' CHECK (event_type IN ('Holiday', 'Exam', 'PTM', 'Event')),
  session TEXT NOT NULL DEFAULT '2026-27',
  description TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT ''
);

-- 21. Class-Wise Academic Syllabus
CREATE TABLE IF NOT EXISTS public.class_syllabus (
  id TEXT PRIMARY KEY,
  class_name TEXT NOT NULL,
  subject TEXT NOT NULL,
  unit_no TEXT NOT NULL DEFAULT '',
  chapter_title TEXT NOT NULL,
  topics TEXT NOT NULL DEFAULT '',
  term TEXT NOT NULL DEFAULT 'Term 1' CHECK (term IN ('Term 1', 'Half Yearly', 'Term 2', 'Final Exam', 'Annual')),
  target_month TEXT NOT NULL DEFAULT '',
  book_name TEXT NOT NULL DEFAULT '',
  periods_required INTEGER NOT NULL DEFAULT 6,
  status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'In Progress', 'Completed')),
  teacher_name TEXT NOT NULL DEFAULT '',
  remarks TEXT NOT NULL DEFAULT '',
  session TEXT NOT NULL DEFAULT '2026-27',
  updated_by TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT ''
);

-- ============================================================================
-- Performance Indexes
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_users_role ON public.users (role);
CREATE INDEX IF NOT EXISTS idx_students_class_name ON public.students (class_name);
CREATE INDEX IF NOT EXISTS idx_students_session ON public.students (session);
CREATE INDEX IF NOT EXISTS idx_results_class_name ON public.results (class_name);
CREATE INDEX IF NOT EXISTS idx_results_grade ON public.results (grade);
CREATE INDEX IF NOT EXISTS idx_results_session ON public.results (session);
CREATE INDEX IF NOT EXISTS idx_teacher_attendance_date_teacher ON public.teacher_attendance (date, teacher_id);
CREATE INDEX IF NOT EXISTS idx_student_attendance_date ON public.student_attendance (date);
CREATE INDEX IF NOT EXISTS idx_student_attendance_class ON public.student_attendance (class_name);
CREATE INDEX IF NOT EXISTS idx_activity_logs_seq ON public.activity_logs (seq DESC);
CREATE INDEX IF NOT EXISTS idx_fee_payments_student ON public.fee_payments (student_id);
CREATE INDEX IF NOT EXISTS idx_fee_payments_date ON public.fee_payments (payment_date);
CREATE INDEX IF NOT EXISTS idx_hostel_allocations_student ON public.hostel_allocations (student_id);
CREATE INDEX IF NOT EXISTS idx_library_tx_status ON public.library_transactions (status);
CREATE INDEX IF NOT EXISTS idx_school_holidays_date ON public.school_holidays (holiday_date);
CREATE INDEX IF NOT EXISTS idx_class_syllabus_class_subject ON public.class_syllabus (class_name, subject);

-- ============================================================================
-- Row Level Security (Backend accesses exclusively via SUPABASE_SERVICE_ROLE_KEY)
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
ALTER TABLE public.class_fees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_fees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fee_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.portal_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.uploaded_result_pdfs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transport_routes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hostel_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.library_books ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.library_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.school_holidays ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.class_syllabus ENABLE ROW LEVEL SECURITY;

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

-- Ensure private Supabase Storage bucket exists for Super Admin uploaded Result PDFs & Backups
INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('result-pdfs', 'result-pdfs', FALSE, 10485760)
ON CONFLICT (id) DO NOTHING;

-- ============================================================================
-- MASTER UPDATE: Unified School & Hostel Staff, Roles, Approvals & Academics
-- Safe to run on existing databases (IF NOT EXISTS / non-destructive)
-- ============================================================================

-- 22. Staff & User Accounts (Director, Principal, Vice Principal, School Admin, Hostel Admin, Teachers & Staff)
CREATE TABLE IF NOT EXISTS public.staff_accounts (
  id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  father_name TEXT NOT NULL DEFAULT '',
  mobile TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  designation TEXT NOT NULL DEFAULT 'Assistant Teacher',
  role_category TEXT NOT NULL DEFAULT 'Teaching Staff',
  department TEXT NOT NULL DEFAULT 'School Management',
  assigned_class TEXT NOT NULL DEFAULT '',
  assigned_classes JSONB NOT NULL DEFAULT '[]'::jsonb,
  assigned_subjects JSONB NOT NULL DEFAULT '[]'::jsonb,
  joining_date TEXT NOT NULL DEFAULT '',
  photo_data_url TEXT NOT NULL DEFAULT '',
  username TEXT NOT NULL DEFAULT '',
  password_hash TEXT NOT NULL DEFAULT '',
  has_login_account BOOLEAN NOT NULL DEFAULT TRUE,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  use_custom_permissions BOOLEAN NOT NULL DEFAULT FALSE,
  custom_permissions JSONB NOT NULL DEFAULT '[]'::jsonb,
  linked_teacher_id TEXT NOT NULL DEFAULT '',
  last_login_at TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL DEFAULT 'Super Admin',
  created_at TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT ''
);

-- 23. Role Definitions & Default Permissions
CREATE TABLE IF NOT EXISTS public.role_permissions (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL DEFAULT 'Custom',
  department TEXT NOT NULL DEFAULT 'School Management',
  is_system BOOLEAN NOT NULL DEFAULT FALSE,
  permissions JSONB NOT NULL DEFAULT '[]'::jsonb,
  description TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT ''
);

-- 24. Staff & Admin Login History
CREATE TABLE IF NOT EXISTS public.login_history (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  username TEXT NOT NULL,
  full_name TEXT NOT NULL,
  designation TEXT NOT NULL DEFAULT '',
  department TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Success',
  timestamp_label TEXT NOT NULL DEFAULT '',
  iso_timestamp TEXT NOT NULL DEFAULT '',
  user_agent TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_staff_accounts_username ON public.staff_accounts (username);
CREATE INDEX IF NOT EXISTS idx_staff_accounts_designation ON public.staff_accounts (designation);
CREATE INDEX IF NOT EXISTS idx_login_history_user ON public.login_history (user_id);

ALTER TABLE public.staff_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.login_history ENABLE ROW LEVEL SECURITY;

GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;
NOTIFY pgrst, 'reload schema';

