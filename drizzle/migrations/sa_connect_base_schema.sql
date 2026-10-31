-- ===== Rebuilt base schema (tables that predate the repo's drizzle migrations) =====
-- Ordered: all tables and helper functions before any policy that references them.

-- ===== Rebuilt base schema (tables that predate the repo's drizzle migrations) =====

CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username text NOT NULL,
  display_name text NOT NULL,
  bio text NOT NULL DEFAULT '',
  avatar_url text,
  banner_url text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.follows (
  follower_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  following_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (follower_id, following_id),
  CHECK (follower_id <> following_id)
);

CREATE TABLE public.conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type text NOT NULL,
  name text,
  avatar_url text,
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  last_message_at timestamptz,
  last_message_body text,
  pinned_at timestamptz,
  pinned_body text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.conversation_members (
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  joined_at timestamptz NOT NULL DEFAULT now(),
  last_read_at timestamptz,
  deleted_at timestamptz,
  PRIMARY KEY (conversation_id, user_id)
);

CREATE TABLE public.messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  kind text NOT NULL DEFAULT 'text',
  body text,
  media_url text,
  file_name text,
  duration_seconds integer,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  caption text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.post_media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  url text NOT NULL,
  position integer NOT NULL DEFAULT 0
);

CREATE TABLE public.post_likes (
  post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, user_id)
);

CREATE TABLE public.post_bookmarks (
  post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, user_id)
);

CREATE TABLE public.comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.stories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  caption text,
  media_url text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '24 hours')
);

CREATE TABLE public.story_views (
  story_id uuid NOT NULL REFERENCES public.stories(id) ON DELETE CASCADE,
  viewer_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (story_id, viewer_id)
);

