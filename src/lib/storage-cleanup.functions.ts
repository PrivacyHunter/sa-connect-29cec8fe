import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { selectPremiumRevokeCleanup, type StorageFile } from "./storage-cleanup-rules";

type Ctx = { supabase: any; userId: string };

async function report(client: any): Promise<StorageFile[]> {
  const { data, error } = await client.rpc("storage_file_report");
  if (error) throw new Error(error.message.includes("Staff") ? "Panel access denied" : error.message);
  return (data ?? []) as StorageFile[];
}

async function removeFiles(admin: any, files: StorageFile[]): Promise<number> {
  let removed = 0;
  for (const bucket of ["media", "avatars", "payments"]) {
    const names = files.filter((f) => f.bucket === bucket).map((f) => f.name);
    for (let i = 0; i < names.length; i += 100) {
      const r = await admin.storage.from(bucket).remove(names.slice(i, i + 100));
      if (r.error) throw r.error;
      removed += r.data?.length ?? 0;
    }
  }
  return removed;
}

/**
 * Delete one user's unused files (premium-revoke cleanup). Referenced files,
 * chat wallpapers, payment proofs and uploads younger than 24h are always
 * kept — see selectPremiumRevokeCleanup. With dryRun, only lists what would
 * be deleted and touches nothing.
 */
export async function cleanupUserUnusedFiles(
  admin: any,
  opts: { userId: string; actorId: string; dryRun?: boolean },
): Promise<{ removed: number; files: { bucket: string; name: string }[] }> {
  const files = selectPremiumRevokeCleanup(await report(admin), opts.userId);
  const list = files.map((f) => ({ bucket: f.bucket, name: f.name }));
  if (opts.dryRun || !files.length) return { removed: 0, files: list };
  const removed = await removeFiles(admin, files);
  await admin.from("admin_audit").insert({ actor_id: opts.actorId, target_id: opts.userId, action: `premium_revoke_cleanup:${removed}` });
  return { removed, files: list };
}

/** Staff: every file in app storage, with whether app data still uses it. */
export const getStorageReport = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  return { files: await report((context as Ctx).supabase) };
});

/** Staff: permanently delete files no app data points to (older than 24h, chat wallpapers kept). */
export const cleanupStorage = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const files = (await report((context as Ctx).supabase)).filter((f) => f.removable);
  if (!files.length) return { removed: 0 };
  const { supabaseAdmin: admin } = await import("@/integrations/supabase/client.server");
  const removed = await removeFiles(admin, files);
  await admin.from("admin_audit").insert({ actor_id: (context as Ctx).userId, action: `storage_cleanup:${removed}` });
  return { removed };
});

/** Staff dry-run: files that premium-revoke cleanup would delete for a user. Deletes nothing. */
export const previewUserStorageCleanup = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ userId: z.string().uuid() }))
  .handler(async ({ context, data }) => {
    // report() enforces the staff check inside the RPC for signed-in callers.
    const files = selectPremiumRevokeCleanup(await report((context as Ctx).supabase), data.userId);
    return { files: files.map((f) => ({ bucket: f.bucket, name: f.name, size: f.size })) };
  });
