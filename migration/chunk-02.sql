-- SA Connect migration chunk 2 of 7
-- Target: new Supabase project vrguzimexivngemtffxe (fresh DB)
-- Run chunks in order in Supabase SQL Editor. Do not skip.

-- source: sa_connect_base_schema.sql
CREATE POLICY "update own posts" ON public.posts FOR UPDATE TO authenticated USING (author_id = auth.uid()) WITH CHECK (author_id = auth.uid());

-- source: sa_connect_base_schema.sql
CREATE POLICY "delete own posts" ON public.posts FOR DELETE TO authenticated USING (author_id = auth.uid());

-- source: sa_connect_base_schema.sql
CREATE POLICY "read post media" ON public.post_media FOR SELECT TO authenticated USING (true);

-- source: sa_connect_base_schema.sql
CREATE POLICY "write own post media" ON public.post_media FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.posts p WHERE p.id = post_id AND p.author_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.posts p WHERE p.id = post_id AND p.author_id = auth.uid()));

-- source: sa_connect_base_schema.sql
CREATE POLICY "read post likes" ON public.post_likes FOR SELECT TO authenticated USING (true);

-- source: sa_connect_base_schema.sql
CREATE POLICY "insert own post like" ON public.post_likes FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());

-- source: sa_connect_base_schema.sql
CREATE POLICY "delete own post like" ON public.post_likes FOR DELETE TO authenticated USING (user_id = auth.uid());

-- source: sa_connect_base_schema.sql
CREATE POLICY "read bookmarks" ON public.post_bookmarks FOR SELECT TO authenticated USING (auth.uid() = user_id);

-- source: sa_connect_base_schema.sql
CREATE POLICY "insert own bookmark" ON public.post_bookmarks FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());

-- source: sa_connect_base_schema.sql
CREATE POLICY "delete own bookmark" ON public.post_bookmarks FOR DELETE TO authenticated USING (user_id = auth.uid());

-- source: sa_connect_base_schema.sql
CREATE POLICY "read comments" ON public.comments FOR SELECT TO authenticated USING (true);

-- source: sa_connect_base_schema.sql
CREATE POLICY "insert own comments" ON public.comments FOR INSERT TO authenticated WITH CHECK (author_id = auth.uid());

-- source: sa_connect_base_schema.sql
CREATE POLICY "update own comments" ON public.comments FOR UPDATE TO authenticated USING (author_id = auth.uid()) WITH CHECK (author_id = auth.uid());

-- source: sa_connect_base_schema.sql
CREATE POLICY "delete own comments" ON public.comments FOR DELETE TO authenticated USING (author_id = auth.uid());

-- source: sa_connect_base_schema.sql
CREATE POLICY "read stories" ON public.stories FOR SELECT TO authenticated
  USING (author_id = auth.uid() OR expires_at > now());

-- source: sa_connect_base_schema.sql
CREATE POLICY "insert own stories" ON public.stories FOR INSERT TO authenticated WITH CHECK (author_id = auth.uid());

-- source: sa_connect_base_schema.sql
CREATE POLICY "update own stories" ON public.stories FOR UPDATE TO authenticated USING (author_id = auth.uid()) WITH CHECK (author_id = auth.uid());

-- source: sa_connect_base_schema.sql
CREATE POLICY "delete own stories" ON public.stories FOR DELETE TO authenticated USING (author_id = auth.uid());

-- source: sa_connect_base_schema.sql
CREATE POLICY "read story views" ON public.story_views FOR SELECT TO authenticated
  USING (auth.uid() = viewer_id OR EXISTS (SELECT 1 FROM public.stories s WHERE s.id = story_id AND s.author_id = auth.uid()));

-- source: sa_connect_base_schema.sql
CREATE POLICY "insert own story view" ON public.story_views FOR INSERT TO authenticated WITH CHECK (viewer_id = auth.uid());

-- source: sa_connect_base_schema.sql
CREATE POLICY "delete own story view" ON public.story_views FOR DELETE TO authenticated USING (viewer_id = auth.uid());

-- source: sa_connect_base_schema.sql
CREATE POLICY "read reels" ON public.reels FOR SELECT TO authenticated USING (true);

-- source: sa_connect_base_schema.sql
CREATE POLICY "insert own reels" ON public.reels FOR INSERT TO authenticated WITH CHECK (author_id = auth.uid());

-- source: sa_connect_base_schema.sql
CREATE POLICY "update own reels" ON public.reels FOR UPDATE TO authenticated USING (author_id = auth.uid()) WITH CHECK (author_id = auth.uid());

-- source: sa_connect_base_schema.sql
CREATE POLICY "delete own reels" ON public.reels FOR DELETE TO authenticated USING (author_id = auth.uid());

