-- SA Connect migration chunk 3 of 7
-- Target: new Supabase project vrguzimexivngemtffxe (fresh DB)
-- Run chunks in order in Supabase SQL Editor. Do not skip.

-- source: 0001_privacy_tightening_and_levels.sql
CREATE POLICY "read own bookmarks" ON public.post_bookmarks FOR SELECT TO authenticated USING (auth.uid() = user_id);

-- source: 0001_privacy_tightening_and_levels.sql
DROP POLICY IF EXISTS "read video bookmarks" ON public.video_bookmarks;

-- source: 0001_privacy_tightening_and_levels.sql
CREATE POLICY "read own video bookmarks" ON public.video_bookmarks FOR SELECT TO authenticated USING (auth.uid() = user_id);

-- source: 0001_privacy_tightening_and_levels.sql
DROP POLICY IF EXISTS "read story views" ON public.story_views;

-- source: 0001_privacy_tightening_and_levels.sql
CREATE POLICY "read own story views" ON public.story_views FOR SELECT TO authenticated USING (auth.uid() = viewer_id OR EXISTS (SELECT 1 FROM public.stories s WHERE s.id = story_id AND s.author_id = auth.uid()));

-- source: 0001_privacy_tightening_and_levels.sql
CREATE OR REPLACE FUNCTION public.find_user_by_username(p_username text) RETURNS SETOF public.profiles LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.* FROM public.profiles p WHERE auth.uid() IS NOT NULL AND lower(p.username) = lower(trim(p_username))
  AND NOT EXISTS (SELECT 1 FROM public.account_controls c WHERE c.user_id = p.id AND c.status IN ('banned','deleted','suspended')) LIMIT 1 $$;

-- source: 0001_privacy_tightening_and_levels.sql
CREATE OR REPLACE FUNCTION public.profile_stats(p uuid) RETURNS TABLE(posts bigint, reels bigint, videos bigint, comments bigint, followers bigint, following bigint, days bigint) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT (SELECT count(*) FROM public.posts WHERE author_id = p), (SELECT count(*) FROM public.reels WHERE author_id = p), (SELECT count(*) FROM public.videos WHERE channel_id = p),
   (SELECT count(*) FROM public.comments WHERE author_id = p) + (SELECT count(*) FROM public.reel_comments WHERE author_id = p),
   (SELECT count(*) FROM public.follows WHERE following_id = p), (SELECT count(*) FROM public.follows WHERE follower_id = p),
   (SELECT GREATEST(0, extract(day FROM now() - created_at))::bigint FROM public.profiles WHERE id = p)
  WHERE auth.uid() IS NOT NULL $$;

-- source: 0001_privacy_tightening_and_levels.sql
REVOKE EXECUTE ON FUNCTION public.can_view_profile(uuid), public.is_staff(uuid), public.find_user_by_username(text), public.profile_stats(uuid) FROM anon, public;

-- source: 0001_privacy_tightening_and_levels.sql
GRANT EXECUTE ON FUNCTION public.can_view_profile(uuid), public.is_staff(uuid), public.find_user_by_username(text), public.profile_stats(uuid) TO authenticated;

