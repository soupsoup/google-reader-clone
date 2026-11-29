-- Tightens the `feeds` policies and removes grants that row-level security
-- cannot protect. Already applied to the live database; this file exists so a
-- rebuild from migrations does not reintroduce the originals from 001.
--
-- Safe to re-run.

-- 1. `feeds` was readable by every signed-in user (USING (true)), so anyone
--    with an account could enumerate every feed URL on the instance,
--    including those of users they have nothing to do with. The client never
--    selects from `feeds` directly — it reads them by embedding through
--    `user_feeds` — so scoping this to actual subscriptions costs nothing.
DROP POLICY IF EXISTS "Feeds are viewable by authenticated users" ON public.feeds;

DROP POLICY IF EXISTS "Users can view feeds they subscribe to" ON public.feeds;
CREATE POLICY "Users can view feeds they subscribe to" ON public.feeds
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.user_feeds uf
                 WHERE uf.feed_id = feeds.id AND uf.user_id = auth.uid()));

-- 2. `feeds` accepted inserts from any signed-in user (WITH CHECK (true)),
--    which let an account write arbitrary rows — including arbitrary URLs for
--    the server-side fetcher to request. Subscribing goes through the
--    fetch-feeds function, which runs as service_role (rolbypassrls = true),
--    so the client does not need this policy and no legitimate path loses it.
DROP POLICY IF EXISTS "Feeds can be inserted by authenticated users" ON public.feeds;

-- 3. RLS does not apply to TRUNCATE, so granting it to the public-facing roles
--    put the tables one misconfigured SECURITY DEFINER function away from
--    being emptied. REFERENCES and TRIGGER are likewise not needed by a
--    PostgREST client.
REVOKE TRUNCATE, REFERENCES, TRIGGER ON ALL TABLES IN SCHEMA public
  FROM anon, authenticated;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLES FROM anon, authenticated;
