-- SA Connect migration chunk 6 of 7
-- Target: new Supabase project vrguzimexivngemtffxe (fresh DB)
-- Run chunks in order in Supabase SQL Editor. Do not skip.

-- source: 0026_chat_delete_contacts_privacy.sql
GRANT SELECT, INSERT, DELETE ON public.contacts TO authenticated;

-- source: 0026_chat_delete_contacts_privacy.sql
GRANT ALL ON public.contacts TO service_role;

-- source: 0026_chat_delete_contacts_privacy.sql
ALTER TABLE public.contacts ENABLE ROW LEVEL SECURITY;

-- source: 0026_chat_delete_contacts_privacy.sql
CREATE POLICY contacts_owner_select ON public.contacts FOR SELECT TO authenticated USING (owner_id = auth.uid());

-- source: 0026_chat_delete_contacts_privacy.sql
CREATE POLICY contacts_owner_insert ON public.contacts FOR INSERT TO authenticated WITH CHECK (owner_id = auth.uid());

-- source: 0026_chat_delete_contacts_privacy.sql
CREATE POLICY contacts_owner_delete ON public.contacts FOR DELETE TO authenticated USING (owner_id = auth.uid());

-- source: 0026_chat_delete_contacts_privacy.sql
-- 3) Contact matching now also saves matches as the caller's contacts
CREATE OR REPLACE FUNCTION public.match_contacts(emails text[])
RETURNS TABLE(id uuid, display_name text, username text, matched_email text)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  INSERT INTO public.contacts (owner_id, contact_id)
  SELECT auth.uid(), p.id
  FROM public.profiles p
  JOIN auth.users u ON u.id = p.id
  JOIN public.contact_discovery d ON d.user_id = p.id AND d.enabled
  WHERE auth.uid() IS NOT NULL
    AND u.email_confirmed_at IS NOT NULL
    AND lower(u.email) = ANY(emails[1:200])
    AND p.id <> auth.uid()
    AND NOT EXISTS (SELECT 1 FROM public.account_controls a WHERE a.user_id = p.id AND a.status IN ('banned','deleted','suspended'))
  ON CONFLICT (owner_id, contact_id) DO NOTHING;

  RETURN QUERY
  SELECT p.id, p.display_name, p.username, lower(u.email)
  FROM public.profiles p
  JOIN auth.users u ON u.id = p.id
  JOIN public.contact_discovery d ON d.user_id = p.id AND d.enabled
  WHERE auth.uid() IS NOT NULL
    AND public.account_can_read()
    AND u.email_confirmed_at IS NOT NULL
    AND lower(u.email) = ANY(emails[1:200])
    AND NOT EXISTS (SELECT 1 FROM public.account_controls a WHERE a.user_id = p.id AND a.status IN ('banned','deleted','suspended'));
END $function$;

-- source: 0026_chat_delete_contacts_privacy.sql
-- 4) Privacy: chat discovery shows ONLY my contacts, people I already share a
-- conversation with, and members who joined through my referral link
CREATE OR REPLACE FUNCTION public.discover_members(p_search text DEFAULT ''::text)
RETURNS SETOF profiles
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT p.* FROM public.profiles p
  WHERE auth.uid() IS NOT NULL AND public.account_can_read() AND p.id <> auth.uid()
    AND NOT EXISTS (SELECT 1 FROM public.account_controls c WHERE c.user_id = p.id AND c.status IN ('banned','deleted','suspended'))
    AND NOT EXISTS (SELECT 1 FROM public.user_blocks b WHERE (b.blocker_id = auth.uid() AND b.blocked_id = p.id) OR (b.blocked_id = auth.uid() AND b.blocker_id = p.id))
    AND (
      EXISTS (SELECT 1 FROM public.contacts c WHERE c.owner_id = auth.uid() AND c.contact_id = p.id)
      OR EXISTS (SELECT 1 FROM public.conversation_members a JOIN public.conversation_members b ON a.conversation_id = b.conversation_id WHERE a.user_id = auth.uid() AND b.user_id = p.id)
      OR EXISTS (SELECT 1 FROM public.referrals r WHERE (r.referrer_id = auth.uid() AND r.referred_id = p.id) OR (r.referred_id = auth.uid() AND r.referrer_id = p.id))
    )
    AND (coalesce(btrim(p_search),'') = '' OR p.username ILIKE '%' || btrim(p_search) || '%' OR p.display_name ILIKE '%' || btrim(p_search) || '%')
  ORDER BY p.last_seen_at DESC NULLS LAST, p.created_at DESC
  LIMIT 30