-- source: 0002_restrict_comment_reads.sql
CREATE OR REPLACE FUNCTION public.can_read_author_thread(p_author uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT auth.uid() IS NOT NULL AND (p_author = auth.uid() OR public.is_staff(auth.uid())
    OR EXISTS (SELECT 1 FROM public.follows f WHERE f.follower_id = auth.uid() AND f.following_id = p_author)) $$;

-- source: 0002_restrict_comment_reads.sql
REVOKE EXECUTE ON FUNCTION public.can_read_author_thread(uuid) FROM anon, public;

-- source: 0002_restrict_comment_reads.sql
GRANT EXECUTE ON FUNCTION public.can_read_author_thread(uuid) TO authenticated;

-- source: 0002_restrict_comment_reads.sql
DROP POLICY IF EXISTS "read comments" ON public.comments;

-- source: 0002_restrict_comment_reads.sql
CREATE POLICY "read comments in followed threads" ON public.comments FOR SELECT TO authenticated USING (
  auth.uid() = author_id OR EXISTS (SELECT 1 FROM public.posts p WHERE p.id = post_id AND public.can_read_author_thread(p.author_id)));

-- source: 0002_restrict_comment_reads.sql
DROP POLICY IF EXISTS "read reel comments" ON public.reel_comments;

-- source: 0002_restrict_comment_reads.sql
CREATE POLICY "read reel comments in followed threads" ON public.reel_comments FOR SELECT TO authenticated USING (
  auth.uid() = author_id OR EXISTS (SELECT 1 FROM public.reels r WHERE r.id = reel_id AND public.can_read_author_thread(r.author_id)));

-- source: 0003_file_access_settings_phone.sql
CREATE OR REPLACE FUNCTION public.can_download_from(p_owner text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT auth.uid() IS NOT NULL AND (
    p_owner = auth.uid()::text OR public.is_staff(auth.uid())
    OR EXISTS (SELECT 1 FROM public.follows f WHERE f.follower_id = auth.uid() AND f.following_id::text = p_owner)
    OR EXISTS (SELECT 1 FROM public.conversation_members a JOIN public.conversation_members b ON a.conversation_id = b.conversation_id WHERE a.user_id = auth.uid() AND b.user_id::text = p_owner)
  ) $$;

-- source: 0003_file_access_settings_phone.sql
REVOKE EXECUTE ON FUNCTION public.can_download_from(text) FROM anon, public;

-- source: 0003_file_access_settings_phone.sql
GRANT EXECUTE ON FUNCTION public.can_download_from(text) TO authenticated;

-- source: 0003_file_access_settings_phone.sql
DROP POLICY IF EXISTS "authenticated read app files" ON storage.objects;

-- source: 0003_file_access_settings_phone.sql
CREATE POLICY "read files of self, followed, chat partners, staff" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id IN ('avatars','media') AND public.can_download_from((storage.foldername(name))[1]));

-- source: 0003_file_access_settings_phone.sql
CREATE TABLE IF NOT EXISTS public.site_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  marquee text[] NOT NULL DEFAULT '{}',
  facebook_url text NOT NULL DEFAULT '',
  instagram_url text NOT NULL DEFAULT '',
  youtube_url text NOT NULL DEFAULT '',
  x_url text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- source: 0003_file_access_settings_phone.sql
INSERT INTO public.site_settings (id) VALUES (true) ON CONFLICT DO NOTHING;

-- source: 0003_file_access_settings_phone.sql
GRANT SELECT ON public.site_settings TO authenticated, anon;

-- source: 0003_file_access_settings_phone.sql
GRANT ALL ON public.site_settings TO service_role;

-- source: 0003_file_access_settings_phone.sql
ALTER TABLE public.site_settings ENABLE ROW LEVEL SECURITY;

-- source: 0003_file_access_settings_phone.sql
CREATE POLICY "anyone reads site settings" ON public.site_settings FOR SELECT TO anon, authenticated USING (id);

-- source: 0003_file_access_settings_phone.sql
CREATE TABLE IF NOT EXISTS public.phone_verifications (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  phone text NOT NULL,
  code_hash text,
  expires_at timestamptz,
  attempts integer NOT NULL DEFAULT 0,
  verified_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- source: 0003_file_access_settings_phone.sql
GRANT SELECT ON public.phone_verifications TO authenticated;

-- source: 0003_file_access_settings_phone.sql
GRANT ALL ON public.phone_verifications TO service_role;

-- source: 0003_file_access_settings_phone.sql
ALTER TABLE public.phone_verifications ENABLE ROW LEVEL SECURITY;

-- source: 0003_file_access_settings_phone.sql
CREATE POLICY "read own phone status" ON public.phone_verifications FOR SELECT TO authenticated USING (auth.uid() = user_id);

-- source: 0004_block_disposable_emails.sql
CREATE OR REPLACE FUNCTION public.block_disposable_email()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE d text := lower(split_part(coalesce(NEW.email,''), '@', 2));
BEGIN
  IF d = ANY (ARRAY['mailinator.com','tempmail.com','temp-mail.org','temp-mail.io','10minutemail.com','10minutemail.net','guerrillamail.com','guerrillamail.net','guerrillamail.org','sharklasers.com','grr.la','yopmail.com','yopmail.net','trashmail.com','getnada.com','nada.email','dispostable.com','maildrop.cc','throwawaymail.com','fakeinbox.com','mohmal.com','emailondeck.com','mintemail.com','mytemp.email','tempmailo.com','tempail.com','tempr.email','discard.email','spamgourmet.com','mailnesia.com','burnermail.io','moakt.com','emailfake.com','fakemail.net','inboxkitten.com','mail.tm','mail.gw','tmpmail.org','tmpmail.net','minuteinbox.com','33mail.com','spambox.us','trbvm.com','linshiyouxiang.net','byom.de','mailpoof.com','dropmail.me','1secmail.com','1secmail.org','1secmail.net','emltmp.com','tempmail.plus','harakirimail.com','luxusmail.org']) THEN
    RAISE EXCEPTION 'Temporary or disposable email addresses are not allowed';
  END IF;
  RETURN NEW;
END $$;

-- source: 0004_block_disposable_emails.sql
REVOKE EXECUTE ON FUNCTION public.block_disposable_email() FROM PUBLIC, anon, authenticated;

-- source: 0004_block_disposable_emails.sql
DROP TRIGGER IF EXISTS block_disposable_email ON auth.users;

-- source: 0004_block_disposable_emails.sql
CREATE TRIGGER block_disposable_email BEFORE INSERT OR UPDATE OF email ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.block_disposable_email();

-- source: 0005_chat_encryption_delete_premium.sql
-- Chat performance indexes
CREATE INDEX IF NOT EXISTS messages_conv_created_idx ON public.messages (conversation_id, created_at DESC);

-- source: 0005_chat_encryption_delete_premium.sql
CREATE INDEX IF NOT EXISTS conversations_last_msg_idx ON public.conversations (last_message_at DESC NULLS LAST);

-- source: 0005_chat_encryption_delete_premium.sql
ALTER TABLE public.conversation_members ADD COLUMN IF NOT EXISTS muted boolean NOT NULL DEFAULT false;

-- source: 0005_chat_encryption_delete_premium.sql
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS one_view boolean NOT NULL DEFAULT false;

-- source: 0005_chat_encryption_delete_premium.sql
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS deleted_for_everyone boolean NOT NULL DEFAULT false;

-- source: 0005_chat_encryption_delete_premium.sql
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS public_key text;

-- source: 0005_chat_encryption_delete_premium.sql
-- Per-user delete-for-me rows
CREATE TABLE IF NOT EXISTS public.message_deletes (
  message_id uuid NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (message_id, user_id)
);

-- source: 0005_chat_encryption_delete_premium.sql
GRANT SELECT, INSERT, DELETE ON public.message_deletes TO authenticated;

-- source: 0005_chat_encryption_delete_premium.sql
GRANT ALL ON public.message_deletes TO service_role;

-- source: 0005_chat_encryption_delete_premium.sql
ALTER TABLE public.message_deletes ENABLE ROW LEVEL SECURITY;

-- source: 0005_chat_encryption_delete_premium.sql
CREATE POLICY "own message deletes" ON public.message_deletes FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- source: 0005_chat_encryption_delete_premium.sql
-- One-view acknowledgements
CREATE TABLE IF NOT EXISTS public.message_views (
  message_id uuid NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  viewed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (message_id, user_id)
);

-- source: 0005_chat_encryption_delete_premium.sql
GRANT SELECT, INSERT ON public.message_views TO authenticated;

-- source: 0005_chat_encryption_delete_premium.sql
GRANT ALL ON public.message_views TO service_role;

-- source: 0005_chat_encryption_delete_premium.sql
ALTER TABLE public.message_views ENABLE ROW LEVEL SECURITY;

-- source: 0005_chat_encryption_delete_premium.sql
CREATE POLICY "own or author reads views" ON public.message_views FOR SELECT TO authenticated USING (user_id = auth.uid() OR EXISTS (SELECT 1 FROM public.messages m WHERE m.id = message_views.message_id AND m.sender_id = auth.uid()));

-- source: 0005_chat_encryption_delete_premium.sql
CREATE POLICY "insert own view" ON public.message_views FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());

-- source: 0005_chat_encryption_delete_premium.sql
-- End-to-end encryption: conversation keys wrapped per member
CREATE TABLE IF NOT EXISTS public.conversation_keys (
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  wrapped_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  wrapped_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (conversation_id, user_id, wrapped_by)
);

-- source: 0005_chat_encryption_delete_premium.sql
GRANT SELECT, INSERT ON public.conversation_keys TO authenticated;

-- source: 0005_chat_encryption_delete_premium.sql
GRANT ALL ON public.conversation_keys TO service_role;

-- source: 0005_chat_encryption_delete_premium.sql
ALTER TABLE public.conversation_keys ENABLE ROW LEVEL SECURITY;

-- source: 0005_chat_encryption_delete_premium.sql
CREATE POLICY "members read keys" ON public.conversation_keys FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.conversation_members cm WHERE cm.conversation_id = conversation_keys.conversation_id AND cm.user_id = auth.uid()));

