CREATE OR REPLACE FUNCTION public.discover_members(p_search text DEFAULT '') RETURNS SETOF public.profiles LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
SELECT p.* FROM public.profiles p WHERE auth.uid() IS NOT NULL AND public.account_can_read() AND p.id <> auth.uid()
AND NOT EXISTS (SELECT 1 FROM public.account_controls c WHERE c.user_id=p.id AND c.status IN ('banned','deleted','suspended'))
AND NOT EXISTS (SELECT 1 FROM public.user_blocks b WHERE (b.blocker_id=auth.uid() AND b.blocked_id=p.id) OR (b.blocked_id=auth.uid() AND b.blocker_id=p.id))
AND (coalesce(btrim(p_search),'')='' OR p.username ILIKE '%'||btrim(p_search)||'%' OR p.display_name ILIKE '%'||btrim(p_search)||'%') ORDER BY p.last_seen_at DESC NULLS LAST,p.created_at DESC LIMIT 100;
$$;
REVOKE ALL ON FUNCTION public.discover_members(text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.discover_members(text) TO authenticated;
ALTER TABLE public.messages ADD COLUMN IF NOT EXISTS edited_at timestamptz;
CREATE TABLE public.message_edit_history (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), message_id uuid NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE, body text NOT NULL, edited_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT ON public.message_edit_history TO authenticated;
GRANT ALL ON public.message_edit_history TO service_role;
ALTER TABLE public.message_edit_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY premium_member_history ON public.message_edit_history FOR SELECT TO authenticated USING (public.account_can_read() AND EXISTS (SELECT 1 FROM public.messages m WHERE m.id=message_id AND public.is_conversation_member(m.conversation_id,auth.uid())) AND EXISTS (SELECT 1 FROM public.premium_access p WHERE p.user_id=auth.uid() AND p.premium_until>now()));
CREATE TABLE public.message_key_copies (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), message_id uuid NOT NULL REFERENCES public.messages(id) ON DELETE CASCADE, wrapped_by uuid NOT NULL, body text NOT NULL, version_at timestamptz);
GRANT SELECT,INSERT ON public.message_key_copies TO authenticated;
GRANT ALL ON public.message_key_copies TO service_role;
ALTER TABLE public.message_key_copies ENABLE ROW LEVEL SECURITY;
CREATE POLICY member_read_key_copies ON public.message_key_copies FOR SELECT TO authenticated USING (public.account_can_read() AND EXISTS (SELECT 1 FROM public.messages m WHERE m.id=message_id AND public.is_conversation_member(m.conversation_id,auth.uid()) AND m.edited_at IS NOT DISTINCT FROM version_at));
CREATE POLICY member_add_key_copies ON public.message_key_copies FOR INSERT TO authenticated WITH CHECK (wrapped_by=auth.uid() AND body LIKE 'enc:%' AND public.account_can_write() AND EXISTS (SELECT 1 FROM public.messages m WHERE m.id=message_id AND public.is_conversation_member(m.conversation_id,auth.uid()) AND m.edited_at IS NOT DISTINCT FROM version_at));
REVOKE UPDATE ON public.messages FROM authenticated;
GRANT UPDATE(deleted_for_everyone) ON public.messages TO authenticated;
DROP POLICY IF EXISTS "members update message bodies" ON public.messages;
DROP POLICY IF EXISTS "sender updates own messages" ON public.messages;
CREATE POLICY sender_delete_note ON public.messages FOR UPDATE TO authenticated USING(sender_id=auth.uid()) WITH CHECK(sender_id=auth.uid());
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
REVOKE ALL ON FUNCTION public.edit_own_text_message(uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.edit_own_text_message(uuid,text) TO authenticated;