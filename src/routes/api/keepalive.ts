import { createFileRoute } from "@tanstack/react-router";

// Daily keepalive ping (Vercel Cron) so the Supabase free project
// never pauses from inactivity. Light read-only query with the
// publishable key from env — no secrets in code.
export const Route = createFileRoute("/api/keepalive")({
  server: {
    handlers: {
      GET: async () => {
        const url = process.env["SUPABASE_URL"] ?? process.env["VITE_SUPABASE_URL"];
        const key =
          process.env["SUPABASE_PUBLISHABLE_KEY"] ?? process.env["VITE_SUPABASE_PUBLISHABLE_KEY"];
        if (!url || !key) {
          return Response.json({ ok: false, error: "missing env" }, { status: 500 });
        }
        try {
          const res = await fetch(`${url}/rest/v1/site_settings?select=id&limit=1`, {
            headers: { apikey: key, Authorization: `Bearer ${key}` },
          });
          return Response.json(
            { ok: res.ok, supabaseStatus: res.status, at: new Date().toISOString() },
            { status: res.ok ? 200 : 502 },
          );
        } catch (e) {
          return Response.json(
            { ok: false, error: e instanceof Error ? e.message : "fetch failed" },
            { status: 502 },
          );
        }
      },
    },
  },
});
