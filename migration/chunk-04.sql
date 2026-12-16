-- SA Connect migration chunk 4 of 7
-- Target: new Supabase project vrguzimexivngemtffxe (fresh DB)
-- Run chunks in order in Supabase SQL Editor. Do not skip.

-- source: 0007_credits_referrals_notifications.sql
CREATE TABLE IF NOT EXISTS public.credit_progress (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  messages_sent integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- source: 0007_credits_referrals_notifications.sql
GRANT SELECT ON public.credit_progress TO authenticated;

-- source: 0007_credits_referrals_notifications.sql
GRANT ALL ON public.credit_progress TO service_role;

-- source: 0007_credits_referrals_notifications.sql
ALTER TABLE public.credit_progress ENABLE ROW LEVEL SECURITY;

-- source: 0007_credits_referrals_notifications.sql
CREATE POLICY "read own progress" ON public.credit_progress FOR SELECT TO authenticated USING (user_id = auth.uid());

-- source: 0007_credits_referrals_notifications.sql
CREATE TABLE IF NOT EXISTS public.referrals (
  referrer_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  referred_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- source: 0007_credits_referrals_notifications.sql
GRANT SELECT ON public.referrals TO authenticated;

-- source: 0007_credits_referrals_notifications.sql
GRANT ALL ON public.referrals TO service_role;

-- source: 0007_credits_referrals_notifications.sql
ALTER TABLE public.referrals ENABLE ROW LEVEL SECURITY;

-- source: 0007_credits_referrals_notifications.sql
CREATE POLICY "read own referrals" ON public.referrals FOR SELECT TO authenticated
  USING (referrer_id = auth.uid() OR referred_id = auth.uid());

-- source: 0007_credits_referrals_notifications.sql
-- Unique referral code on every profile
ALTER TABLE public.profiles ADD COLUMN referral_code text;

-- source: 0007_credits_referrals_notifications.sql
CREATE UNIQUE INDEX IF NOT EXISTS profiles_referral_code_idx ON public.profiles(referral_code) WHERE referral_code IS NOT NULL;

-- source: 0007_credits_referrals_notifications.sql
CREATE OR REPLACE FUNCTION public.assign_referral_code()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.referral_code IS NULL OR NEW.referral_code = '' THEN
    NEW.referral_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  END IF;
  RETURN NEW;
END $$;

-- source: 0007_credits_referrals_notifications.sql
CREATE TRIGGER profiles_assign_referral_code BEFORE INSERT ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.assign_referral_code();

-- source: 0007_credits_referrals_notifications.sql
-- Backfill codes for existing profiles (part of the additive column change)
UPDATE public.profiles
  SET referral_code = upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))
  WHERE referral_code IS NULL;

