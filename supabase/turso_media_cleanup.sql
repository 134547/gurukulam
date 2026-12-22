-- ============================================================================
-- S.V.N GURUKULAM — SUPABASE UPDATE & TURSO IMAGE CLEANUP SCRIPT (FIXED ORDER)
-- Safe to run on ANY existing Supabase DB (even if photo_data_url column or
-- staff_accounts/teachers table doesn't exist yet).
-- Paste into: Supabase Dashboard -> SQL Editor -> Run
-- ============================================================================

-- ----------------------------------------------------------------------------
-- STEP 1: ENSURE photo_data_url COLUMNS EXIST FIRST (only short Turso URLs)
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['users', 'teachers', 'staff_accounts'] LOOP
    IF EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = t
    ) THEN
      EXECUTE format(
        'ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS photo_data_url TEXT NOT NULL DEFAULT ''''',
        t
      );
    END IF;
  END LOOP;
END $$;

-- ----------------------------------------------------------------------------
-- STEP 2: CLEAN ANY LEFTOVER BASE64 IMAGES (keeps Turso '/api/media/...' URLs)
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['users', 'teachers', 'staff_accounts'] LOOP
    IF EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = t
    ) THEN
      EXECUTE format(
        'UPDATE public.%I SET photo_data_url = '''' WHERE photo_data_url LIKE ''data:image/%%''',
        t
      );
    END IF;
  END LOOP;
END $$;

-- ----------------------------------------------------------------------------
-- STEP 3: HARD LOCK — BLOCK ANY FUTURE BASE64 IMAGES IN SUPABASE SQL
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  item RECORD;
BEGIN
  FOR item IN
    SELECT * FROM (VALUES
      ('users', 'chk_users_no_base64_photo'),
      ('teachers', 'chk_teachers_no_base64_photo'),
      ('staff_accounts', 'chk_staff_no_base64_photo')
    ) AS x(tbl, cname)
  LOOP
    IF EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = item.tbl
    ) THEN
      EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT IF EXISTS %I', item.tbl, item.cname);
      EXECUTE format(
        'ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (photo_data_url NOT LIKE ''data:image/%%'')',
        item.tbl,
        item.cname
      );
    END IF;
  END LOOP;
END $$;

-- ----------------------------------------------------------------------------
-- STEP 4: VERIFY COUNTS (runs AFTER columns exist — guaranteed zero error!)
-- ----------------------------------------------------------------------------
SELECT table_name,
       (xpath('/row/base64_left/text()', query_to_xml(
         format('SELECT COUNT(*) AS base64_left FROM public.%I WHERE photo_data_url LIKE ''data:image/%%''', table_name),
         false, true, ''
       )))[1]::text::int AS base64_left,
       (xpath('/row/turso_urls/text()', query_to_xml(
         format('SELECT COUNT(*) AS turso_urls FROM public.%I WHERE photo_data_url LIKE ''/api/media/%%''', table_name),
         false, true, ''
       )))[1]::text::int AS turso_urls,
       (xpath('/row/imagekit_urls/text()', query_to_xml(
         format('SELECT COUNT(*) AS imagekit_urls FROM public.%I WHERE photo_data_url LIKE ''https://ik.imagekit.io/%%''', table_name),
         false, true, ''
       )))[1]::text::int AS imagekit_urls
FROM information_schema.columns
WHERE table_schema = 'public'
  AND column_name = 'photo_data_url'
  AND table_name IN ('users', 'teachers', 'staff_accounts')
ORDER BY table_name;

-- ============================================================================
-- NOTE: To remove `public.students` and `online-admissions.json` from Supabase
-- (now 100% stored in Turso), run: supabase/remove_students_and_admissions.sql
-- ============================================================================
-- DELETE FROM storage.objects WHERE name = 'avatars/profile-photos.json';
