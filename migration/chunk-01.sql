-- SA Connect migration chunk 1 of 7
-- Target: new Supabase project vrguzimexivngemtffxe (fresh DB)
-- Run chunks in order in Supabase SQL Editor. Do not skip.

-- source: sa_connect_base_schema.sql
-- ===== Rebuilt base schema (tables that predate the repo's drizzle migrations) =====
-- Ordered: all tables and helper functions before any policy that references them.

-- ===== Rebuilt base schema (tables that predate the repo's drizzle migrations) =====

CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username text NOT NULL,
  display_name text NOT NULL,
  bio text NOT NULL DEFAULT '',
  avatar_url text,
  banner_url text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- source: sa_connect_base_schema.sql
CREATE TABLE IF NOT EXISTS public.follows (
  follower_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  following_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (follower_id, following_id),
  CHECK (follower_id <> following_id)
);

-- source: sa_connect_base_schema.sql
CREATE TABLE IF NOT EXISTS public.conversations (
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

-- source: sa_connect_base_schema.sql
CREATE TABLE IF NOT EXISTS public.conversation_members (
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  joined_at timestamptz NOT NULL DEFAULT now(),
  last_read_at timestamptz,
  PRIMARY KEY (conversation_id, user_id)
);

-- source: sa_connect_base_schema.sql
CREATE TABLE IF NOT EXISTS public.messages (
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

-- source: sa_connect_base_schema.sql
CREATE TABLE IF NOT EXISTS public.posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  caption text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- source: sa_connect_base_schema.sql
CREATE TABLE IF NOT EXISTS public.post_media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  url text NOT NULL,
  position integer NOT NULL DEFAULT 0
);

-- source: sa_connect_base_schema.sql
CREATE TABLE IF NOT EXISTS public.post_likes (
  post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, user_id)
);

-- source: sa_connect_base_schema.sql
CREATE TABLE IF NOT EXISTS public.post_bookmarks (
  post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (post_id, user_id)
);

-- source: sa_connect_base_schema.sql
CREATE TABLE IF NOT EXISTS public.comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- source: sa_connect_base_schema.sql
CREATE TABLE IF NOT EXISTS public.stories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  caption text,
  media_url text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '24 hours')
);

-- source: sa_connect_base_schema.sql
CREATE TABLE IF NOT EXISTS public.story_views (
  story_id uuid NOT NULL REFERENCES public.stories(id) ON DELETE CASCADE,
  viewer_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (story_id, viewer_id)
);

-- source: sa_connect_base_schema.sql
CREATE TABLE IF NOT EXISTS public.reels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  caption text NOT NULL DEFAULT '',
  video_url text NOT NULL,
  music_title text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- source: sa_connect_base_schema.sql