-- source: 0005_chat_encryption_delete_premium.sql
CREATE POLICY "members insert keys" ON public.conversation_keys FOR INSERT TO authenticated WITH CHECK (EXISTS (SELECT 1 FROM public.conversation_members cm WHERE cm.conversation_id = conversation_keys.conversation_id AND cm.user_id = auth.uid()));

-- source: 0005_chat_encryption_delete_premium.sql
-- Premium access (service-managed; users cannot self-grant)
CREATE TABLE IF NOT EXISTS public.premium_access (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  premium_until timestamptz NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- source: 0005_chat_encryption_delete_premium.sql
GRANT SELECT ON public.premium_access TO authenticated;

-- source: 0005_chat_encryption_delete_premium.sql
GRANT ALL ON public.premium_access TO service_role;

-- source: 0005_chat_encryption_delete_premium.sql
ALTER TABLE public.premium_access ENABLE ROW LEVEL SECURITY;

-- source: 0005_chat_encryption_delete_premium.sql
CREATE POLICY "premium status readable" ON public.premium_access FOR SELECT TO authenticated USING (true);

-- source: 0005_chat_encryption_delete_premium.sql
-- Manual payment submissions
CREATE TABLE IF NOT EXISTS public.payment_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  screenshot_path text NOT NULL,
  note text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  reviewed_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- source: 0005_chat_encryption_delete_premium.sql
GRANT SELECT, INSERT ON public.payment_requests TO authenticated;

-- source: 0005_chat_encryption_delete_premium.sql
GRANT ALL ON public.payment_requests TO service_role;

-- source: 0005_chat_encryption_delete_premium.sql
ALTER TABLE public.payment_requests ENABLE ROW LEVEL SECURITY;

-- source: 0005_chat_encryption_delete_premium.sql
CREATE POLICY "own or staff read requests" ON public.payment_requests FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.is_staff(auth.uid()));

