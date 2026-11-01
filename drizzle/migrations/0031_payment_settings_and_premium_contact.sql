ALTER TABLE public.site_settings ADD COLUMN IF NOT EXISTS payments_enabled boolean NOT NULL DEFAULT true;
COMMENT ON COLUMN public.site_settings.payments_enabled IS 'Master switch for the subscription purchase page, controlled from the admin panel.';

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
REVOKE ALL ON FUNCTION public.get_premium_contact(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_premium_contact(uuid) TO authenticated;