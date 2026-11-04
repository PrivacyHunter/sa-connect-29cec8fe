ALTER TABLE public.conversation_members ADD COLUMN pinned_at timestamptz;
COMMENT ON COLUMN public.conversation_members.pinned_at IS 'Per-member chat pin for the list; NULL means unpinned.';