$function$;

-- source: 0027_contacts_profile_visibility.sql
CREATE OR REPLACE FUNCTION public.can_view_profile(p uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT auth.uid() IS NOT NULL AND (
    p = auth.uid()
    OR public.is_staff(auth.uid())
    OR EXISTS (SELECT 1 FROM public.follows f WHERE (f.follower_id = auth.uid() AND f.following_id = p) OR (f.following_id = auth.uid() AND f.follower_id = p))
    OR EXISTS (SELECT 1 FROM public.conversation_members a JOIN public.conversation_members b ON a.conversation_id = b.conversation_id WHERE a.user_id = auth.uid() AND b.user_id = p)
    OR EXISTS (SELECT 1 FROM public.contacts c WHERE (c.owner_id = auth.uid() AND c.contact_id = p) OR (c.contact_id = auth.uid() AND c.owner_id = p))
    OR EXISTS (SELECT 1 FROM public.posts WHERE author_id = p)
    OR EXISTS (SELECT 1 FROM public.reels WHERE author_id = p)
    OR EXISTS (SELECT 1 FROM public.videos WHERE channel_id = p)
    OR EXISTS (SELECT 1 FROM public.stories WHERE author_id = p AND expires_at > now())
    OR EXISTS (SELECT 1 FROM public.comments WHERE author_id = p)
    OR EXISTS (SELECT 1 FROM public.reel_comments WHERE author_id = p)
    OR EXISTS (SELECT 1 FROM public.marketplace_listings WHERE seller_id = p)
  ) $function$;

-- source: 0029_import_chain_apply.sql
COMMENT ON TABLE public.profiles IS 'SA Connect user profiles (rebuilt base schema applied ahead of the imported drizzle migration chain).';

-- source: 0030_storage_upload_own_folder.sql
CREATE POLICY "upload own folder files" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id IN ('avatars','media') AND (storage.foldername(name))[1] = auth.uid()::text);

-- source: 0030_storage_upload_own_folder.sql
CREATE POLICY "update own folder files" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id IN ('avatars','media') AND (storage.foldername(name))[1] = auth.uid()::text)
  WITH CHECK (bucket_id IN ('avatars','media') AND (storage.foldername(name))[1] = auth.uid()::text);

-- source: 0030_storage_upload_own_folder.sql
CREATE POLICY "delete own folder files" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id IN ('avatars','media') AND (storage.foldername(name))[1] = auth.uid()::text);

-- source: 0031_payment_settings_and_premium_contact.sql
ALTER TABLE public.site_settings ADD COLUMN IF NOT EXISTS payments_enabled boolean NOT NULL DEFAULT true;

-- source: 0031_payment_settings_and_premium_contact.sql
COMMENT ON COLUMN public.site_settings.payments_enabled IS 'Master switch for the subscription purchase page, controlled from the admin panel.';