-- source: 0007_credits_referrals_notifications.sql
-- Public check so the signup form can show who a referral code belongs to
CREATE OR REPLACE FUNCTION public.referral_preview(p_code text)
RETURNS TABLE (display_name text, username text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.display_name, p.username FROM public.profiles p
  WHERE p.referral_code = upper(btrim(p_code))
  LIMIT 1;
$$;

-- source: 0007_credits_referrals_notifications.sql
REVOKE EXECUTE ON FUNCTION public.referral_preview(text) FROM PUBLIC;

-- source: 0007_credits_referrals_notifications.sql
GRANT EXECUTE ON FUNCTION public.referral_preview(text) TO anon, authenticated;

-- source: 0007_credits_referrals_notifications.sql
-- ============ Credit award triggers ============

CREATE OR REPLACE FUNCTION public.award_message_credits()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE cnt integer;
BEGIN
  INSERT INTO public.credit_progress (user_id, messages_sent) VALUES (NEW.sender_id, 1)
    ON CONFLICT (user_id) DO UPDATE
      SET messages_sent = public.credit_progress.messages_sent + 1, updated_at = now()
    RETURNING messages_sent INTO cnt;
  IF cnt % 10 = 0 THEN
    INSERT INTO public.credit_events (user_id, amount, reason) VALUES (NEW.sender_id, 10, 'messages_10');
  END IF;
  RETURN NULL;
END $$;

-- source: 0007_credits_referrals_notifications.sql
CREATE TRIGGER messages_award_credits AFTER INSERT ON public.messages
  FOR EACH ROW EXECUTE FUNCTION public.award_message_credits();

-- source: 0007_credits_referrals_notifications.sql
CREATE OR REPLACE FUNCTION public.award_content_credits()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE owner uuid; cnt bigint; reason text; amount integer; col text;
BEGIN
  IF TG_TABLE_NAME = 'posts' THEN owner := NEW.author_id; reason := 'first_post'; amount := 20; col := 'author_id';
  ELSIF TG_TABLE_NAME = 'reels' THEN owner := NEW.author_id; reason := 'first_reel'; amount := 20; col := 'author_id';
  ELSIF TG_TABLE_NAME = 'videos' THEN owner := NEW.channel_id; reason := 'first_video'; amount := 20; col := 'channel_id';
  ELSIF TG_TABLE_NAME = 'marketplace_listings' THEN owner := NEW.seller_id; reason := 'first_listing'; amount := 20; col := 'seller_id';
  ELSE RETURN NULL;
  END IF;
  EXECUTE format('SELECT count(*) FROM public.%I WHERE %I = $1', TG_TABLE_NAME, col) INTO cnt USING owner;
  IF cnt = 1 THEN
    INSERT INTO public.credit_events (user_id, amount, reason) VALUES (owner, amount, reason) ON CONFLICT DO NOTHING;
  END IF;
  RETURN NULL;
END $$;

-- source: 0007_credits_referrals_notifications.sql
CREATE TRIGGER posts_award_credits AFTER INSERT ON public.posts FOR EACH ROW EXECUTE FUNCTION public.award_content_credits();

-- source: 0007_credits_referrals_notifications.sql
CREATE TRIGGER reels_award_credits AFTER INSERT ON public.reels FOR EACH ROW EXECUTE FUNCTION public.award_content_credits();

-- source: 0007_credits_referrals_notifications.sql
CREATE TRIGGER videos_award_credits AFTER INSERT ON public.videos FOR EACH ROW EXECUTE FUNCTION public.award_content_credits();

-- source: 0007_credits_referrals_notifications.sql
CREATE TRIGGER listings_award_credits AFTER INSERT ON public.marketplace_listings FOR EACH ROW EXECUTE FUNCTION public.award_content_credits();

-- source: 0007_credits_referrals_notifications.sql
CREATE OR REPLACE FUNCTION public.award_pic_credit()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.avatar_url IS NOT NULL AND (OLD.avatar_url IS NULL OR OLD.avatar_url = '') THEN
    INSERT INTO public.credit_events (user_id, amount, reason) VALUES (NEW.id, 10, 'first_pic') ON CONFLICT DO NOTHING;
  END IF;
  RETURN NULL;
END $$;

-- source: 0007_credits_referrals_notifications.sql
CREATE TRIGGER profiles_pic_credit AFTER UPDATE OF avatar_url ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.award_pic_credit();

-- source: 0007_credits_referrals_notifications.sql
CREATE OR REPLACE FUNCTION public.award_signup_credits()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE code text; ref_id uuid;
BEGIN
  INSERT INTO public.credit_events (user_id, amount, reason) VALUES (NEW.id, 50, 'signup') ON CONFLICT DO NOTHING;
  IF NEW.raw_user_meta_data ? 'referral_code' THEN
    code := upper(btrim(NEW.raw_user_meta_data->>'referral_code'));
    IF code <> '' THEN
      SELECT id INTO ref_id FROM public.profiles WHERE referral_code = code AND id <> NEW.id LIMIT 1;
      IF ref_id IS NOT NULL THEN
        INSERT INTO public.referrals (referrer_id, referred_id) VALUES (ref_id, NEW.id) ON CONFLICT (referred_id) DO NOTHING;
        INSERT INTO public.credit_events (user_id, amount, reason) VALUES (ref_id, 10, 'referral:' || NEW.id::text);
      END IF;
    END IF;
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RETURN NEW; -- signup must never fail because of credits
END $$;

-- source: 0007_credits_referrals_notifications.sql
CREATE TRIGGER z_award_signup_credits AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.award_signup_credits();

-- source: 0007_credits_referrals_notifications.sql
-- ============ User notifications ============

CREATE TABLE IF NOT EXISTS public.user_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL,
  body text NOT NULL DEFAULT '',
  kind text NOT NULL DEFAULT 'info',
  read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- source: 0007_credits_referrals_notifications.sql
GRANT SELECT, UPDATE ON public.user_notifications TO authenticated;

-- source: 0007_credits_referrals_notifications.sql
GRANT ALL ON public.user_notifications TO service_role;

-- source: 0007_credits_referrals_notifications.sql
ALTER TABLE public.user_notifications ENABLE ROW LEVEL SECURITY;

-- source: 0007_credits_referrals_notifications.sql
CREATE POLICY "read own notifications" ON public.user_notifications FOR SELECT TO authenticated USING (user_id = auth.uid());

-- source: 0007_credits_referrals_notifications.sql
CREATE POLICY "mark own notifications read" ON public.user_notifications FOR UPDATE TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- source: 0007_credits_referrals_notifications.sql
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.user_notifications;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- source: 0007_credits_referrals_notifications.sql
-- ============ One-view: server-side enforcement ============
-- A viewed one-view message disappears for everyone except its sender and
-- premium members (premium keeps every message until they delete it).

DROP POLICY "read member messages" ON public.messages;

-- source: 0007_credits_referrals_notifications.sql
CREATE POLICY "read member messages" ON public.messages FOR SELECT TO authenticated
USING (
  is_conversation_member(conversation_id, auth.uid())
  AND (
    sender_id = auth.uid()
    OR NOT one_view
    OR EXISTS (SELECT 1 FROM public.premium_access p WHERE p.user_id = auth.uid() AND p.premium_until > now())
    OR NOT EXISTS (
      SELECT 1 FROM public.message_views v
      WHERE v.message_id = messages.id AND v.user_id = auth.uid()
    )
  )
);

-- source: 0008_apply_project_migrations.sql
SELECT 1;

-- source: 0009_fix_membership_policy_recursion.sql
DROP POLICY "read memberships" ON public.conversation_members;

-- source: 0009_fix_membership_policy_recursion.sql
CREATE POLICY "read memberships" ON public.conversation_members FOR SELECT TO authenticated
  USING (public.is_conversation_member(conversation_id, auth.uid()));

-- source: 0010_creator_reads_own_conversation.sql
DROP POLICY "members read conversations" ON public.conversations;

-- source: 0010_creator_reads_own_conversation.sql
CREATE POLICY "members read conversations" ON public.conversations FOR SELECT TO authenticated
  USING (
    created_by = auth.uid()
    OR EXISTS (SELECT 1 FROM public.conversation_members cm WHERE cm.conversation_id = conversations.id AND cm.user_id = auth.uid())
  );

-- source: 0011_fix_messages_policy_recursion.sql
CREATE OR REPLACE FUNCTION public.is_message_author(p_message uuid, p_user uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.messages WHERE id = p_message AND sender_id = p_user)
$$;

-- source: 0011_fix_messages_policy_recursion.sql
REVOKE ALL ON FUNCTION public.is_message_author(uuid, uuid) FROM PUBLIC, anon;

-- source: 0011_fix_messages_policy_recursion.sql
GRANT EXECUTE ON FUNCTION public.is_message_author(uuid, uuid) TO authenticated;

-- source: 0011_fix_messages_policy_recursion.sql
DROP POLICY "own or author reads views" ON public.message_views;

-- source: 0011_fix_messages_policy_recursion.sql
CREATE POLICY "own or author reads views" ON public.message_views FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_message_author(message_views.message_id, auth.uid()));

