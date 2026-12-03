-- Only the admin Worker calls this after validating a signed admin cookie and
-- checking the corresponding Auth session. Leave the existing AAL2 RPC intact.
CREATE FUNCTION public.bible_diaries_waitlist_email_admin(p_user_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT private.account_can_use(p_user_id)
    AND EXISTS (SELECT 1 FROM private.waitlist_admins WHERE user_id = p_user_id);
$$;

REVOKE ALL ON FUNCTION public.bible_diaries_waitlist_email_admin(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bible_diaries_waitlist_email_admin(uuid) TO service_role;