-- source: 0031_payment_settings_and_premium_contact.sql
-- Premium members may see a member's email and verified phone number.
CREATE OR REPLACE FUNCTION public.get_premium_contact(p_user uuid)
RETURNS TABLE(email text, phone text, display_name text, username text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT u.email,
    (SELECT pv.phone FROM public.phone_verifications pv WHERE pv.user_id = p_user AND pv.verified_at IS NOT NULL ORDER BY pv.updated_at DESC LIMIT 1),
    p.display_name, p.username
  FROM public.profiles p
  JOIN auth.users u ON u.id = p.id
  WHERE p.id = p_user
    AND auth.uid() IS NOT NULL
    AND (
      p_user = auth.uid()
      OR public.is_staff(auth.uid())
      OR EXISTS (SELECT 1 FROM public.premium_access pa WHERE pa.user_id = auth.uid() AND pa.premium_until > now())
    )
$$;

-- source: 0031_payment_settings_and_premium_contact.sql
REVOKE ALL ON FUNCTION public.get_premium_contact(uuid) FROM PUBLIC, anon;

-- source: 0031_payment_settings_and_premium_contact.sql
GRANT EXECUTE ON FUNCTION public.get_premium_contact(uuid) TO authenticated;

-- source: 0032_chat_discovery_and_time_limited_edits.sql
CREATE OR REPLACE FUNCTION public.discover_members(p_search text DEFAULT '') RETURNS SETOF public.profiles LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
SELECT p.* FROM public.profiles p WHERE auth.uid() IS NOT NULL AND public.account_can_read() AND p.id <> auth.uid()
AND NOT EXISTS (SELECT 1 FROM public.account_controls c WHERE c.user_id=p.id AND c.status IN ('banned','deleted','suspended'))
AND NOT EXISTS (SELECT 1 FROM public.user_blocks b WHERE (b.blocker_id=auth.uid() AND b.blocked_id=p.id) OR (b.blocked_id=auth.uid() AND b.blocker_id=p.id))
AND (coalesce(btrim(p_search),'')='' OR p.username ILIKE '%'||btrim(p_search)||'%' OR p.display_name ILIKE '%'||btrim(p_search)||'%') ORDER BY p.last_seen_at DESC NULLS LAST,p.created_at DESC LIMIT 100;
$$;

-- source: 0032_chat_discovery_and_time_limited_edits.sql
REVOKE ALL ON FUNCTION public.discover_members(text) FROM PUBLIC,anon;

-- source: 0032_chat_discovery_and_time_limited_edits.sql
GRANT EXECUTE ON FUNCTION public.discover_members(text) TO authenticated;

-- source: 0032_chat_discovery_and_time_limited_edits.sql
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS edited_at timestamptz;

-- source: 0032_chat_discovery_and_time_limited_edits.sql
CREATE TABLE IF NOT EXISTS public.message_edit_history (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), message_id uuid NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE, body text NOT NULL, edited_at timestamptz NOT NULL DEFAULT now());

-- source: 0032_chat_discovery_and_time_limited_edits.sql
GRANT SELECT ON public.message_edit_history TO authenticated;

-- source: 0032_chat_discovery_and_time_limited_edits.sql
GRANT ALL ON public.message_edit_history TO service_role;

-- source: 0032_chat_discovery_and_time_limited_edits.sql
ALTER TABLE public.message_edit_history ENABLE ROW LEVEL SECURITY;

-- source: 0032_chat_discovery_and_time_limited_edits.sql
CREATE POLICY premium_member_history ON public.message_edit_history FOR SELECT TO authenticated USING (public.account_can_read() AND EXISTS (SELECT 1 FROM public.messages m WHERE m.id=message_id AND public.is_conversation_member(m.conversation_id,auth.uid())) AND EXISTS (SELECT 1 FROM public.premium_access p WHERE p.user_id=auth.uid() AND p.premium_until>now()));

-- source: 0032_chat_discovery_and_time_limited_edits.sql
CREATE TABLE IF NOT EXISTS public.message_key_copies (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), message_id uuid NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE, wrapped_by uuid NOT NULL, body text NOT NULL, version_at timestamptz);

-- source: 0032_chat_discovery_and_time_limited_edits.sql
GRANT SELECT,INSERT ON public.message_key_copies TO authenticated;

-- source: 0032_chat_discovery_and_time_limited_edits.sql
GRANT ALL ON public.message_key_copies TO service_role;

-- source: 0032_chat_discovery_and_time_limited_edits.sql
ALTER TABLE public.message_key_copies ENABLE ROW LEVEL SECURITY;

-- source: 0032_chat_discovery_and_time_limited_edits.sql
CREATE POLICY member_read_key_copies ON public.message_key_copies FOR SELECT TO authenticated USING (public.account_can_read() AND EXISTS (SELECT 1 FROM public.messages m WHERE m.id=message_id AND public.is_conversation_member(m.conversation_id,auth.uid()) AND m.edited_at IS NOT DISTINCT FROM version_at));