CREATE TABLE public.reels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  caption text NOT NULL DEFAULT '',
  video_url text NOT NULL,
  music_title text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.reel_likes (
  reel_id uuid NOT NULL REFERENCES public.reels(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (reel_id, user_id)
);

CREATE TABLE public.reel_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reel_id uuid NOT NULL REFERENCES public.reels(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.videos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL,
  description text NOT NULL DEFAULT '',
  video_url text NOT NULL,
  thumbnail_url text,
  duration_seconds integer,
  views integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.video_likes (
  video_id uuid NOT NULL REFERENCES public.videos(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  value integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (video_id, user_id)
);

CREATE TABLE public.video_bookmarks (
  video_id uuid NOT NULL REFERENCES public.videos(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (video_id, user_id)
);

CREATE TABLE public.subscriptions (
  channel_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  subscriber_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (channel_id, subscriber_id)
);

CREATE UNIQUE INDEX profiles_username_key ON public.profiles (lower(username));


-- Create a profile row for every new auth user, from signup metadata.
CREATE OR REPLACE FUNCTION public.handle_new_user() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE base text; uname text; n int := 0;
BEGIN
  base := lower(regexp_replace(coalesce(nullif(NEW.raw_user_meta_data->>'username',''), split_part(NEW.email,'@',1)), '[^a-z0-9_]', '', 'g'));
  IF base IS NULL OR base = '' THEN base := 'user'; END IF;
  IF length(base) > 20 THEN base := substr(base, 1, 20); END IF;
  uname := base;
  WHILE EXISTS (SELECT 1 FROM public.profiles WHERE lower(username) = lower(uname)) LOOP
    n := n + 1;
    uname := base || n::text;
  END LOOP;
  INSERT INTO public.profiles (id, username, display_name)
  VALUES (NEW.id, uname, coalesce(nullif(NEW.raw_user_meta_data->>'display_name',''), split_part(NEW.email,'@',1)))
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.is_conversation_member(p_conversation uuid, p_user uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.conversation_members WHERE conversation_id = p_conversation AND user_id = p_user)
$$;

CREATE OR REPLACE FUNCTION public.increment_video_views(p_video_id uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE public.videos SET views = views + 1 WHERE id = p_video_id
$$;

GRANT SELECT, UPDATE ON public.profiles TO authenticated;

GRANT ALL ON public.profiles TO service_role;

GRANT SELECT, INSERT, DELETE ON public.follows TO authenticated;

GRANT ALL ON public.follows TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.conversations TO authenticated;

GRANT ALL ON public.conversations TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.conversation_members TO authenticated;

GRANT ALL ON public.conversation_members TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.messages TO authenticated;

GRANT ALL ON public.messages TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.posts TO authenticated;

GRANT ALL ON public.posts TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.post_media TO authenticated;

GRANT ALL ON public.post_media TO service_role;

GRANT SELECT, INSERT, DELETE ON public.post_likes TO authenticated;

GRANT ALL ON public.post_likes TO service_role;

GRANT SELECT, INSERT, DELETE ON public.post_bookmarks TO authenticated;

GRANT ALL ON public.post_bookmarks TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.comments TO authenticated;

GRANT ALL ON public.comments TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.stories TO authenticated;

GRANT ALL ON public.stories TO service_role;

GRANT SELECT, INSERT, DELETE ON public.story_views TO authenticated;

GRANT ALL ON public.story_views TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.reels TO authenticated;

GRANT ALL ON public.reels TO service_role;

GRANT SELECT, INSERT, DELETE ON public.reel_likes TO authenticated;

GRANT ALL ON public.reel_likes TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.reel_comments TO authenticated;

GRANT ALL ON public.reel_comments TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.videos TO authenticated;

GRANT ALL ON public.videos TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.video_likes TO authenticated;

GRANT ALL ON public.video_likes TO service_role;

GRANT SELECT, INSERT, DELETE ON public.video_bookmarks TO authenticated;

GRANT ALL ON public.video_bookmarks TO service_role;

GRANT SELECT, INSERT, DELETE ON public.subscriptions TO authenticated;

GRANT ALL ON public.subscriptions TO service_role;

REVOKE ALL ON FUNCTION public.is_conversation_member(uuid, uuid) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.is_conversation_member(uuid, uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.increment_video_views(uuid) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.increment_video_views(uuid) TO authenticated;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.follows ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.conversation_members ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.posts ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.post_media ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.post_likes ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.post_bookmarks ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.comments ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.stories ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.story_views ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.reels ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.reel_likes ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.reel_comments ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.videos ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.video_likes ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.video_bookmarks ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;

CREATE TRIGGER aa_handle_new_user AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

CREATE POLICY "authenticated can read profiles" ON public.profiles FOR SELECT TO authenticated USING (true);

CREATE POLICY "users update own profile" ON public.profiles FOR UPDATE TO authenticated USING (id = auth.uid()) WITH CHECK (id = auth.uid());

CREATE POLICY "read follows" ON public.follows FOR SELECT TO authenticated USING (true);

CREATE POLICY "insert own follow" ON public.follows FOR INSERT TO authenticated WITH CHECK (follower_id = auth.uid());

CREATE POLICY "delete own follow" ON public.follows FOR DELETE TO authenticated USING (follower_id = auth.uid());

CREATE POLICY "members read conversations" ON public.conversations FOR SELECT TO authenticated
  USING (
    created_by = auth.uid()
    OR EXISTS (SELECT 1 FROM public.conversation_members cm WHERE cm.conversation_id = conversations.id AND cm.user_id = auth.uid())
  );

CREATE POLICY "create own conversation" ON public.conversations FOR INSERT TO authenticated WITH CHECK (created_by = auth.uid());

CREATE POLICY "creator updates conversation" ON public.conversations FOR UPDATE TO authenticated USING (created_by = auth.uid()) WITH CHECK (created_by = auth.uid());

CREATE POLICY "creator deletes conversation" ON public.conversations FOR DELETE TO authenticated USING (created_by = auth.uid());

CREATE POLICY "read memberships" ON public.conversation_members FOR SELECT TO authenticated
  USING (public.is_conversation_member(conversation_id, auth.uid()));

CREATE POLICY "join own membership" ON public.conversation_members FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());

CREATE POLICY "creator adds members" ON public.conversation_members FOR INSERT TO authenticated WITH CHECK (
  EXISTS (SELECT 1 FROM public.conversations c WHERE c.id = conversation_id AND c.created_by = auth.uid())
);

CREATE POLICY "remove own membership" ON public.conversation_members FOR DELETE TO authenticated USING (user_id = auth.uid());

CREATE POLICY "read member messages" ON public.messages FOR SELECT TO authenticated
  USING (public.is_conversation_member(conversation_id, auth.uid()));

CREATE POLICY "members send messages" ON public.messages FOR INSERT TO authenticated
  WITH CHECK (sender_id = auth.uid() AND public.is_conversation_member(conversation_id, auth.uid()));

CREATE POLICY "read posts" ON public.posts FOR SELECT TO authenticated USING (true);

CREATE POLICY "insert own posts" ON public.posts FOR INSERT TO authenticated WITH CHECK (author_id = auth.uid());

CREATE POLICY "update own posts" ON public.posts FOR UPDATE TO authenticated USING (author_id = auth.uid()) WITH CHECK (author_id = auth.uid());

CREATE POLICY "delete own posts" ON public.posts FOR DELETE TO authenticated USING (author_id = auth.uid());

CREATE POLICY "read post media" ON public.post_media FOR SELECT TO authenticated USING (true);

CREATE POLICY "write own post media" ON public.post_media FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.posts p WHERE p.id = post_id AND p.author_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.posts p WHERE p.id = post_id AND p.author_id = auth.uid()));

CREATE POLICY "read post likes" ON public.post_likes FOR SELECT TO authenticated USING (true);

CREATE POLICY "insert own post like" ON public.post_likes FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());

CREATE POLICY "delete own post like" ON public.post_likes FOR DELETE TO authenticated USING (user_id = auth.uid());

CREATE POLICY "read bookmarks" ON public.post_bookmarks FOR SELECT TO authenticated USING (auth.uid() = user_id);

CREATE POLICY "insert own bookmark" ON public.post_bookmarks FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());

CREATE POLICY "delete own bookmark" ON public.post_bookmarks FOR DELETE TO authenticated USING (user_id = auth.uid());

CREATE POLICY "read comments" ON public.comments FOR SELECT TO authenticated USING (true);

CREATE POLICY "insert own comments" ON public.comments FOR INSERT TO authenticated WITH CHECK (author_id = auth.uid());

CREATE POLICY "update own comments" ON public.comments FOR UPDATE TO authenticated USING (author_id = auth.uid()) WITH CHECK (author_id = auth.uid());

CREATE POLICY "delete own comments" ON public.comments FOR DELETE TO authenticated USING (author_id = auth.uid());

CREATE POLICY "read stories" ON public.stories FOR SELECT TO authenticated
  USING (author_id = auth.uid() OR expires_at > now());

CREATE POLICY "insert own stories" ON public.stories FOR INSERT TO authenticated WITH CHECK (author_id = auth.uid());

CREATE POLICY "update own stories" ON public.stories FOR UPDATE TO authenticated USING (author_id = auth.uid()) WITH CHECK (author_id = auth.uid());

CREATE POLICY "delete own stories" ON public.stories FOR DELETE TO authenticated USING (author_id = auth.uid());

CREATE POLICY "read story views" ON public.story_views FOR SELECT TO authenticated
  USING (auth.uid() = viewer_id OR EXISTS (SELECT 1 FROM public.stories s WHERE s.id = story_id AND s.author_id = auth.uid()));

CREATE POLICY "insert own story view" ON public.story_views FOR INSERT TO authenticated WITH CHECK (viewer_id = auth.uid());

CREATE POLICY "delete own story view" ON public.story_views FOR DELETE TO authenticated USING (viewer_id = auth.uid());

CREATE POLICY "read reels" ON public.reels FOR SELECT TO authenticated USING (true);

CREATE POLICY "insert own reels" ON public.reels FOR INSERT TO authenticated WITH CHECK (author_id = auth.uid());

CREATE POLICY "update own reels" ON public.reels FOR UPDATE TO authenticated USING (author_id = auth.uid()) WITH CHECK (author_id = auth.uid());

CREATE POLICY "delete own reels" ON public.reels FOR DELETE TO authenticated USING (author_id = auth.uid());

CREATE POLICY "read reel likes" ON public.reel_likes FOR SELECT TO authenticated USING (true);

CREATE POLICY "insert own reel like" ON public.reel_likes FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());

