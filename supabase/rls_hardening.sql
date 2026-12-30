-- ============================================================================
-- S.V.N GURUKULAM RESIDENTIAL SCHOOL — SUPABASE RLS HARDENING SCRIPT
-- Run this in Supabase Dashboard -> SQL Editor to lock down direct browser/anon
-- access to all 32 PostgreSQL tables while keeping your Express backend
-- (using SUPABASE_SERVICE_ROLE_KEY) working normally.
-- ============================================================================

DO $$
DECLARE
  tbl text;
  tables text[] := ARRAY[
    'activity_logs',
    'attendance_audit_logs',
    'biometric_device_config',
    'biometric_logs',
    'biometric_sync_history',
    'class_fees',
    'class_syllabus',
    'examinations',
    'fee_payments',
    'hostel_allocations',
    'library_books',
    'library_transactions',
    'login_history',
    'monthly_test_marks',
    'monthly_tests',
    'portal_settings',
    'results',
    'role_permissions',
    'school_classes',
    'school_holidays',
    'school_settings',
    'staff_accounts',
    'staff_attendance_daily',
    'staff_schedules',
    'student_attendance',
    'student_fees',
    'students',
    'teacher_attendance',
    'teachers',
    'transport_routes',
    'uploaded_result_pdfs',
    'users'
  ];
BEGIN
  FOREACH tbl IN ARRAY tables LOOP
    IF to_regclass('public.' || tbl) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
      EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY;', tbl);
      -- Revoke direct public/anon/authenticated client grants so only the backend service_role can access tables
      EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon, authenticated;', tbl);
      EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role;', tbl);
      -- Explicit deny-all policy for anon/authenticated roles (belt-and-suspenders)
      EXECUTE format('DROP POLICY IF EXISTS deny_public_access ON public.%I;', tbl);
      EXECUTE format(
        'CREATE POLICY deny_public_access ON public.%I FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);',
        tbl
      );
    END IF;
  END LOOP;
END $$;

-- Optional: Verify RLS status on all public tables
SELECT tablename, rowsecurity
FROM pg_tables
WHERE schemaname = 'public'
ORDER BY tablename;