-- source: 0032_chat_discovery_and_time_limited_edits.sql
CREATE POLICY member_add_key_copies ON public.message_key_copies FOR INSERT TO authenticated WITH CHECK (wrapped_by=auth.uid() AND body LIKE 'enc:%' AND public.account_can_write() AND EXISTS (SELECT 1 FROM public.messages m WHERE m.id=message_id AND public.is_conversation_member(m.conversation_id,auth.uid()) AND m.edited_at IS NOT DISTINCT FROM version_at));

-- source: 0032_chat_discovery_and_time_limited_edits.sql
REVOKE UPDATE ON public.messages FROM authenticated;

-- source: 0032_chat_discovery_and_time_limited_edits.sql
GRANT UPDATE(deleted_for_everyone) ON public.messages TO authenticated;

-- source: 0032_chat_discovery_and_time_limited_edits.sql
DROP POLICY IF EXISTS "members update message bodies" ON public.messages;

-- source: 0032_chat_discovery_and_time_limited_edits.sql
DROP POLICY IF EXISTS "sender updates own messages" ON public.messages;

-- source: 0032_chat_discovery_and_time_limited_edits.sql
CREATE POLICY sender_delete_note ON public.messages FOR UPDATE TO authenticated USING(sender_id=auth.uid()) WITH CHECK(sender_id=auth.uid());

