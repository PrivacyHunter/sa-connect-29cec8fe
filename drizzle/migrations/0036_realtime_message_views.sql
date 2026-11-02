DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.message_views;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;