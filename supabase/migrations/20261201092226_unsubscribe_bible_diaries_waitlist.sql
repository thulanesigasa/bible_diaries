-- The server authenticates the signed receipt link before calling this function.
-- The outbox foreign key cascades on removal; a stale receipt cannot affect a later signup.
CREATE FUNCTION public.bible_diaries_unsubscribe_receipt(p_receipt_id uuid)
RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  DELETE FROM public.bible_diaries_waitlist AS signup
  USING private.waitlist_confirmation_outbox AS receipt
  WHERE receipt.id = p_receipt_id AND receipt.email = signup.email;
$$;

REVOKE ALL ON FUNCTION public.bible_diaries_unsubscribe_receipt(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bible_diaries_unsubscribe_receipt(uuid) TO service_role;
