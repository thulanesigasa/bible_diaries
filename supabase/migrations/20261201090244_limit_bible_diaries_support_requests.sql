CREATE TABLE private.bible_diaries_support_limits (
  scope text NOT NULL,
  bucket timestamptz NOT NULL,
  attempts smallint NOT NULL CHECK (attempts BETWEEN 1 AND 20),
  PRIMARY KEY (scope, bucket)
);
CREATE INDEX bible_diaries_support_limits_bucket_idx ON private.bible_diaries_support_limits (bucket);
ALTER TABLE private.bible_diaries_support_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON private.bible_diaries_support_limits FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON private.bible_diaries_support_limits TO service_role;

CREATE FUNCTION public.bible_diaries_claim_support_attempt(p_ip_hash text)
RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF p_ip_hash IS NULL OR p_ip_hash !~ '^[a-f0-9]{64}$' THEN
    RAISE EXCEPTION 'Invalid support request' USING ERRCODE = '22023';
  END IF;
  DELETE FROM private.bible_diaries_support_limits WHERE bucket < now() - interval '2 days';

  INSERT INTO private.bible_diaries_support_limits AS limits (scope, bucket, attempts)
  VALUES (p_ip_hash, date_trunc('hour', now(), 'UTC'), 1)
  ON CONFLICT (scope, bucket) DO UPDATE SET attempts = limits.attempts + 1
  WHERE limits.attempts < 3;
  IF NOT FOUND THEN RETURN false; END IF;

  INSERT INTO private.bible_diaries_support_limits AS limits (scope, bucket, attempts)
  VALUES ('all-networks', date_trunc('day', now(), 'UTC'), 1)
  ON CONFLICT (scope, bucket) DO UPDATE SET attempts = limits.attempts + 1
  WHERE limits.attempts < 20;
  RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION public.bible_diaries_claim_support_attempt(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bible_diaries_claim_support_attempt(text) TO service_role;
