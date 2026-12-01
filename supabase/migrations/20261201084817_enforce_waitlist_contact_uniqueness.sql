-- The normalized email is already the primary key. Legacy records without a phone are allowed.
CREATE UNIQUE INDEX bible_diaries_waitlist_phone_e164_uidx
  ON public.bible_diaries_waitlist (phone_e164) WHERE phone_e164 IS NOT NULL;

CREATE OR REPLACE FUNCTION public.bible_diaries_join_waitlist_v2(p_email text,p_platform text,p_consent boolean,p_ip_hash text,p_first_name text,p_surname text,p_phone text,p_phone_country text,p_gender text)
RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE v_email text:=lower(btrim(p_email));hits integer;
BEGIN
 IF p_consent IS DISTINCT FROM true OR v_email IS NULL OR length(v_email)>254 OR v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' OR p_platform IS NULL OR p_platform NOT IN('android','huawei','ios','any') OR p_ip_hash IS NULL OR p_ip_hash !~ '^[a-f0-9]{64}$' OR p_first_name IS NULL OR length(btrim(p_first_name)) NOT BETWEEN 1 AND 80 OR p_surname IS NULL OR length(btrim(p_surname)) NOT BETWEEN 1 AND 80 OR p_phone IS NULL OR p_phone !~ '^\+[1-9][0-9]{7,14}$' OR p_phone_country IS NULL OR p_phone_country !~ '^[A-Z]{2}$' OR p_gender IS NULL OR p_gender NOT IN('male','female') THEN RAISE EXCEPTION 'Invalid waiting-list request';END IF;
 DELETE FROM public.bible_diaries_waitlist_limits WHERE window_start<now()-interval '1 day';
 INSERT INTO public.bible_diaries_waitlist_limits AS limits(ip_hash,window_start,attempts) VALUES(p_ip_hash,now(),1)
 ON CONFLICT(ip_hash) DO UPDATE SET attempts=CASE WHEN limits.window_start<=now()-interval '15 minutes' THEN 1 ELSE least(limits.attempts+1,6) END,window_start=CASE WHEN limits.window_start<=now()-interval '15 minutes' THEN now() ELSE limits.window_start END RETURNING attempts INTO hits;
 IF hits>5 THEN RETURN 'rate_limited';END IF;
 -- Keep detection after the rate limit. The unique indexes arbitrate concurrent joins.
 INSERT INTO public.bible_diaries_waitlist(email,platform,notice_version,first_name,surname,phone_e164,phone_country,gender)
 VALUES(v_email,p_platform,'2026-11-08',btrim(p_first_name),btrim(p_surname),p_phone,p_phone_country,p_gender)
 ON CONFLICT DO NOTHING;
 IF FOUND THEN RETURN 'accepted'; END IF;

 IF EXISTS (SELECT 1 FROM public.bible_diaries_waitlist WHERE email=v_email) THEN
   RETURN 'duplicate_email';
 END IF;
 IF EXISTS (SELECT 1 FROM public.bible_diaries_waitlist WHERE phone_e164=p_phone) THEN
   RETURN 'duplicate_phone';
 END IF;
 -- The conflicting row may have been removed before this lookup.
 RETURN 'duplicate_contact';
END $$;

REVOKE ALL ON FUNCTION public.bible_diaries_join_waitlist_v2(text,text,boolean,text,text,text,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.bible_diaries_join_waitlist_v2(text,text,boolean,text,text,text,text,text,text) TO service_role;