-- source: sa_connect_base_schema.sql
CREATE POLICY "read reel likes" ON public.reel_likes FOR SELECT TO authenticated USING (true);

-- source: sa_connect_base_schema.sql
CREATE POLICY "insert own reel like" ON public.reel_likes FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());

-- source: sa_connect_base_schema.sql
CREATE POLICY "delete own reel like" ON public.reel_likes FOR DELETE TO authenticated USING (user_id = auth.uid());

-- source: sa_connect_base_schema.sql
CREATE POLICY "read reel comments" ON public.reel_comments FOR SELECT TO authenticated USING (true);

-- source: sa_connect_base_schema.sql
CREATE POLICY "insert own reel comments" ON public.reel_comments FOR INSERT TO authenticated WITH CHECK (author_id = auth.uid());

-- source: sa_connect_base_schema.sql
CREATE POLICY "update own reel comments" ON public.reel_comments FOR UPDATE TO authenticated USING (author_id = auth.uid()) WITH CHECK (author_id = auth.uid());

-- source: sa_connect_base_schema.sql
CREATE POLICY "delete own reel comments" ON public.reel_comments FOR DELETE TO authenticated USING (author_id = auth.uid());

-- source: sa_connect_base_schema.sql
CREATE POLICY "read videos" ON public.videos FOR SELECT TO authenticated USING (true);

-- source: sa_connect_base_schema.sql
CREATE POLICY "insert own videos" ON public.videos FOR INSERT TO authenticated WITH CHECK (channel_id = auth.uid());

-- source: sa_connect_base_schema.sql
CREATE POLICY "update own videos" ON public.videos FOR UPDATE TO authenticated USING (channel_id = auth.uid()) WITH CHECK (channel_id = auth.uid());

-- source: sa_connect_base_schema.sql
CREATE POLICY "delete own videos" ON public.videos FOR DELETE TO authenticated USING (channel_id = auth.uid());

-- source: sa_connect_base_schema.sql
CREATE POLICY "read video likes" ON public.video_likes FOR SELECT TO authenticated USING (true);

-- source: sa_connect_base_schema.sql
CREATE POLICY "insert own video like" ON public.video_likes FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());

-- source: sa_connect_base_schema.sql
CREATE POLICY "update own video like" ON public.video_likes FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- source: sa_connect_base_schema.sql
CREATE POLICY "delete own video like" ON public.video_likes FOR DELETE TO authenticated USING (user_id = auth.uid());

-- source: sa_connect_base_schema.sql
CREATE POLICY "read video bookmarks" ON public.video_bookmarks FOR SELECT TO authenticated USING (auth.uid() = user_id);

-- source: sa_connect_base_schema.sql
CREATE POLICY "insert own video bookmark" ON public.video_bookmarks FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());

-- source: sa_connect_base_schema.sql
CREATE POLICY "delete own video bookmark" ON public.video_bookmarks FOR DELETE TO authenticated USING (user_id = auth.uid());

-- source: sa_connect_base_schema.sql
CREATE POLICY "read subscriptions" ON public.subscriptions FOR SELECT TO authenticated
  USING (auth.uid() = subscriber_id OR auth.uid() = channel_id);

-- source: sa_connect_base_schema.sql
CREATE POLICY "insert own subscription" ON public.subscriptions FOR INSERT TO authenticated
  WITH CHECK (subscriber_id = auth.uid() AND subscriber_id <> channel_id);

-- source: sa_connect_base_schema.sql
CREATE POLICY "delete own subscription" ON public.subscriptions FOR DELETE TO authenticated USING (subscriber_id = auth.uid());

-- source: sa_connect_base_schema.sql
-- ===== Realtime publications the app subscribes to =====
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.messages;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- source: sa_connect_base_schema.sql
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.conversation_members;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- source: 0000_platform_management_marketplace_contacts.sql
CREATE TABLE IF NOT EXISTS public.user_roles (user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE, role text NOT NULL CHECK (role IN ('admin','owner','developer')));

-- source: 0000_platform_management_marketplace_contacts.sql
GRANT SELECT ON public.user_roles TO authenticated;

-- source: 0000_platform_management_marketplace_contacts.sql
GRANT ALL ON public.user_roles TO service_role;

-- source: 0000_platform_management_marketplace_contacts.sql
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

-- source: 0000_platform_management_marketplace_contacts.sql
CREATE POLICY own_role ON public.user_roles FOR SELECT TO authenticated USING (user_id=auth.uid());

-- source: 0000_platform_management_marketplace_contacts.sql
CREATE TABLE IF NOT EXISTS public.account_controls (user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE, status text NOT NULL DEFAULT 'active' CHECK(status IN ('active','suspended','frozen','banned','deleted')), updated_at timestamptz NOT NULL DEFAULT now());

