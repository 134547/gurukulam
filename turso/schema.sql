-- ============================================================================
-- S.V.N GURUKULAM RESIDENTIAL SCHOOL — TURSO (libSQL) COMPLETE SCHEMA
-- Primary storage for:
--   1. students (with photo_url linking to ImageKit)
--   2. online_admission_config (OPEN / OFF + fee settings)
--   3. online_admissions (ImageKit photo/Aadhaar URLs + AES-256-GCM encrypted payload_json)
--   4. media_assets (lightweight ImageKit URL registry across ALL modules — ZERO base64!)
--   5. 10 category SQL views (`v_ik_*`) for browsing every image type cleanly
-- ============================================================================

CREATE TABLE IF NOT EXISTS students (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL DEFAULT '',
  admission_no TEXT NOT NULL DEFAULT '',
  roll_no TEXT NOT NULL DEFAULT '',
  name TEXT NOT NULL,
  class_name TEXT NOT NULL DEFAULT '',
  section TEXT NOT NULL DEFAULT 'A',
  father_name TEXT NOT NULL DEFAULT '',
  mother_name TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  gender TEXT NOT NULL DEFAULT '',
  session TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Active',
  photo_url TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_turso_students_adm_no ON students(admission_no);
CREATE INDEX IF NOT EXISTS idx_turso_students_class ON students(class_name);
CREATE INDEX IF NOT EXISTS idx_turso_students_status ON students(status);

CREATE TABLE IF NOT EXISTS online_admission_config (
  id TEXT PRIMARY KEY,
  is_open INTEGER NOT NULL DEFAULT 0,
  session_label TEXT NOT NULL DEFAULT '',
  config_json TEXT NOT NULL,
  next_seq INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS online_admissions (
  id TEXT PRIMARY KEY,
  reg_no TEXT NOT NULL,
  admission_year INTEGER NOT NULL,
  admission_serial_no INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'Pending',
  admission_type TEXT NOT NULL DEFAULT 'School',
  session TEXT NOT NULL DEFAULT '',
  class_applying TEXT NOT NULL DEFAULT '',
  student_name TEXT NOT NULL,
  dob TEXT NOT NULL DEFAULT '',
  gender TEXT NOT NULL DEFAULT '',
  father_name TEXT NOT NULL DEFAULT '',
  mother_name TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  student_photo_url TEXT NOT NULL DEFAULT '',
  father_photo_url TEXT NOT NULL DEFAULT '',
  mother_photo_url TEXT NOT NULL DEFAULT '',
  student_aadhaar_url TEXT NOT NULL DEFAULT '',
  father_aadhaar_url TEXT NOT NULL DEFAULT '',
  mother_aadhaar_url TEXT NOT NULL DEFAULT '',
  enrolled_student_id TEXT NOT NULL DEFAULT '',
  enrolled_admission_no TEXT NOT NULL DEFAULT '',
  payload_json TEXT NOT NULL,
  submitted_at_iso TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_turso_oa_reg_no ON online_admissions(reg_no);
CREATE INDEX IF NOT EXISTS idx_turso_oa_status ON online_admissions(status);
CREATE INDEX IF NOT EXISTS idx_turso_oa_year ON online_admissions(admission_year);
CREATE INDEX IF NOT EXISTS idx_turso_oa_phone ON online_admissions(phone);
CREATE INDEX IF NOT EXISTS idx_turso_oa_class ON online_admissions(class_applying);

-- ImageKit URL registry (stores clean https://ik.imagekit.io/... links for every module)
CREATE TABLE IF NOT EXISTS media_assets (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL,
  owner_ref TEXT NOT NULL DEFAULT '',
  file_name TEXT NOT NULL DEFAULT '',
  imagekit_url TEXT NOT NULL,
  is_private INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_media_assets_category ON media_assets(category);
CREATE INDEX IF NOT EXISTS idx_media_assets_owner_ref ON media_assets(owner_ref);

CREATE VIEW IF NOT EXISTS v_ik_profile_photos AS
  SELECT id, owner_ref, file_name, imagekit_url, is_private, created_at, updated_at FROM media_assets WHERE category = 'profile';
CREATE VIEW IF NOT EXISTS v_ik_staff_photos AS
  SELECT id, owner_ref, file_name, imagekit_url, is_private, created_at, updated_at FROM media_assets WHERE category = 'staff';
CREATE VIEW IF NOT EXISTS v_ik_teacher_photos AS
  SELECT id, owner_ref, file_name, imagekit_url, is_private, created_at, updated_at FROM media_assets WHERE category = 'teacher';
CREATE VIEW IF NOT EXISTS v_ik_student_photos AS
  SELECT id, owner_ref, file_name, imagekit_url, is_private, created_at, updated_at FROM media_assets WHERE category = 'student';
CREATE VIEW IF NOT EXISTS v_ik_id_card_assets AS
  SELECT id, owner_ref, file_name, imagekit_url, is_private, created_at, updated_at FROM media_assets WHERE category = 'id_card';
CREATE VIEW IF NOT EXISTS v_ik_hostel_photos AS
  SELECT id, owner_ref, file_name, imagekit_url, is_private, created_at, updated_at FROM media_assets WHERE category = 'hostel_photo';
CREATE VIEW IF NOT EXISTS v_ik_hostel_documents AS
  SELECT id, owner_ref, file_name, imagekit_url, is_private, created_at, updated_at FROM media_assets WHERE category = 'hostel_document';
CREATE VIEW IF NOT EXISTS v_ik_admission_photos AS
  SELECT id, owner_ref, file_name, imagekit_url, is_private, created_at, updated_at FROM media_assets WHERE category = 'admission_photo';
CREATE VIEW IF NOT EXISTS v_ik_admission_aadhaar AS
  SELECT id, owner_ref, file_name, imagekit_url, is_private, created_at, updated_at FROM media_assets WHERE category = 'admission_aadhaar';
CREATE VIEW IF NOT EXISTS v_ik_site_assets AS
  SELECT id, owner_ref, file_name, imagekit_url, is_private, created_at, updated_at FROM media_assets WHERE category = 'site_asset';