CREATE POLICY "delete own reel like" ON public.reel_likes FOR DELETE TO authenticated USING (user_id = auth.uid());

CREATE POLICY "read reel comments" ON public.reel_comments FOR SELECT TO authenticated USING (true);

CREATE POLICY "insert own reel comments" ON public.reel_comments FOR INSERT TO authenticated WITH CHECK (author_id = auth.uid());

CREATE POLICY "update own reel comments" ON public.reel_comments FOR UPDATE TO authenticated USING (author_id = auth.uid()) WITH CHECK (author_id = auth.uid());

CREATE POLICY "delete own reel comments" ON public.reel_comments FOR DELETE TO authenticated USING (author_id = auth.uid());

CREATE POLICY "read videos" ON public.videos FOR SELECT TO authenticated USING (true);

CREATE POLICY "insert own videos" ON public.videos FOR INSERT TO authenticated WITH CHECK (channel_id = auth.uid());

CREATE POLICY "update own videos" ON public.videos FOR UPDATE TO authenticated USING (channel_id = auth.uid()) WITH CHECK (channel_id = auth.uid());

CREATE POLICY "delete own videos" ON public.videos FOR DELETE TO authenticated USING (channel_id = auth.uid());

CREATE POLICY "read video likes" ON public.video_likes FOR SELECT TO authenticated USING (true);

CREATE POLICY "insert own video like" ON public.video_likes FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());

CREATE POLICY "update own video like" ON public.video_likes FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

CREATE POLICY "delete own video like" ON public.video_likes FOR DELETE TO authenticated USING (user_id = auth.uid());

CREATE POLICY "read video bookmarks" ON public.video_bookmarks FOR SELECT TO authenticated USING (auth.uid() = user_id);

CREATE POLICY "insert own video bookmark" ON public.video_bookmarks FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());

CREATE POLICY "delete own video bookmark" ON public.video_bookmarks FOR DELETE TO authenticated USING (user_id = auth.uid());

CREATE POLICY "read subscriptions" ON public.subscriptions FOR SELECT TO authenticated
  USING (auth.uid() = subscriber_id OR auth.uid() = channel_id);

CREATE POLICY "insert own subscription" ON public.subscriptions FOR INSERT TO authenticated
  WITH CHECK (subscriber_id = auth.uid() AND subscriber_id <> channel_id);

CREATE POLICY "delete own subscription" ON public.subscriptions FOR DELETE TO authenticated USING (subscriber_id = auth.uid());



-- ===== Realtime publications the app subscribes to =====
DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.messages;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.conversation_members;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.message_deliveries;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.message_views;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.message_deletes;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
