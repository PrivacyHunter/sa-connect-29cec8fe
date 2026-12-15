export async function sendAttachmentAfterUpload({
  upload,
  send,
  onSent,
}: {
  upload: () => Promise<string>;
  send: (path: string) => Promise<boolean>;
  onSent: () => void;
}): Promise<boolean> {
  const path = await upload();
  const sent = await send(path);
  if (!sent) return false;
  onSent();
  return true;
}