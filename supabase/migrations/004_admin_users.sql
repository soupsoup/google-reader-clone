-- Owner-only list of Foogle accounts, for the /accounts page.
-- Needs 002_admin_stats.sql (app_admins and is_app_admin()). Safe to re-run.
-- Apply on the VPS:
--   sudo -u postgres psql -X -v ON_ERROR_STOP=1 -d foogle -f /var/www/foogle/supabase/migrations/004_admin_users.sql && systemctl reload foogle-postgrest
-- Returns account details and counts only: never what anyone subscribes to or reads.

CREATE OR REPLACE FUNCTION public.admin_list_users()
RETURNS TABLE (
  id UUID,
  email TEXT,
  created_at TIMESTAMPTZ,
  email_confirmed_at TIMESTAMPTZ,
  last_sign_in_at TIMESTAMPTZ,
  feeds BIGINT,
  folders BIGINT,
  last_read_at TIMESTAMPTZ,
  is_admin BOOLEAN
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
  IF NOT public.is_app_admin() THEN
    RAISE EXCEPTION 'not allowed' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT u.id,
         u.email::TEXT,
         u.created_at,
         u.email_confirmed_at,
         u.last_sign_in_at,
         (SELECT COUNT(*) FROM public.user_feeds uf WHERE uf.user_id = u.id),
         (SELECT COUNT(*) FROM public.folders f WHERE f.user_id = u.id),
         (SELECT MAX(ua.read_at) FROM public.user_articles ua WHERE ua.user_id = u.id AND ua.is_read),
         EXISTS (SELECT 1 FROM public.app_admins a WHERE a.user_id = u.id)
  FROM auth.users u
  WHERE u.deleted_at IS NULL
  ORDER BY u.created_at DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_users() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_users() TO authenticated;

NOTIFY pgrst, 'reload schema';
