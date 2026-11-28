CREATE TABLE private.waitlist_owner_digest (
 day date PRIMARY KEY,
 signup_count bigint NOT NULL CHECK(signup_count >= 0),
 first_attempt_at timestamptz NOT NULL DEFAULT now(),
 lease uuid,
 locked_until timestamptz,
 sent_at timestamptz
);
ALTER TABLE private.waitlist_owner_digest ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.waitlist_owner_digest FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON private.waitlist_owner_digest TO service_role;

CREATE FUNCTION public.claim_waitlist_owner_digest() RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE
 local_day date := (now() AT TIME ZONE 'Africa/Johannesburg')::date;
 digest private.waitlist_owner_digest;
BEGIN
 -- Freeze the count on the first attempt so retries send an identical payload.
 INSERT INTO private.waitlist_owner_digest(day, signup_count)
 SELECT local_day - 1, count(*) FROM public.bible_diaries_waitlist
 WHERE consented_at >= ((local_day - 1)::timestamp AT TIME ZONE 'Africa/Johannesburg')
   AND consented_at < (local_day::timestamp AT TIME ZONE 'Africa/Johannesburg')
 ON CONFLICT (day) DO NOTHING;

 UPDATE private.waitlist_owner_digest
 SET lease=gen_random_uuid(), locked_until=now()+interval '5 minutes'
 WHERE day=local_day-1 AND sent_at IS NULL
   AND (locked_until IS NULL OR locked_until<=now())
   AND first_attempt_at>=now()-interval '23 hours'
 RETURNING * INTO digest;
 IF NOT FOUND THEN RETURN NULL; END IF;
 RETURN jsonb_build_object('day', digest.day, 'count', digest.signup_count, 'lease', digest.lease);
END $$;

CREATE FUNCTION public.finish_waitlist_owner_digest(p_day date,p_lease uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 UPDATE private.waitlist_owner_digest SET sent_at=now(), lease=NULL, locked_until=NULL
 WHERE day=p_day AND lease=p_lease AND sent_at IS NULL;
 RETURN FOUND;
END $$;

REVOKE ALL ON FUNCTION public.claim_waitlist_owner_digest(),public.finish_waitlist_owner_digest(date,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_waitlist_owner_digest(),public.finish_waitlist_owner_digest(date,uuid) TO service_role;