-- source: 0011_fix_messages_policy_recursion.sql
CREATE POLICY "author updates own key wrap" ON public.conversation_keys FOR UPDATE TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- source: 0012_key_wrap_update_wrapped_by.sql
DROP POLICY "author updates own key wrap" ON public.conversation_keys;

-- source: 0012_key_wrap_update_wrapped_by.sql
CREATE POLICY "author updates own key wrap" ON public.conversation_keys FOR UPDATE TO authenticated
  USING (user_id = auth.uid() OR wrapped_by = auth.uid())
  WITH CHECK (user_id = auth.uid() OR wrapped_by = auth.uid());

-- source: 0012_key_wrap_update_wrapped_by.sql
DELETE FROM public.messages WHERE body = 'plain realtime probe';

-- source: 0012_key_wrap_update_wrapped_by.sql
DELETE FROM public.messages WHERE body = 'hello';

-- source: 0013_chat_presence_safety_and_clear.sql
ALTER TABLE public.profiles ADD COLUMN last_seen_at timestamptz;

-- source: 0013_chat_presence_safety_and_clear.sql
CREATE FUNCTION public.touch_last_seen() RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$ UPDATE public.profiles SET last_seen_at=now() WHERE id=auth.uid() AND public.account_can_write(); $$;

-- source: 0013_chat_presence_safety_and_clear.sql
REVOKE ALL ON FUNCTION public.touch_last_seen() FROM PUBLIC;

-- source: 0013_chat_presence_safety_and_clear.sql
GRANT EXECUTE ON FUNCTION public.touch_last_seen() TO authenticated;

-- source: 0013_chat_presence_safety_and_clear.sql
CREATE TABLE IF NOT EXISTS public.user_blocks (blocker_id uuid NOT NULL REFERENCES public.profiles(id), blocked_id uuid NOT NULL REFERENCES public.profiles(id), created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(blocker_id,blocked_id), CHECK(blocker_id<>blocked_id));

-- source: 0013_chat_presence_safety_and_clear.sql
GRANT SELECT,INSERT,DELETE ON public.user_blocks TO authenticated;

-- source: 0013_chat_presence_safety_and_clear.sql
GRANT ALL ON public.user_blocks TO service_role;