-- source: 0000_platform_management_marketplace_contacts.sql
GRANT SELECT ON public.account_controls TO authenticated;

-- source: 0000_platform_management_marketplace_contacts.sql
GRANT ALL ON public.account_controls TO service_role;

-- source: 0000_platform_management_marketplace_contacts.sql
ALTER TABLE public.account_controls ENABLE ROW LEVEL SECURITY;

-- source: 0000_platform_management_marketplace_contacts.sql
CREATE POLICY own_status ON public.account_controls FOR SELECT TO authenticated USING(user_id=auth.uid());

-- source: 0000_platform_management_marketplace_contacts.sql
CREATE FUNCTION public.account_can_read() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT NOT EXISTS(SELECT 1 FROM public.account_controls WHERE user_id=auth.uid() AND status IN ('suspended','banned','deleted')) $$;

-- source: 0000_platform_management_marketplace_contacts.sql
CREATE FUNCTION public.account_can_write() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT NOT EXISTS(SELECT 1 FROM public.account_controls WHERE user_id=auth.uid() AND status <> 'active') $$;

-- source: 0000_platform_management_marketplace_contacts.sql
CREATE TABLE IF NOT EXISTS public.admin_audit (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), actor_id uuid NOT NULL, target_id uuid, action text NOT NULL, created_at timestamptz NOT NULL DEFAULT now());

-- source: 0000_platform_management_marketplace_contacts.sql
GRANT ALL ON public.admin_audit TO service_role;

-- source: 0000_platform_management_marketplace_contacts.sql
ALTER TABLE public.admin_audit ENABLE ROW LEVEL SECURITY;

-- source: 0000_platform_management_marketplace_contacts.sql
CREATE TABLE IF NOT EXISTS public.contact_discovery (user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE, enabled boolean NOT NULL DEFAULT false);

-- source: 0000_platform_management_marketplace_contacts.sql
GRANT SELECT,INSERT,UPDATE,DELETE ON public.contact_discovery TO authenticated;

-- source: 0000_platform_management_marketplace_contacts.sql
GRANT ALL ON public.contact_discovery TO service_role;

-- source: 0000_platform_management_marketplace_contacts.sql
ALTER TABLE public.contact_discovery ENABLE ROW LEVEL SECURITY;

-- source: 0000_platform_management_marketplace_contacts.sql
CREATE POLICY own_discovery ON public.contact_discovery FOR ALL TO authenticated USING(user_id=auth.uid()) WITH CHECK(user_id=auth.uid());

-- source: 0000_platform_management_marketplace_contacts.sql
CREATE FUNCTION public.match_contacts(emails text[]) RETURNS TABLE(id uuid,display_name text,username text, matched_email text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT p.id,p.display_name,p.username,lower(u.email) FROM public.profiles p JOIN auth.users u ON u.id=p.id JOIN public.contact_discovery d ON d.user_id=p.id AND d.enabled WHERE auth.uid() IS NOT NULL AND public.account_can_read() AND u.email_confirmed_at IS NOT NULL AND lower(u.email)=ANY(emails[1:200]) AND NOT EXISTS(SELECT 1 FROM public.account_controls a WHERE a.user_id=p.id AND a.status IN ('banned','deleted','suspended')) $$;

-- source: 0000_platform_management_marketplace_contacts.sql
REVOKE ALL ON FUNCTION public.match_contacts(text[]) FROM PUBLIC,anon;

-- source: 0000_platform_management_marketplace_contacts.sql
GRANT EXECUTE ON FUNCTION public.match_contacts(text[]) TO authenticated;

-- source: 0000_platform_management_marketplace_contacts.sql
CREATE TABLE IF NOT EXISTS public.marketplace_listings (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), seller_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE, title text NOT NULL, description text NOT NULL DEFAULT '', price numeric(12,2) NOT NULL CHECK(price>=0), currency text NOT NULL DEFAULT 'PKR' CHECK(currency IN ('PKR','USD')), category text NOT NULL, location text NOT NULL DEFAULT '', image_path text, status text NOT NULL DEFAULT 'available' CHECK(status IN ('available','sold')), created_at timestamptz NOT NULL DEFAULT now());

-- source: 0000_platform_management_marketplace_contacts.sql
GRANT SELECT,INSERT,UPDATE,DELETE ON public.marketplace_listings TO authenticated;

-- source: 0000_platform_management_marketplace_contacts.sql
GRANT ALL ON public.marketplace_listings TO service_role;

-- source: 0000_platform_management_marketplace_contacts.sql
ALTER TABLE public.marketplace_listings ENABLE ROW LEVEL SECURITY;

-- source: 0000_platform_management_marketplace_contacts.sql
CREATE POLICY read_listings ON public.marketplace_listings FOR SELECT TO authenticated USING(true);

