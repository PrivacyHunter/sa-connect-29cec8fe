import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

type Ctx = { supabase: any; userId: string };

async function report(ctx: Ctx) {
  const { data, error } = await ctx.supabase.rpc("storage_file_report");
  if (error) throw new Error(error.message.includes("Staff") ? "Panel access denied" : error.message);
  return (data ?? []) as { bucket: string; name: string; size: number; created_at: string; owner: string | null; linked: boolean; removable: boolean }[];
}

/** Staff: every file in app storage, with whether app data still uses it. */
export const getStorageReport = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  return { files: await report(context as Ctx) };
});

/** Staff: permanently delete files no app data points to (older than 24h, chat wallpapers kept). */
export const cleanupStorage = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const files = (await report(context as Ctx)).filter((f) => f.removable);
  if (!files.length) return { removed: 0 };
  const { supabaseAdmin: admin } = await import("@/integrations/supabase/client.server");
  let removed = 0;
  for (const bucket of ["media", "avatars", "payments"]) {
    const names = files.filter((f) => f.bucket === bucket).map((f) => f.name);
    for (let i = 0; i < names.length; i += 100) {
      const r = await admin.storage.from(bucket).remove(names.slice(i, i + 100));
      if (r.error) throw r.error;
      removed += r.data?.length ?? 0;
    }
  }
  await admin.from("admin_audit").insert({ actor_id: (context as Ctx).userId, action: `storage_cleanup:${removed}` });
  return { removed };
});
