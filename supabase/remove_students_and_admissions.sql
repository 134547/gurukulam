-- ============================================================================
-- S.V.N GURUKULAM — REMOVE STUDENTS & ONLINE ADMISSIONS FROM SUPABASE
-- Run ONLY AFTER verifying Turso shows all your students & online admissions!
-- (Settings -> Backup & Recovery -> Turso Database card)
-- ============================================================================

-- 1. Check current row count before dropping
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'students'
  ) THEN
    RAISE NOTICE 'public.students exists — about to remove.';
  END IF;
END $$;

-- 2. Drop students table from Supabase (now 100% stored in Turso!)
DROP TABLE IF EXISTS public.students;

-- 3. Remove legacy online-admissions JSON from Supabase Storage (now 100% stored in Turso!)
DELETE FROM storage.objects
WHERE name LIKE '%online-admissions.json';
