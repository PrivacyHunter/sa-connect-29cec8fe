-- SA Connect migration chunk 5 of 7
-- Target: new Supabase project vrguzimexivngemtffxe (fresh DB)
-- Run chunks in order in Supabase SQL Editor. Do not skip.

-- source: 0013_chat_presence_safety_and_clear.sql
GRANT SELECT,INSERT ON public.user_reports TO authenticated;

-- source: 0013_chat_presence_safety_and_clear.sql
GRANT ALL ON public.user_reports TO service_role;

-- source: 0013_chat_presence_safety_and_clear.sql
ALTER TABLE public.user_reports ENABLE ROW LEVEL SECURITY;

-- source: 0013_chat_presence_safety_and_clear.sql
CREATE POLICY report_chat_member ON public.user_reports FOR INSERT TO authenticated WITH CHECK(reporter_id=auth.uid() AND public.account_can_write() AND public.is_conversation_member(conversation_id,auth.uid()) AND public.is_conversation_member(conversation_id,reported_id));

-- source: 0013_chat_presence_safety_and_clear.sql
CREATE POLICY read_own_report ON public.user_reports FOR SELECT TO authenticated USING(reporter_id=auth.uid() AND public.account_can_read());

-- source: 0014_premium_unblock.sql
CREATE POLICY premium_unblock ON public.user_blocks AS RESTRICTIVE FOR DELETE TO authenticated USING(EXISTS(SELECT 1 FROM public.premium_access p WHERE p.user_id=auth.uid() AND p.premium_until>now()));

-- source: 0015_report_status.sql
ALTER TABLE public.user_reports ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'open';

-- source: 0015_report_status.sql
ALTER TABLE public.user_reports DROP CONSTRAINT IF EXISTS user_reports_status_check;

-- source: 0015_report_status.sql
ALTER TABLE public.user_reports ADD CONSTRAINT user_reports_status_check CHECK (status IN ('open','resolved','dismissed'));

-- source: 0016_member_reencrypt_message_bodies.sql
-- E2EE history migration: when a member rotates the conversation key (new
-- device/browser), another member who can still decrypt the history
-- (typically the creator) re-encrypts message bodies with the new key.
-- Members need UPDATE on messages, restricted to members, and the new body
-- must stay E2EE ciphertext.
drop policy if exists "sender updates own messages" on public.messages;

-- source: 0016_member_reencrypt_message_bodies.sql
create policy "members update message bodies"
  on public.messages
  for update to authenticated
  using (is_conversation_member(conversation_id, auth.uid()))
  with check (is_conversation_member(conversation_id, auth.uid()) and body like 'enc:%');

-- source: 0017_conversation_key_generations.sql
alter table public.conversation_keys drop constraint conversation_keys_pkey;

-- source: 0017_conversation_key_generations.sql
alter table public.conversation_keys add column generation uuid not null default gen_random_uuid();

-- source: 0017_conversation_key_generations.sql
alter table public.conversation_keys add primary key (conversation_id, user_id, generation);

-- source: 0018_conversation_key_wrapper_pub.sql
alter table public.conversation_keys add column wrapper_public_key text;

-- source: 0018_conversation_key_wrapper_pub.sql
update public.conversation_keys ck
set wrapper_public_key = p.public_key
from public.profiles p
where p.id = ck.wrapped_by
  and ck.wrapper_public_key is null;

-- source: 0019_developer_role_and_member_discovery.sql
-- The content of this statement cannot be applied: it grants the developer role to a fixed user id that does not exist in this database (imported project; the original account was not migrated). The owner's developer role is granted separately to a real account.
-- INSERT INTO public.user_roles (user_id, role) VALUES ('e2a683cd-7757-485d-b360-3ea170da6204', 'developer') ON CONFLICT (user_id) DO UPDATE SET role = 'developer';

CREATE OR REPLACE FUNCTION public.discover_members(p_search text DEFAULT '')
RETURNS SETOF public.profiles
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT p.* FROM public.profiles p
  WHERE auth.uid() IS NOT NULL AND public.account_can_read() AND p.id <> auth.uid()
    AND NOT EXISTS (SELECT 1 FROM public.account_controls c WHERE c.user_id = p.id AND c.status IN ('banned','deleted','suspended'))
    AND NOT EXISTS (SELECT 1 FROM public.user_blocks b WHERE (b.blocker_id = auth.uid() AND b.blocked_id = p.id) OR (b.blocked_id = auth.uid() AND b.blocker_id = p.id))
    AND (coalesce(btrim(p_search),'') = '' OR p.username ILIKE '%' || btrim(p_search) || '%' OR p.display_name ILIKE '%' || btrim(p_search) || '%')
  ORDER BY p.last_seen_at DESC NULLS LAST, p.created_at DESC
  LIMIT 30