-- source: 0032_chat_discovery_and_time_limited_edits.sql
CREATE OR REPLACE FUNCTION public.edit_own_text_message(p_message uuid,p_body text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE m public.messages;
BEGIN
IF auth.uid() IS NULL OR NOT public.account_can_write() THEN RAISE EXCEPTION 'This account cannot edit messages'; END IF;
SELECT * INTO m FROM public.messages WHERE id=p_message FOR UPDATE;
IF NOT FOUND OR m.sender_id<>auth.uid() OR NOT public.is_conversation_member(m.conversation_id,auth.uid()) THEN RAISE EXCEPTION 'Only the sender can edit this message'; END IF;
IF m.kind<>'text' OR m.one_view OR m.deleted_for_everyone OR public.chat_is_blocked(m.conversation_id) THEN RAISE EXCEPTION 'This message cannot be edited'; END IF;
IF now() >= m.created_at + interval '15 minutes' THEN RAISE EXCEPTION 'Messages can only be edited within 15 minutes of sending'; END IF;
IF p_body IS NULL OR p_body NOT LIKE 'enc:%' OR length(p_body)>60000 OR length(p_body)<24 THEN RAISE EXCEPTION 'Invalid encrypted message'; END IF;
INSERT INTO public.message_edit_history(message_id,body) VALUES(m.id,m.body);
DELETE FROM public.message_key_copies WHERE message_id=m.id;
UPDATE public.messages SET body=p_body,edited_at=now() WHERE id=m.id;
END $$;

-- source: 0032_chat_discovery_and_time_limited_edits.sql
REVOKE ALL ON FUNCTION public.edit_own_text_message(uuid,text) FROM PUBLIC,anon;

-- source: 0032_chat_discovery_and_time_limited_edits.sql
GRANT EXECUTE ON FUNCTION public.edit_own_text_message(uuid,text) TO authenticated;

-- source: 0033_user_visibility_preferences.sql
CREATE TABLE IF NOT EXISTS public.user_privacy(user_id uuid PRIMARY KEY REFERENCES public.profiles(id),show_last_seen boolean NOT NULL DEFAULT true,show_contact_details boolean NOT NULL DEFAULT true);

-- source: 0033_user_visibility_preferences.sql
GRANT SELECT,INSERT,UPDATE ON public.user_privacy TO authenticated;

-- source: 0033_user_visibility_preferences.sql
GRANT ALL ON public.user_privacy TO service_role;

-- source: 0033_user_visibility_preferences.sql
ALTER TABLE public.user_privacy ENABLE ROW LEVEL SECURITY;

-- source: 0033_user_visibility_preferences.sql
CREATE POLICY own_privacy ON public.user_privacy FOR ALL TO authenticated USING(user_id=auth.uid() AND public.account_can_read()) WITH CHECK(user_id=auth.uid() AND public.account_can_write());

-- source: 0033_user_visibility_preferences.sql
CREATE OR REPLACE FUNCTION public.touch_last_seen() RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$ UPDATE public.profiles SET last_seen_at=now() WHERE id=auth.uid() AND public.account_can_write() AND NOT EXISTS(SELECT 1 FROM public.user_privacy WHERE user_id=auth.uid() AND NOT show_last_seen); $$;

-- source: 0033_user_visibility_preferences.sql
CREATE OR REPLACE FUNCTION public.apply_last_seen_privacy() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN IF NOT NEW.show_last_seen THEN UPDATE public.profiles SET last_seen_at=NULL WHERE id=NEW.user_id; END IF; RETURN NEW; END $$;

-- source: 0033_user_visibility_preferences.sql
CREATE TRIGGER privacy_last_seen AFTER INSERT OR UPDATE ON public.user_privacy FOR EACH ROW EXECUTE FUNCTION public.apply_last_seen_privacy();

-- source: 0033_user_visibility_preferences.sql
CREATE OR REPLACE FUNCTION public.get_premium_contact(p_user uuid) RETURNS TABLE(email text,phone text,display_name text,username text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
SELECT u.email,(SELECT pv.phone FROM public.phone_verifications pv WHERE pv.user_id=p_user AND pv.verified_at IS NOT NULL LIMIT 1),p.display_name,p.username FROM public.profiles p JOIN auth.users u ON u.id=p.id WHERE p.id=p_user AND auth.uid() IS NOT NULL AND public.account_can_read() AND public.can_view_profile(p_user) AND NOT EXISTS(SELECT 1 FROM public.user_privacy pr WHERE pr.user_id=p_user AND NOT pr.show_contact_details) AND NOT EXISTS(SELECT 1 FROM public.user_blocks b WHERE (b.blocker_id=auth.uid() AND b.blocked_id=p_user) OR (b.blocked_id=auth.uid() AND b.blocker_id=p_user)) AND (p_user=auth.uid() OR EXISTS(SELECT 1 FROM public.premium_access pa WHERE pa.user_id=auth.uid() AND pa.premium_until>now())); $$;

-- source: 0033_user_visibility_preferences.sql
REVOKE ALL ON FUNCTION public.get_premium_contact(uuid) FROM PUBLIC,anon;

-- source: 0033_user_visibility_preferences.sql
GRANT EXECUTE ON FUNCTION public.get_premium_contact(uuid) TO authenticated;

-- source: 0034_enforce_hidden_last_seen.sql
CREATE OR REPLACE FUNCTION public.enforce_profile_last_seen_privacy() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN IF EXISTS(SELECT 1 FROM public.user_privacy WHERE user_id=NEW.id AND NOT show_last_seen) THEN NEW.last_seen_at=NULL; END IF; RETURN NEW; END $$;

-- source: 0034_enforce_hidden_last_seen.sql
CREATE TRIGGER enforce_hidden_last_seen BEFORE INSERT OR UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.enforce_profile_last_seen_privacy();

-- source: 0035_message_replies.sql
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS reply_to_id uuid REFERENCES public.messages(id) ON DELETE SET NULL;

-- source: 0035_message_replies.sql
CREATE INDEX IF NOT EXISTS messages_reply_to_idx ON public.messages(reply_to_id);

-- source: 0036_realtime_message_views.sql
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.message_views;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- source: 0037_sound_prefs_sync.sql
CREATE TABLE IF NOT EXISTS public.sound_prefs (
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  scope text NOT NULL DEFAULT 'default',
  message_tone text,
  ringtone text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, scope)
);

-- source: 0037_sound_prefs_sync.sql
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sound_prefs TO authenticated;

-- source: 0037_sound_prefs_sync.sql
GRANT ALL ON public.sound_prefs TO service_role;
