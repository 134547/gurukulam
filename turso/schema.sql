-- ============================================================================
-- S.V.N GURUKULAM RESIDENTIAL SCHOOL — TURSO (libSQL) IMAGE STORAGE SCHEMA
-- The Express backend runs this schema automatically on startup/first upload
-- once TURSO_DATABASE_URL and TURSO_AUTH_TOKEN are configured in Secrets.
-- ============================================================================

CREATE TABLE IF NOT EXISTS media_images (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL,
  owner_ref TEXT,
  file_name TEXT,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  data_base64 TEXT NOT NULL,
  is_private INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_media_category ON media_images(category);
CREATE INDEX IF NOT EXISTS idx_media_owner_ref ON media_images(owner_ref);

CREATE TABLE IF NOT EXISTS media_migration_logs (
  id TEXT PRIMARY KEY,
  run_at TEXT NOT NULL,
  actor TEXT NOT NULL,
  migrated_count INTEGER NOT NULL DEFAULT 0,
  skipped_count INTEGER NOT NULL DEFAULT 0,
  site_assets_synced INTEGER NOT NULL DEFAULT 0,
  error_count INTEGER NOT NULL DEFAULT 0,
  notes TEXT
);

CREATE INDEX IF NOT EXISTS idx_media_mig_run_at ON media_migration_logs(run_at);

-- Category-specific SQL views (zero duplication, instant browsing inside Turso)
CREATE VIEW IF NOT EXISTS v_profile_photos AS
  SELECT id, owner_ref, file_name, mime_type, size_bytes, is_private, created_at, updated_at
  FROM media_images WHERE category = 'profile';

CREATE VIEW IF NOT EXISTS v_staff_photos AS
  SELECT id, owner_ref, file_name, mime_type, size_bytes, is_private, created_at, updated_at
  FROM media_images WHERE category = 'staff';

CREATE VIEW IF NOT EXISTS v_teacher_photos AS
  SELECT id, owner_ref, file_name, mime_type, size_bytes, is_private, created_at, updated_at
  FROM media_images WHERE category = 'teacher';

CREATE VIEW IF NOT EXISTS v_student_photos AS
  SELECT id, owner_ref, file_name, mime_type, size_bytes, is_private, created_at, updated_at
  FROM media_images WHERE category = 'student';

CREATE VIEW IF NOT EXISTS v_id_card_assets AS
  SELECT id, owner_ref, file_name, mime_type, size_bytes, is_private, created_at, updated_at
  FROM media_images WHERE category = 'id_card';

CREATE VIEW IF NOT EXISTS v_hostel_photos AS
  SELECT id, owner_ref, file_name, mime_type, size_bytes, is_private, created_at, updated_at
  FROM media_images WHERE category = 'hostel_photo';

CREATE VIEW IF NOT EXISTS v_hostel_documents AS
  SELECT id, owner_ref, file_name, mime_type, size_bytes, is_private, created_at, updated_at
  FROM media_images WHERE category = 'hostel_document';

CREATE VIEW IF NOT EXISTS v_admission_photos AS
  SELECT id, owner_ref, file_name, mime_type, size_bytes, is_private, created_at, updated_at
  FROM media_images WHERE category = 'admission_photo';

CREATE VIEW IF NOT EXISTS v_admission_aadhaar_docs AS
  SELECT id, owner_ref, file_name, mime_type, size_bytes, is_private, created_at, updated_at
  FROM media_images WHERE category = 'admission_aadhaar';

CREATE VIEW IF NOT EXISTS v_site_assets AS
  SELECT id, owner_ref, file_name, mime_type, size_bytes, is_private, created_at, updated_at
  FROM media_images WHERE category = 'site_asset';