$$;

-- source: 0019_developer_role_and_member_discovery.sql
REVOKE ALL ON FUNCTION public.discover_members(text) FROM anon, public;

-- source: 0019_developer_role_and_member_discovery.sql
GRANT EXECUTE ON FUNCTION public.discover_members(text) TO authenticated;

-- source: 0020_message_deliveries.sql
CREATE TABLE IF NOT EXISTS public.message_deliveries (
  message_id uuid not null references public.messages(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  delivered_at timestamptz not null default now(),
  primary key (message_id, user_id)
);

-- source: 0020_message_deliveries.sql
grant select, insert on public.message_deliveries to authenticated;

-- source: 0020_message_deliveries.sql
grant all on public.message_deliveries to service_role;

-- source: 0020_message_deliveries.sql
alter table public.message_deliveries enable row level security;

-- source: 0020_message_deliveries.sql
create policy "members read deliveries"
on public.message_deliveries for select to authenticated
using (exists (
  select 1 from public.messages m
  where m.id = message_id
    and public.is_conversation_member(m.conversation_id, auth.uid())
));

-- source: 0020_message_deliveries.sql
create policy "members mark delivered"
on public.message_deliveries for insert to authenticated
with check (
  user_id = auth.uid()
  and exists (
    select 1 from public.messages m
    where m.id = message_id
      and public.is_conversation_member(m.conversation_id, auth.uid())
  )
);

-- source: 0020_message_deliveries.sql
do $$ begin
  alter publication supabase_realtime add table public.message_deliveries;
exception when duplicate_object then null; end $$;

-- source: 0020_message_deliveries.sql
do $$ begin
  alter publication supabase_realtime add table public.conversation_members;
exception when duplicate_object then null; end $$;

-- source: 0021_add_profile_key_escrow.sql
alter table public.profiles add column if not exists encrypted_private_key text;

-- source: 0022_add_calls.sql
-- ============ Calls: history + WebRTC signaling ============

CREATE TABLE IF NOT EXISTS public.call_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  caller_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  callee_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('voice','video')),
  status text NOT NULL DEFAULT 'ringing' CHECK (status IN ('ringing','answered','missed','declined','cancelled')),
  duration_seconds integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- source: 0022_add_calls.sql
CREATE INDEX IF NOT EXISTS call_log_created_idx ON public.call_log (created_at DESC);

-- source: 0022_add_calls.sql
CREATE INDEX IF NOT EXISTS call_log_caller_idx ON public.call_log (caller_id, created_at DESC);

-- source: 0022_add_calls.sql
CREATE INDEX IF NOT EXISTS call_log_callee_idx ON public.call_log (callee_id, created_at DESC);

-- source: 0022_add_calls.sql
GRANT SELECT, INSERT, UPDATE ON public.call_log TO authenticated;

-- source: 0022_add_calls.sql
GRANT ALL ON public.call_log TO service_role;

-- source: 0022_add_calls.sql
ALTER TABLE public.call_log ENABLE ROW LEVEL SECURITY;

-- source: 0022_add_calls.sql
CREATE POLICY "read own call log" ON public.call_log FOR SELECT TO authenticated
USING (caller_id = auth.uid() OR callee_id = auth.uid());

-- source: 0022_add_calls.sql
CREATE POLICY "log own outgoing calls" ON public.call_log FOR INSERT TO authenticated
WITH CHECK (
  caller_id = auth.uid()
  AND public.is_conversation_member(conversation_id, auth.uid())
  AND public.is_conversation_member(conversation_id, callee_id)
);

-- source: 0022_add_calls.sql
CREATE POLICY "update own call log" ON public.call_log FOR UPDATE TO authenticated
USING (caller_id = auth.uid()) WITH CHECK (caller_id = auth.uid());

-- source: 0022_add_calls.sql
-- Short-lived WebRTC signaling rows (offer / answer / ICE / end), delivered
-- through realtime so a call rings anywhere in the app, not only inside the chat.
CREATE TABLE IF NOT EXISTS public.call_signals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  from_user uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  to_user uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('offer','answer','ice','end')),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- source: 0022_add_calls.sql
CREATE INDEX IF NOT EXISTS call_signals_to_idx ON public.call_signals (to_user, created_at);

