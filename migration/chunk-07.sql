-- SA Connect migration chunk 7 of 7
-- Target: new Supabase project vrguzimexivngemtffxe (fresh DB)
-- Run chunks in order in Supabase SQL Editor. Do not skip.

-- source: 0037_sound_prefs_sync.sql
ALTER TABLE public.sound_prefs ENABLE ROW LEVEL SECURITY;

-- source: 0037_sound_prefs_sync.sql
CREATE POLICY "own sound prefs" ON public.sound_prefs FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- source: 0038_chat_pins.sql
ALTER TABLE public.conversation_members ADD COLUMN pinned_at timestamptz;

-- source: 0038_chat_pins.sql
COMMENT ON COLUMN public.conversation_members.pinned_at IS 'Per-member chat pin for the list; NULL means unpinned.';

-- source: 0039_reactions_and_storage_report.sql
CREATE TABLE IF NOT EXISTS public.message_reactions (
  message_id uuid NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
  conversation_id uuid NOT NULL,
  user_id uuid NOT NULL,
  emoji text NOT NULL CHECK (char_length(emoji) BETWEEN 1 AND 32),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (message_id, user_id)
);

-- source: 0039_reactions_and_storage_report.sql
CREATE INDEX IF NOT EXISTS message_reactions_conv_idx ON public.message_reactions(conversation_id);

-- source: 0039_reactions_and_storage_report.sql
GRANT SELECT, INSERT, UPDATE, DELETE ON public.message_reactions TO authenticated;

-- source: 0039_reactions_and_storage_report.sql
GRANT ALL ON public.message_reactions TO service_role;

-- source: 0039_reactions_and_storage_report.sql
ALTER TABLE public.message_reactions ENABLE ROW LEVEL SECURITY;

-- source: 0039_reactions_and_storage_report.sql
CREATE POLICY "members read reactions" ON public.message_reactions FOR SELECT TO authenticated
  USING (public.is_conversation_member(conversation_id, auth.uid()));

-- source: 0039_reactions_and_storage_report.sql
CREATE POLICY "members add own reaction" ON public.message_reactions FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND public.is_conversation_member(conversation_id, auth.uid())
    AND EXISTS (SELECT 1 FROM public.messages m WHERE m.id = message_id AND m.conversation_id = message_reactions.conversation_id));

-- source: 0039_reactions_and_storage_report.sql
CREATE POLICY "members change own reaction" ON public.message_reactions FOR UPDATE TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid() AND public.is_conversation_member(conversation_id, auth.uid()));

-- source: 0039_reactions_and_storage_report.sql
CREATE POLICY "members remove own reaction" ON public.message_reactions FOR DELETE TO authenticated
  USING (user_id = auth.uid());

-- source: 0039_reactions_and_storage_report.sql
ALTER TABLE public.message_reactions REPLICA IDENTITY FULL;

-- source: 0039_reactions_and_storage_report.sql
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.message_reactions;
EXCEPTION WHEN others THEN NULL; END $$;

-- source: 0039_reactions_and_storage_report.sql
CREATE OR REPLACE FUNCTION public.storage_file_report()
RETURNS TABLE (bucket text, name text, size bigint, created_at timestamptz, owner uuid, linked boolean, removable boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, storage
AS $$
BEGIN
  IF auth.uid() IS NOT NULL AND NOT public.is_staff(auth.uid()) THEN
    RAISE EXCEPTION 'Staff only';
  END IF;
  RETURN QUERY
  WITH refs AS (
    SELECT url AS p FROM public.post_media
    UNION SELECT media_url FROM public.messages WHERE media_url IS NOT NULL
    UNION SELECT media_url FROM public.stories WHERE media_url IS NOT NULL
    UNION SELECT avatar_url FROM public.profiles WHERE avatar_url IS NOT NULL
    UNION SELECT banner_url FROM public.profiles WHERE banner_url IS NOT NULL
    UNION SELECT avatar_url FROM public.conversations WHERE avatar_url IS NOT NULL
    UNION SELECT image_path FROM public.marketplace_listings WHERE image_path IS NOT NULL
    UNION SELECT screenshot_path FROM public.payment_requests WHERE screenshot_path IS NOT NULL
    UNION SELECT video_url FROM public.reels WHERE video_url IS NOT NULL
    UNION SELECT video_url FROM public.videos WHERE video_url IS NOT NULL
    UNION SELECT thumbnail_url FROM public.videos WHERE thumbnail_url IS NOT NULL
    UNION SELECT media_path FROM public.stickers WHERE media_path IS NOT NULL
    UNION SELECT media_path FROM public.sticker_favorites WHERE media_path IS NOT NULL
  )
  SELECT o.bucket_id::text, o.name::text, COALESCE((o.metadata->>'size')::bigint, 0), o.created_at, o.owner,
    EXISTS (SELECT 1 FROM refs r WHERE r.p = o.name) AS linked,
    (NOT EXISTS (SELECT 1 FROM refs r WHERE r.p = o.name)
      AND o.created_at < now() - interval '24 hours'
      AND o.name NOT LIKE '%/wallpaper-%') AS removable
  FROM storage.objects o
  WHERE o.bucket_id IN ('media','avatars','payments')
  ORDER BY o.created_at DESC;
END $$;

-- source: 0039_reactions_and_storage_report.sql
REVOKE ALL ON FUNCTION public.storage_file_report() FROM public, anon;

-- source: 0039_reactions_and_storage_report.sql
GRANT EXECUTE ON FUNCTION public.storage_file_report() TO authenticated, service_role;

-- source: 0040_premium_panel_live_updates.sql
CREATE OR REPLACE FUNCTION public.notify_premium_panel() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$ BEGIN IF EXISTS (SELECT 1 FROM changed_rows) THEN PERFORM realtime.send('{}'::jsonb, 'premium-changed', 'staff:premium', true); END IF; RETURN NULL; END; $$;

-- source: 0040_premium_panel_live_updates.sql
CREATE TRIGGER premium_panel_insert AFTER INSERT ON public.premium_access REFERENCING NEW TABLE AS changed_rows FOR EACH STATEMENT EXECUTE FUNCTION public.notify_premium_panel();

-- source: 0040_premium_panel_live_updates.sql
CREATE TRIGGER premium_panel_update AFTER UPDATE ON public.premium_access REFERENCING NEW TABLE AS changed_rows FOR EACH STATEMENT EXECUTE FUNCTION public.notify_premium_panel();

-- source: 0040_premium_panel_live_updates.sql
CREATE TRIGGER premium_panel_delete AFTER DELETE ON public.premium_access REFERENCING OLD TABLE AS changed_rows FOR EACH STATEMENT EXECUTE FUNCTION public.notify_premium_panel();

-- source: 0040_premium_panel_live_updates.sql
CREATE POLICY "Staff receive premium panel updates" ON realtime.messages FOR SELECT TO authenticated USING (realtime.topic() = 'staff:premium' AND EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role IN ('admin','owner','developer')));

-- source: 0041_optimize_premium_live_policy.sql
ALTER POLICY "Staff receive premium panel updates" ON realtime.messages USING (realtime.topic() = 'staff:premium' AND EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = (SELECT auth.uid()) AND role IN ('admin','owner','developer')));
