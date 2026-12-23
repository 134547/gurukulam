-- S.V.N. Gurukulam School & Hostel Management Portal
-- Turso Cloud (libSQL / SQLite) Image Metadata Management Schema
-- NOTE: Actual image files live in ImageKit. Turso stores URLs, metadata, usage links, and audit logs.
-- All statements are idempotent and preserve existing tables (`students`, `online_admissions`, `media_assets`).

CREATE TABLE IF NOT EXISTS image_categories (
  id TEXT PRIMARY KEY,
  category_name TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS image_assets (
  id TEXT PRIMARY KEY,
  image_url TEXT NOT NULL,
  file_name TEXT NOT NULL DEFAULT '',
  original_file_name TEXT NOT NULL DEFAULT '',
  file_size INTEGER NOT NULL DEFAULT 0,
  mime_type TEXT NOT NULL DEFAULT '',
  file_format TEXT NOT NULL DEFAULT '',
  width INTEGER NOT NULL DEFAULT 0,
  height INTEGER NOT NULL DEFAULT 0,
  storage_provider TEXT NOT NULL DEFAULT 'imagekit',
  storage_file_id TEXT NOT NULL DEFAULT '',
  thumbnail_url TEXT NOT NULL DEFAULT '',
  uploaded_by TEXT NOT NULL DEFAULT '',
  uploaded_by_role TEXT NOT NULL DEFAULT '',
  category_id TEXT NOT NULL DEFAULT 'cat_other_images',
  description TEXT NOT NULL DEFAULT '',
  alt_text TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  is_deleted INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (category_id) REFERENCES image_categories(id)
);

CREATE TABLE IF NOT EXISTS image_usage (
  id TEXT PRIMARY KEY,
  image_id TEXT NOT NULL,
  module_name TEXT NOT NULL,
  record_id TEXT NOT NULL DEFAULT '',
  usage_type TEXT NOT NULL DEFAULT 'primary',
  created_at TEXT NOT NULL,
  FOREIGN KEY (image_id) REFERENCES image_assets(id)
);

CREATE TABLE IF NOT EXISTS image_upload_logs (
  id TEXT PRIMARY KEY,
  image_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  action TEXT NOT NULL,
  created_at TEXT NOT NULL
);

-- Indexes for fast search, filter, deduplication, and deletion-protection lookups
CREATE INDEX IF NOT EXISTS idx_img_assets_url ON image_assets(image_url);
CREATE INDEX IF NOT EXISTS idx_img_assets_category ON image_assets(category_id);
CREATE INDEX IF NOT EXISTS idx_img_assets_file_name ON image_assets(file_name);
CREATE INDEX IF NOT EXISTS idx_img_assets_uploaded_by ON image_assets(uploaded_by);
CREATE INDEX IF NOT EXISTS idx_img_assets_created_at ON image_assets(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_img_assets_active_deleted ON image_assets(is_active, is_deleted);
CREATE INDEX IF NOT EXISTS idx_img_assets_storage_file_id ON image_assets(storage_file_id);

CREATE INDEX IF NOT EXISTS idx_img_usage_image_id ON image_usage(image_id);
CREATE INDEX IF NOT EXISTS idx_img_usage_module ON image_usage(module_name);
CREATE INDEX IF NOT EXISTS idx_img_usage_record ON image_usage(record_id);

CREATE INDEX IF NOT EXISTS idx_img_logs_image_id ON image_upload_logs(image_id);
CREATE INDEX IF NOT EXISTS idx_img_logs_user_id ON image_upload_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_img_logs_created_at ON image_upload_logs(created_at DESC);
