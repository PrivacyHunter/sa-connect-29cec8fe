import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

// ~7.5 MB of base64; the browser downsizes photos before sending.
const input = z.object({ image: z.string().regex(/^data:image\/(png|jpeg|webp|gif);base64,/).max(10_000_000) });

/** Signed-in members ask the AI to list personal info visible in a photo before posting. */
export const checkPhotoPrivacy = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => input.parse(d))
  .handler(async ({ data }) => {
    const { analyzePhoto } = await import("./photo-privacy.server");
    try {
      return { ok: true as const, result: await analyzePhoto(data.image) };
    } catch (e) {
      console.error("photo privacy check failed", e);
      return { ok: false as const, error: e instanceof Error ? e.message : "Check failed" };
    }
  });
