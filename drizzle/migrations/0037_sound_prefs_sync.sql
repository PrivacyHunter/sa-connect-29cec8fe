CREATE TABLE public.sound_prefs (
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  scope text NOT NULL DEFAULT 'default',
  message_tone text,
  ringtone text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, scope)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sound_prefs TO authenticated;
GRANT ALL ON public.sound_prefs TO service_role;
ALTER TABLE public.sound_prefs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "own sound prefs" ON public.sound_prefs FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());