CREATE TABLE IF NOT EXISTS public.reel_likes (
  reel_id uuid NOT NULL REFERENCES public.reels(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (reel_id, user_id)
);

-- source: sa_connect_base_schema.sql
CREATE TABLE IF NOT EXISTS public.reel_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reel_id uuid NOT NULL REFERENCES public.reels(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- source: sa_connect_base_schema.sql
CREATE TABLE IF NOT EXISTS public.videos (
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

-- source: sa_connect_base_schema.sql
CREATE TABLE IF NOT EXISTS public.video_likes (
  video_id uuid NOT NULL REFERENCES public.videos(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  value integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (video_id, user_id)
);

-- source: sa_connect_base_schema.sql
CREATE TABLE IF NOT EXISTS public.video_bookmarks (
  video_id uuid NOT NULL REFERENCES public.videos(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (video_id, user_id)
);

-- source: sa_connect_base_schema.sql
CREATE TABLE IF NOT EXISTS public.subscriptions (
  channel_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  subscriber_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (channel_id, subscriber_id)
);

-- source: sa_connect_base_schema.sql
CREATE UNIQUE INDEX IF NOT EXISTS profiles_username_key ON public.profiles (lower(username));

-- source: sa_connect_base_schema.sql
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

-- source: sa_connect_base_schema.sql
CREATE OR REPLACE FUNCTION public.is_conversation_member(p_conversation uuid, p_user uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.conversation_members WHERE conversation_id = p_conversation AND user_id = p_user)
$$;

-- source: sa_connect_base_schema.sql
CREATE OR REPLACE FUNCTION public.increment_video_views(p_video_id uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE public.videos SET views = views + 1 WHERE id = p_video_id
$$;

-- source: sa_connect_base_schema.sql
GRANT SELECT, UPDATE ON public.profiles TO authenticated;

-- source: sa_connect_base_schema.sql
GRANT ALL ON public.profiles TO service_role;

-- source: sa_connect_base_schema.sql
GRANT SELECT, INSERT, DELETE ON public.follows TO authenticated;

-- source: sa_connect_base_schema.sql
GRANT ALL ON public.follows TO service_role;

-- source: sa_connect_base_schema.sql
GRANT SELECT, INSERT, UPDATE, DELETE ON public.conversations TO authenticated;

-- source: sa_connect_base_schema.sql
GRANT ALL ON public.conversations TO service_role;

-- source: sa_connect_base_schema.sql
GRANT SELECT, INSERT, UPDATE, DELETE ON public.conversation_members TO authenticated;

-- source: sa_connect_base_schema.sql
GRANT ALL ON public.conversation_members TO service_role;

-- source: sa_connect_base_schema.sql
GRANT SELECT, INSERT, UPDATE, DELETE ON public.messages TO authenticated;

-- source: sa_connect_base_schema.sql
GRANT ALL ON public.messages TO service_role;

-- source: sa_connect_base_schema.sql
GRANT SELECT, INSERT, UPDATE, DELETE ON public.posts TO authenticated;

-- source: sa_connect_base_schema.sql
GRANT ALL ON public.posts TO service_role;

-- source: sa_connect_base_schema.sql
GRANT SELECT, INSERT, UPDATE, DELETE ON public.post_media TO authenticated;

-- source: sa_connect_base_schema.sql
GRANT ALL ON public.post_media TO service_role;

-- source: sa_connect_base_schema.sql
GRANT SELECT, INSERT, DELETE ON public.post_likes TO authenticated;

-- source: sa_connect_base_schema.sql
GRANT ALL ON public.post_likes TO service_role;

-- source: sa_connect_base_schema.sql
GRANT SELECT, INSERT, DELETE ON public.post_bookmarks TO authenticated;

-- source: sa_connect_base_schema.sql
GRANT ALL ON public.post_bookmarks TO service_role;

-- source: sa_connect_base_schema.sql
GRANT SELECT, INSERT, UPDATE, DELETE ON public.comments TO authenticated;

-- source: sa_connect_base_schema.sql
GRANT ALL ON public.comments TO service_role;

-- source: sa_connect_base_schema.sql
GRANT SELECT, INSERT, UPDATE, DELETE ON public.stories TO authenticated;

-- source: sa_connect_base_schema.sql
GRANT ALL ON public.stories TO service_role;

-- source: sa_connect_base_schema.sql
GRANT SELECT, INSERT, DELETE ON public.story_views TO authenticated;

-- source: sa_connect_base_schema.sql
GRANT ALL ON public.story_views TO service_role;

-- source: sa_connect_base_schema.sql
GRANT SELECT, INSERT, UPDATE, DELETE ON public.reels TO authenticated;

-- source: sa_connect_base_schema.sql
GRANT ALL ON public.reels TO service_role;

-- source: sa_connect_base_schema.sql
GRANT SELECT, INSERT, DELETE ON public.reel_likes TO authenticated;

-- source: sa_connect_base_schema.sql
GRANT ALL ON public.reel_likes TO service_role;

-- source: sa_connect_base_schema.sql
GRANT SELECT, INSERT, UPDATE, DELETE ON public.reel_comments TO authenticated;

-- source: sa_connect_base_schema.sql
GRANT ALL ON public.reel_comments TO service_role;

-- source: sa_connect_base_schema.sql
GRANT SELECT, INSERT, UPDATE, DELETE ON public.videos TO authenticated;

-- source: sa_connect_base_schema.sql
GRANT ALL ON public.videos TO service_role;

-- source: sa_connect_base_schema.sql
GRANT SELECT, INSERT, UPDATE, DELETE ON public.video_likes TO authenticated;

-- source: sa_connect_base_schema.sql
GRANT ALL ON public.video_likes TO service_role;

-- source: sa_connect_base_schema.sql
GRANT SELECT, INSERT, DELETE ON public.video_bookmarks TO authenticated;

-- source: sa_connect_base_schema.sql
GRANT ALL ON public.video_bookmarks TO service_role;

-- source: sa_connect_base_schema.sql
GRANT SELECT, INSERT, DELETE ON public.subscriptions TO authenticated;

-- source: sa_connect_base_schema.sql
GRANT ALL ON public.subscriptions TO service_role;

-- source: sa_connect_base_schema.sql
REVOKE ALL ON FUNCTION public.is_conversation_member(uuid, uuid) FROM PUBLIC, anon;

-- source: sa_connect_base_schema.sql
GRANT EXECUTE ON FUNCTION public.is_conversation_member(uuid, uuid) TO authenticated;

-- source: sa_connect_base_schema.sql
REVOKE ALL ON FUNCTION public.increment_video_views(uuid) FROM PUBLIC, anon;

-- source: sa_connect_base_schema.sql
GRANT EXECUTE ON FUNCTION public.increment_video_views(uuid) TO authenticated;

-- source: sa_connect_base_schema.sql
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- source: sa_connect_base_schema.sql
ALTER TABLE public.follows ENABLE ROW LEVEL SECURITY;

-- source: sa_connect_base_schema.sql
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;

-- source: sa_connect_base_schema.sql
ALTER TABLE public.conversation_members ENABLE ROW LEVEL SECURITY;

-- source: sa_connect_base_schema.sql
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;

-- source: sa_connect_base_schema.sql
ALTER TABLE public.posts ENABLE ROW LEVEL SECURITY;

-- source: sa_connect_base_schema.sql
ALTER TABLE public.post_media ENABLE ROW LEVEL SECURITY;

-- source: sa_connect_base_schema.sql
ALTER TABLE public.post_likes ENABLE ROW LEVEL SECURITY;

-- source: sa_connect_base_schema.sql
ALTER TABLE public.post_bookmarks ENABLE ROW LEVEL SECURITY;

-- source: sa_connect_base_schema.sql
ALTER TABLE public.comments ENABLE ROW LEVEL SECURITY;

-- source: sa_connect_base_schema.sql
ALTER TABLE public.stories ENABLE ROW LEVEL SECURITY;

-- source: sa_connect_base_schema.sql
ALTER TABLE public.story_views ENABLE ROW LEVEL SECURITY;

-- source: sa_connect_base_schema.sql
ALTER TABLE public.reels ENABLE ROW LEVEL SECURITY;

-- source: sa_connect_base_schema.sql
ALTER TABLE public.reel_likes ENABLE ROW LEVEL SECURITY;

-- source: sa_connect_base_schema.sql
ALTER TABLE public.reel_comments ENABLE ROW LEVEL SECURITY;

-- source: sa_connect_base_schema.sql
ALTER TABLE public.videos ENABLE ROW LEVEL SECURITY;

-- source: sa_connect_base_schema.sql
ALTER TABLE public.video_likes ENABLE ROW LEVEL SECURITY;

-- source: sa_connect_base_schema.sql
ALTER TABLE public.video_bookmarks ENABLE ROW LEVEL SECURITY;

-- source: sa_connect_base_schema.sql
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;

-- source: sa_connect_base_schema.sql
CREATE TRIGGER aa_handle_new_user AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- source: sa_connect_base_schema.sql
CREATE POLICY "authenticated can read profiles" ON public.profiles FOR SELECT TO authenticated USING (true);

-- source: sa_connect_base_schema.sql
CREATE POLICY "users update own profile" ON public.profiles FOR UPDATE TO authenticated USING (id = auth.uid()) WITH CHECK (id = auth.uid());

-- source: sa_connect_base_schema.sql
CREATE POLICY "read follows" ON public.follows FOR SELECT TO authenticated USING (true);

-- source: sa_connect_base_schema.sql
CREATE POLICY "insert own follow" ON public.follows FOR INSERT TO authenticated WITH CHECK (follower_id = auth.uid());

-- source: sa_connect_base_schema.sql
CREATE POLICY "delete own follow" ON public.follows FOR DELETE TO authenticated USING (follower_id = auth.uid());

-- source: sa_connect_base_schema.sql
CREATE POLICY "members read conversations" ON public.conversations FOR SELECT TO authenticated
  USING (
    created_by = auth.uid()
    OR EXISTS (SELECT 1 FROM public.conversation_members cm WHERE cm.conversation_id = conversations.id AND cm.user_id = auth.uid())
  );

-- source: sa_connect_base_schema.sql
CREATE POLICY "create own conversation" ON public.conversations FOR INSERT TO authenticated WITH CHECK (created_by = auth.uid());

-- source: sa_connect_base_schema.sql
CREATE POLICY "creator updates conversation" ON public.conversations FOR UPDATE TO authenticated USING (created_by = auth.uid()) WITH CHECK (created_by = auth.uid());

-- source: sa_connect_base_schema.sql
CREATE POLICY "creator deletes conversation" ON public.conversations FOR DELETE TO authenticated USING (created_by = auth.uid());

-- source: sa_connect_base_schema.sql
CREATE POLICY "read memberships" ON public.conversation_members FOR SELECT TO authenticated
  USING (public.is_conversation_member(conversation_id, auth.uid()));

-- source: sa_connect_base_schema.sql
CREATE POLICY "join own membership" ON public.conversation_members FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());

-- source: sa_connect_base_schema.sql
CREATE POLICY "creator adds members" ON public.conversation_members FOR INSERT TO authenticated WITH CHECK (
  EXISTS (SELECT 1 FROM public.conversations c WHERE c.id = conversation_id AND c.created_by = auth.uid())
);

-- source: sa_connect_base_schema.sql
CREATE POLICY "remove own membership" ON public.conversation_members FOR DELETE TO authenticated USING (user_id = auth.uid());

-- source: sa_connect_base_schema.sql
CREATE POLICY "read member messages" ON public.messages FOR SELECT TO authenticated
  USING (public.is_conversation_member(conversation_id, auth.uid()));

-- source: sa_connect_base_schema.sql
CREATE POLICY "members send messages" ON public.messages FOR INSERT TO authenticated
  WITH CHECK (sender_id = auth.uid() AND public.is_conversation_member(conversation_id, auth.uid()));

-- source: sa_connect_base_schema.sql
CREATE POLICY "read posts" ON public.posts FOR SELECT TO authenticated USING (true);

-- source: sa_connect_base_schema.sql
CREATE POLICY "insert own posts" ON public.posts FOR INSERT TO authenticated WITH CHECK (author_id = auth.uid());
