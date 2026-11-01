CREATE POLICY "upload own folder files" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id IN ('avatars','media') AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "update own folder files" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id IN ('avatars','media') AND (storage.foldername(name))[1] = auth.uid()::text)
  WITH CHECK (bucket_id IN ('avatars','media') AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "delete own folder files" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id IN ('avatars','media') AND (storage.foldername(name))[1] = auth.uid()::text);