-- source: 0013_chat_presence_safety_and_clear.sql
ALTER TABLE public.user_blocks ENABLE ROW LEVEL SECURITY;

-- source: 0013_chat_presence_safety_and_clear.sql
CREATE POLICY read_own_blocks ON public.user_blocks FOR SELECT TO authenticated USING (blocker_id=auth.uid() AND public.account_can_read());

-- source: 0013_chat_presence_safety_and_clear.sql
CREATE POLICY create_own_blocks ON public.user_blocks FOR INSERT TO authenticated WITH CHECK(blocker_id=auth.uid() AND public.account_can_write());

-- source: 0013_chat_presence_safety_and_clear.sql
CREATE POLICY remove_own_blocks ON public.user_blocks FOR DELETE TO authenticated USING(blocker_id=auth.uid() AND public.account_can_write());

-- source: 0013_chat_presence_safety_and_clear.sql
CREATE FUNCTION public.chat_is_blocked(p_conversation uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT EXISTS(SELECT 1 FROM public.conversations c JOIN public.conversation_members m ON m.conversation_id=c.id JOIN public.user_blocks b ON ((b.blocker_id=auth.uid() AND b.blocked_id=m.user_id) OR (b.blocked_id=auth.uid() AND b.blocker_id=m.user_id)) WHERE c.id=p_conversation AND c.type='dm' AND public.is_conversation_member(c.id,auth.uid())); $$;

-- source: 0013_chat_presence_safety_and_clear.sql
REVOKE ALL ON FUNCTION public.chat_is_blocked(uuid) FROM PUBLIC;

-- source: 0013_chat_presence_safety_and_clear.sql
GRANT EXECUTE ON FUNCTION public.chat_is_blocked(uuid) TO authenticated;

-- source: 0013_chat_presence_safety_and_clear.sql
CREATE POLICY block_direct_messages ON public.messages AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK(NOT public.chat_is_blocked(conversation_id));

-- source: 0013_chat_presence_safety_and_clear.sql
CREATE TABLE IF NOT EXISTS public.chat_clears (conversation_id uuid NOT NULL REFERENCES public.conversations(id),user_id uuid NOT NULL REFERENCES public.profiles(id),cleared_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(conversation_id,user_id));

-- source: 0013_chat_presence_safety_and_clear.sql
GRANT SELECT ON public.chat_clears TO authenticated;

-- source: 0013_chat_presence_safety_and_clear.sql
GRANT ALL ON public.chat_clears TO service_role;

-- source: 0013_chat_presence_safety_and_clear.sql
ALTER TABLE public.chat_clears ENABLE ROW LEVEL SECURITY;

-- source: 0013_chat_presence_safety_and_clear.sql
CREATE POLICY read_own_clear ON public.chat_clears FOR SELECT TO authenticated USING(user_id=auth.uid() AND public.account_can_read());

-- source: 0013_chat_presence_safety_and_clear.sql
CREATE FUNCTION public.clear_chat(p_conversation uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN IF auth.uid() IS NULL OR NOT public.account_can_write() OR NOT public.is_conversation_member(p_conversation,auth.uid()) THEN RAISE EXCEPTION 'Not allowed'; END IF; INSERT INTO public.chat_clears(conversation_id,user_id,cleared_at) VALUES(p_conversation,auth.uid(),now()) ON CONFLICT(conversation_id,user_id) DO UPDATE SET cleared_at=excluded.cleared_at; END; $$;

-- source: 0013_chat_presence_safety_and_clear.sql
REVOKE ALL ON FUNCTION public.clear_chat(uuid) FROM PUBLIC;

-- source: 0013_chat_presence_safety_and_clear.sql
GRANT EXECUTE ON FUNCTION public.clear_chat(uuid) TO authenticated;

-- source: 0013_chat_presence_safety_and_clear.sql
CREATE POLICY cleared_history ON public.messages AS RESTRICTIVE FOR SELECT TO authenticated USING(NOT EXISTS(SELECT 1 FROM public.chat_clears c WHERE c.conversation_id=messages.conversation_id AND c.user_id=auth.uid() AND messages.created_at<=c.cleared_at));

-- source: 0013_chat_presence_safety_and_clear.sql
CREATE TABLE IF NOT EXISTS public.user_reports (id uuid PRIMARY KEY DEFAULT gen_random_uuid(),reporter_id uuid NOT NULL REFERENCES public.profiles(id),reported_id uuid NOT NULL REFERENCES public.profiles(id),conversation_id uuid NOT NULL REFERENCES public.conversations(id),reason text NOT NULL CHECK(length(trim(reason)) BETWEEN 3 AND 2000),created_at timestamptz NOT NULL DEFAULT now(),CHECK(reporter_id<>reported_id));