-- source: 0005_chat_encryption_delete_premium.sql
CREATE POLICY "create own request" ON public.payment_requests FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());

-- source: 0005_chat_encryption_delete_premium.sql
ALTER TABLE public.site_settings ADD COLUMN IF NOT EXISTS payment_info text NOT NULL DEFAULT '';

-- source: 0005_chat_encryption_delete_premium.sql
-- Allow senders to mark their own message deleted-for-everyone and members to mute
CREATE POLICY "sender updates own messages" ON public.messages FOR UPDATE TO authenticated USING (sender_id = auth.uid()) WITH CHECK (sender_id = auth.uid());

-- source: 0005_chat_encryption_delete_premium.sql
CREATE POLICY "member updates own membership" ON public.conversation_members FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- source: 0006_payments_storage_policies.sql
CREATE POLICY "payments upload own folder" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'payments' AND (storage.foldername(name))[1] = auth.uid()::text);

-- source: 0006_payments_storage_policies.sql
CREATE POLICY "payments read own or staff" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'payments' AND ((storage.foldername(name))[1] = auth.uid()::text OR public.is_staff(auth.uid())));

-- source: 0007_credits_referrals_notifications.sql
-- ============ Credits, referrals, notifications, one-view enforcement ============

CREATE TABLE IF NOT EXISTS public.credit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  amount integer NOT NULL,
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- source: 0007_credits_referrals_notifications.sql
GRANT SELECT, INSERT ON public.credit_events TO authenticated;

-- source: 0007_credits_referrals_notifications.sql
GRANT ALL ON public.credit_events TO service_role;

-- source: 0007_credits_referrals_notifications.sql
ALTER TABLE public.credit_events ENABLE ROW LEVEL SECURITY;

-- source: 0007_credits_referrals_notifications.sql
CREATE POLICY "read own credits" ON public.credit_events FOR SELECT TO authenticated USING (user_id = auth.uid());

-- source: 0007_credits_referrals_notifications.sql
CREATE POLICY "insert own credits" ON public.credit_events FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());

-- source: 0007_credits_referrals_notifications.sql
-- one-time tasks can only ever be awarded once per user
CREATE UNIQUE INDEX IF NOT EXISTS credit_events_once_idx ON public.credit_events (user_id, reason)
  WHERE reason IN ('signup','first_post','first_reel','first_video','first_listing','first_pic');
