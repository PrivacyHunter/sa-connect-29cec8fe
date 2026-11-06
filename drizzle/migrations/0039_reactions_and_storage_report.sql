CREATE TABLE public.message_reactions (
  message_id uuid NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
  conversation_id uuid NOT NULL,
  user_id uuid NOT NULL,
  emoji text NOT NULL CHECK (char_length(emoji) BETWEEN 1 AND 32),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (message_id, user_id)
);
CREATE INDEX message_reactions_conv_idx ON public.message_reactions(conversation_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.message_reactions TO authenticated;
GRANT ALL ON public.message_reactions TO service_role;
ALTER TABLE public.message_reactions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "members read reactions" ON public.message_reactions FOR SELECT TO authenticated
  USING (public.is_conversation_member(conversation_id, auth.uid()));
CREATE POLICY "members add own reaction" ON public.message_reactions FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid() AND public.is_conversation_member(conversation_id, auth.uid())
    AND EXISTS (SELECT 1 FROM public.messages m WHERE m.id = message_id AND m.conversation_id = message_reactions.conversation_id));
CREATE POLICY "members change own reaction" ON public.message_reactions FOR UPDATE TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid() AND public.is_conversation_member(conversation_id, auth.uid()));
CREATE POLICY "members remove own reaction" ON public.message_reactions FOR DELETE TO authenticated
  USING (user_id = auth.uid());
ALTER TABLE public.message_reactions REPLICA IDENTITY FULL;
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.message_reactions;
EXCEPTION WHEN others THEN NULL; END $$;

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
REVOKE ALL ON FUNCTION public.storage_file_report() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.storage_file_report() TO authenticated, service_role;