-- source: 0000_platform_management_marketplace_contacts.sql
CREATE POLICY own_listings ON public.marketplace_listings FOR ALL TO authenticated USING(seller_id=auth.uid()) WITH CHECK(seller_id=auth.uid());

-- source: 0000_platform_management_marketplace_contacts.sql
DO $$ DECLARE t text; BEGIN FOREACH t IN ARRAY ARRAY['profiles','follows','conversation_members','conversations','messages','posts','post_media','post_likes','post_bookmarks','comments','stories','story_views','reels','reel_likes','reel_comments','videos','video_likes','video_bookmarks','subscriptions','marketplace_listings','contact_discovery'] LOOP EXECUTE format('CREATE POLICY account_read_guard ON public.%I AS RESTRICTIVE FOR SELECT TO authenticated USING(public.account_can_read())',t); EXECUTE format('CREATE POLICY account_insert_guard ON public.%I AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK(public.account_can_write())',t); EXECUTE format('CREATE POLICY account_update_guard ON public.%I AS RESTRICTIVE FOR UPDATE TO authenticated USING(public.account_can_write()) WITH CHECK(public.account_can_write())',t); EXECUTE format('CREATE POLICY account_delete_guard ON public.%I AS RESTRICTIVE FOR DELETE TO authenticated USING(public.account_can_write())',t); END LOOP; END $$;

-- source: 0000_platform_management_marketplace_contacts.sql
CREATE POLICY account_storage_insert_guard ON storage.objects AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK(public.account_can_write());

-- source: 0000_platform_management_marketplace_contacts.sql
CREATE POLICY account_storage_update_guard ON storage.objects AS RESTRICTIVE FOR UPDATE TO authenticated USING(public.account_can_write()) WITH CHECK(public.account_can_write());

-- source: 0000_platform_management_marketplace_contacts.sql
CREATE POLICY account_storage_delete_guard ON storage.objects AS RESTRICTIVE FOR DELETE TO authenticated USING(public.account_can_write());

-- source: 0001_privacy_tightening_and_levels.sql
CREATE OR REPLACE FUNCTION public.is_staff(p uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$ SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = p) $$;

-- source: 0001_privacy_tightening_and_levels.sql
CREATE OR REPLACE FUNCTION public.can_view_profile(p uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT auth.uid() IS NOT NULL AND (
    p = auth.uid()
    OR public.is_staff(auth.uid())
    OR EXISTS (SELECT 1 FROM public.follows f WHERE (f.follower_id = auth.uid() AND f.following_id = p) OR (f.following_id = auth.uid() AND f.follower_id = p))
    OR EXISTS (SELECT 1 FROM public.conversation_members a JOIN public.conversation_members b ON a.conversation_id = b.conversation_id WHERE a.user_id = auth.uid() AND b.user_id = p)
    OR EXISTS (SELECT 1 FROM public.posts WHERE author_id = p)
    OR EXISTS (SELECT 1 FROM public.reels WHERE author_id = p)
    OR EXISTS (SELECT 1 FROM public.videos WHERE channel_id = p)
    OR EXISTS (SELECT 1 FROM public.stories WHERE author_id = p AND expires_at > now())
    OR EXISTS (SELECT 1 FROM public.comments WHERE author_id = p)
    OR EXISTS (SELECT 1 FROM public.reel_comments WHERE author_id = p)
    OR EXISTS (SELECT 1 FROM public.marketplace_listings WHERE seller_id = p)
  ) $$;

-- source: 0001_privacy_tightening_and_levels.sql
DROP POLICY IF EXISTS "authenticated can read profiles" ON public.profiles;

-- source: 0001_privacy_tightening_and_levels.sql
CREATE POLICY "read visible profiles" ON public.profiles FOR SELECT TO authenticated USING (public.can_view_profile(id));

-- source: 0001_privacy_tightening_and_levels.sql
DROP POLICY IF EXISTS "read follows" ON public.follows;

-- source: 0001_privacy_tightening_and_levels.sql
CREATE POLICY "read own follows" ON public.follows FOR SELECT TO authenticated USING (auth.uid() = follower_id OR auth.uid() = following_id);

-- source: 0001_privacy_tightening_and_levels.sql
DROP POLICY IF EXISTS "read subscriptions" ON public.subscriptions;

-- source: 0001_privacy_tightening_and_levels.sql
CREATE POLICY "read own subscriptions" ON public.subscriptions FOR SELECT TO authenticated USING (auth.uid() = subscriber_id OR auth.uid() = channel_id);

-- source: 0001_privacy_tightening_and_levels.sql
DROP POLICY IF EXISTS "read bookmarks" ON public.post_bookmarks;
