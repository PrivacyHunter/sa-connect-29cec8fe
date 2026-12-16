/** Pure storage-cleanup rules: which files may be deleted, and for whom. */

export type StorageFile = {
  bucket: string;
  name: string;
  size: number;
  created_at: string;
  owner: string | null;
  linked: boolean;
  removable: boolean;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const STORAGE_GRACE_MS = 24 * 60 * 60 * 1000;

/**
 * Uploads live under `<userId>/...` (see uploadFile in lib/media.ts), so the
 * owner is recoverable from the path when storage.objects.owner is null.
 * Returns null when ownership cannot be proven — such files are never
 * auto-deleted for a specific user.
 */
export function ownerOfFile(file: Pick<StorageFile, "name" | "owner">): string | null {
  const prefix = file.name.split("/")[0] ?? "";
  const fromPath = UUID.test(prefix) ? prefix : null;
  if (file.owner && fromPath && file.owner !== fromPath) return null; // conflicting evidence: keep
  return file.owner ?? fromPath;
}

/** Chat wallpapers are referenced only from the device's localStorage, never from app data. */
export function isWallpaper(file: Pick<StorageFile, "name">): boolean {
  return /(^|\/)wallpaper-/.test(file.name);
}

/**
 * Files safe to delete when a user's premium is revoked: proven to belong to
 * that user, referenced by no app data (posts/messages/profile/avatar/etc.,
 * as computed by the storage_file_report RPC), past the 24h upload grace
 * period, and not a chat wallpaper. Payment-proof uploads are excluded —
 * they are financial records and stay for staff review/manual cleanup.
 * Anything ambiguous is kept.
 */
export function selectPremiumRevokeCleanup(files: StorageFile[], userId: string, now: number = Date.now()): StorageFile[] {
  if (!UUID.test(userId)) return [];
  return files.filter((f) => {
    if (f.bucket === "payments") return false;
    if (f.linked || !f.removable) return false;
    if (isWallpaper(f)) return false;
    const created = Date.parse(f.created_at);
    if (!Number.isFinite(created) || now - created < STORAGE_GRACE_MS) return false;
    return ownerOfFile(f) === userId;
  });
}
