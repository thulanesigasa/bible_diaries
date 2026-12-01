-- Keep operational timestamps only. Subscriber details are removed as before.
CREATE TABLE private.bible_diaries_waitlist_unsubscribes (
  unsubscribed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX bible_diaries_waitlist_unsubscribes_at_idx
  ON private.bible_diaries_waitlist_unsubscribes (unsubscribed_at DESC);
ALTER TABLE private.bible_diaries_waitlist_unsubscribes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.bible_diaries_waitlist_unsubscribes FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON private.bible_diaries_waitlist_unsubscribes TO service_role;

CREATE OR REPLACE FUNCTION public.bible_diaries_unsubscribe_receipt(p_receipt_id uuid)
RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  WITH removed AS (
    DELETE FROM public.bible_diaries_waitlist AS signup
    USING private.waitlist_confirmation_outbox AS receipt
    WHERE receipt.id = p_receipt_id AND receipt.email = signup.email
    RETURNING 1
  )
  INSERT INTO private.bible_diaries_waitlist_unsubscribes (unsubscribed_at)
  SELECT now() FROM removed;
$$;

CREATE FUNCTION public.bible_diaries_waitlist_unsubscribe_activity()
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'total', count(*),
    'today', count(*) FILTER (WHERE unsubscribed_at >= date_trunc('day', now(), 'Africa/Johannesburg')),
    'recent', (
      SELECT coalesce(jsonb_agg(recent.unsubscribed_at ORDER BY recent.unsubscribed_at DESC), '[]'::jsonb)
      FROM (
        SELECT unsubscribed_at FROM private.bible_diaries_waitlist_unsubscribes
        ORDER BY unsubscribed_at DESC LIMIT 20
      ) recent
    )
  )
  FROM private.bible_diaries_waitlist_unsubscribes;
$$;
REVOKE ALL ON FUNCTION public.bible_diaries_waitlist_unsubscribe_activity() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bible_diaries_waitlist_unsubscribe_activity() TO service_role;