-- source: 0022_add_calls.sql
GRANT SELECT, INSERT, DELETE ON public.call_signals TO authenticated;

-- source: 0022_add_calls.sql
GRANT ALL ON public.call_signals TO service_role;

-- source: 0022_add_calls.sql
ALTER TABLE public.call_signals ENABLE ROW LEVEL SECURITY;

-- source: 0022_add_calls.sql
CREATE POLICY "read own call signals" ON public.call_signals FOR SELECT TO authenticated
USING (
  (from_user = auth.uid() OR to_user = auth.uid())
  AND public.is_conversation_member(conversation_id, auth.uid())
);

-- source: 0022_add_calls.sql
CREATE POLICY "send call signals" ON public.call_signals FOR INSERT TO authenticated
WITH CHECK (
  from_user = auth.uid()
  AND public.is_conversation_member(conversation_id, auth.uid())
  AND public.is_conversation_member(conversation_id, to_user)
);

-- source: 0022_add_calls.sql
CREATE POLICY "cleanup own call signals" ON public.call_signals FOR DELETE TO authenticated
USING (from_user = auth.uid() OR to_user = auth.uid());

-- source: 0022_add_calls.sql
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.call_log;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- source: 0022_add_calls.sql
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.call_signals;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- source: 0022_add_calls.sql
-- Missed-call notification: server-side insert so a caller can only notify
-- someone they actually share a conversation with.
CREATE OR REPLACE FUNCTION public.notify_missed_call(_conversation uuid, _callee uuid, _kind text, _reason text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _caller uuid := auth.uid();
BEGIN
  IF _caller IS NULL THEN RAISE EXCEPTION 'not signed in'; END IF;
  IF NOT public.is_conversation_member(_conversation, _caller) OR NOT public.is_conversation_member(_conversation, _callee) THEN
    RAISE EXCEPTION 'not conversation members';
  END IF;
  INSERT INTO public.user_notifications (user_id, title, body, kind)
  VALUES (
    _callee,
    'Missed ' || _kind || ' call',
    'From ' || COALESCE((SELECT display_name FROM public.profiles WHERE id = _caller), 'a member') ||
      CASE _reason WHEN 'offline' THEN ' · you were offline' WHEN 'no-answer' THEN ' · not answered' ELSE '' END,
    'call'
  );
END $$;

-- source: 0022_add_calls.sql
GRANT EXECUTE ON FUNCTION public.notify_missed_call(uuid, uuid, text, text) TO authenticated;

-- source: 0023_add_stickers_and_favorites.sql
CREATE TABLE IF NOT EXISTS public.stickers (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  media_path text not null unique,
  created_at timestamptz not null default now()
);

-- source: 0023_add_stickers_and_favorites.sql
GRANT SELECT, INSERT, DELETE ON public.stickers TO authenticated;

-- source: 0023_add_stickers_and_favorites.sql
GRANT ALL ON public.stickers TO service_role;

-- source: 0023_add_stickers_and_favorites.sql
ALTER TABLE public.stickers ENABLE ROW LEVEL SECURITY;

-- source: 0023_add_stickers_and_favorites.sql
CREATE POLICY "Authenticated users can view the sticker library" ON public.stickers FOR SELECT TO authenticated USING (true);

-- source: 0023_add_stickers_and_favorites.sql
CREATE POLICY "Users can add their own stickers" ON public.stickers FOR INSERT TO authenticated WITH CHECK (owner_id = (select auth.uid()));

-- source: 0023_add_stickers_and_favorites.sql
CREATE POLICY "Users can remove their own stickers" ON public.stickers FOR DELETE TO authenticated USING (owner_id = (select auth.uid()));

-- source: 0023_add_stickers_and_favorites.sql
CREATE TABLE IF NOT EXISTS public.sticker_favorites (
  user_id uuid not null references public.profiles(id) on delete cascade,
  media_path text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, media_path)
);

-- source: 0023_add_stickers_and_favorites.sql
GRANT SELECT, INSERT, DELETE ON public.sticker_favorites TO authenticated;

-- source: 0023_add_stickers_and_favorites.sql
GRANT ALL ON public.sticker_favorites TO service_role;

-- source: 0023_add_stickers_and_favorites.sql
ALTER TABLE public.sticker_favorites ENABLE ROW LEVEL SECURITY;

-- source: 0023_add_stickers_and_favorites.sql
CREATE POLICY "Users read their own sticker favorites" ON public.sticker_favorites FOR SELECT TO authenticated USING (user_id = (select auth.uid()));

