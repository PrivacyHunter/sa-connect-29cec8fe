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

/** Most attachments that can sit in the chat preview tray at once. */
export const MAX_PENDING_ATTACHMENTS = 10;

export function attachmentKind(file: File): "image" | "file" {
  return file.type.startsWith("image/") ? "image" : "file";
}

/**
 * Give videos a filename extension the chat player recognises. Camera and
 * clipboard captures often arrive extension-less (or with a codec suffix in
 * the MIME type), which would otherwise render as a plain file download.
 */
export function normalizeAttachmentFile(file: File): File {
  if (!file.type.startsWith("video/")) return file;
  const mime = file.type.split(";")[0]?.toLowerCase() ?? "";
  const extensionByMime: Record<string, string> = {
    "video/mp4": "mp4",
    "video/webm": "webm",
    "video/quicktime": "mov",
    "video/x-m4v": "m4v",
  };
  const supportedExtensions = new Set(["mp4", "webm", "mov", "m4v"]);
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  const fallbackExtension = extensionByMime[mime];
  if (supportedExtensions.has(extension) || !fallbackExtension) return file;
  const baseName = file.name.replace(/\.[^.]+$/, "") || "video";
  return new File([file], `${baseName}.${fallbackExtension}`, { type: file.type });
}

const EXTENSION_BY_MIME: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
  "image/avif": "avif",
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
  "video/x-m4v": "m4v",
};

/** Clipboard captures usually share one generic name ("image.png"). */
function renamePastedFile(file: File, index: number, now: number): File {
  const generic = !file.name || /^(image|video|file)(\.[^.]+)?$/i.test(file.name);
  if (!generic) return file;
  const mime = file.type.split(";")[0]?.toLowerCase() ?? "";
  const extension = EXTENSION_BY_MIME[mime] ?? file.name.split(".").pop()?.toLowerCase() ?? "bin";
  const prefix = file.type.startsWith("video/") ? "pasted-video" : "pasted-photo";
  return new File([file], `${prefix}-${now}-${index + 1}.${extension}`, { type: file.type });
}

/**
 * Every photo/video carried by a paste event, in clipboard order. Prefers
 * `items` (present for screenshots/copied images) and falls back to `files`
 * (copied files in some browsers); the two lists duplicate each other, so
 * they are never merged. Returns [] for a plain-text paste.
 */
export function clipboardMediaFiles(
  data: Pick<DataTransfer, "items" | "files"> | null | undefined,
  now: number = Date.now(),
): File[] {
  if (!data) return [];
  const fromItems = Array.from(data.items ?? [])
    .filter((item) => item.kind === "file")
    .map((item) => item.getAsFile())
    .filter(
      (file): file is File =>
        !!file && (file.type.startsWith("image/") || file.type.startsWith("video/")),
    );
  const files = fromItems.length
    ? fromItems
    : Array.from(data.files ?? []).filter(
        (file) => file.type.startsWith("image/") || file.type.startsWith("video/"),
      );
  return files.map((file, index) => renamePastedFile(file, index, now));
}