-- source: 0023_add_stickers_and_favorites.sql
CREATE POLICY "Users add their own sticker favorites" ON public.sticker_favorites FOR INSERT TO authenticated WITH CHECK (user_id = (select auth.uid()));

-- source: 0023_add_stickers_and_favorites.sql
CREATE POLICY "Users remove their own sticker favorites" ON public.sticker_favorites FOR DELETE TO authenticated USING (user_id = (select auth.uid()));

-- source: 0024_chat_preview_trigger.sql
-- Keep conversations.last_message_at / last_message_body in sync so the chat
-- list shows a live preview for every message kind (text, photo, voice, sticker, GIF, file).
CREATE OR REPLACE FUNCTION public.messages_touch_conversation() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  preview text;
BEGIN
  IF NEW.deleted_for_everyone THEN
    preview := 'This message was deleted';
  ELSE
    preview := CASE NEW.kind
      WHEN 'text' THEN COALESCE(NEW.body, 'Message')
      WHEN 'image' THEN '🖼️ Photo'
      WHEN 'voice' THEN '🎤 Voice note'
      WHEN 'sticker' THEN '🖼️ Sticker'
      WHEN 'gif' THEN 'GIF'
      WHEN 'file' THEN '📎 ' || COALESCE(NEW.file_name, 'File')
      ELSE '💬 Message'
    END;
  END IF;
  UPDATE public.conversations
  SET last_message_at = NEW.created_at,
      last_message_body = preview
  WHERE id = NEW.conversation_id;
  RETURN NEW;
END $$;

-- source: 0024_chat_preview_trigger.sql
CREATE TRIGGER messages_touch_conversation
AFTER INSERT ON public.messages
FOR EACH ROW EXECUTE FUNCTION public.messages_touch_conversation();

-- source: 0024_chat_preview_trigger.sql
-- When the newest message is deleted for everyone, its preview reflects that.
CREATE OR REPLACE FUNCTION public.messages_deleted_preview() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.deleted_for_everyone AND NOT EXISTS (
    SELECT 1 FROM public.messages m
    WHERE m.conversation_id = NEW.conversation_id AND m.created_at > NEW.created_at
  ) THEN
    UPDATE public.conversations
    SET last_message_body = 'This message was deleted'
    WHERE id = NEW.conversation_id;
  END IF;
  RETURN NEW;
END $$;

-- source: 0024_chat_preview_trigger.sql
CREATE TRIGGER messages_deleted_preview
AFTER UPDATE OF deleted_for_everyone ON public.messages
FOR EACH ROW EXECUTE FUNCTION public.messages_deleted_preview();

-- source: 0025_conversations_members_only_read.sql
-- Conversations must only be readable by their members (or the creator).
-- The generic account_read_guard policy allowed every signed-in account to
-- read every conversation row, so the chat list leaked other people's chats.
CREATE POLICY "conversation members only read (restrictive)"
ON public.conversations
AS RESTRICTIVE
FOR SELECT
TO authenticated
USING (
  created_by = auth.uid()
  OR EXISTS (
    SELECT 1 FROM public.conversation_members cm
    WHERE cm.conversation_id = conversations.id AND cm.user_id = auth.uid()
  )
);

-- source: 0026_chat_delete_contacts_privacy.sql
-- 1) Per-user chat delete: hide the conversation from my list until a new message arrives
ALTER TABLE public.conversation_members ADD COLUMN deleted_at timestamptz;

-- source: 0026_chat_delete_contacts_privacy.sql
COMMENT ON COLUMN public.conversation_members.deleted_at IS 'Per-user chat delete: set when this member deletes the chat; cleared when a new message arrives.';

-- source: 0026_chat_delete_contacts_privacy.sql
CREATE OR REPLACE FUNCTION public.messages_unhide_conversation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  UPDATE public.conversation_members
  SET deleted_at = NULL
  WHERE conversation_id = NEW.conversation_id AND deleted_at IS NOT NULL;
  RETURN NULL;
END $function$;

-- source: 0026_chat_delete_contacts_privacy.sql
CREATE TRIGGER messages_unhide_conversation
AFTER INSERT ON public.messages
FOR EACH ROW EXECUTE FUNCTION messages_unhide_conversation();

-- source: 0026_chat_delete_contacts_privacy.sql
-- 2) Persistent contact list: matches from contact discovery are saved here
CREATE TABLE IF NOT EXISTS public.contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  contact_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (owner_id, contact_id),
  CHECK (owner_id <> contact_id)
);
