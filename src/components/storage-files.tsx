import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { HardDrive, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { cleanupStorage, getStorageReport } from "@/lib/storage-cleanup.functions";
import { ownerOfFile } from "@/lib/storage-cleanup-rules";
import { Button } from "@/components/ui/button";

const AUTO_KEY = "storage-auto-cleanup-at";
const DAY = 24 * 60 * 60 * 1000;

function size(n: number) {
  if (n > 1e6) return `${(n / 1e6).toFixed(1)} MB`;
  if (n > 1e3) return `${Math.round(n / 1e3)} KB`;
  return `${n} B`;
}

export function StorageFiles({ emailFor, search = "" }: { emailFor: (id: string | null) => string; search?: string }) {
  const load = useServerFn(getStorageReport);
  const clean = useServerFn(cleanupStorage);
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<"all" | "linked" | "unlinked">("all");
  const q = useQuery({ queryKey: ["storage-report"], queryFn: () => load() });
  const autoRan = useRef(false);

  async function run(auto: boolean) {
    setBusy(true);
    try {
      const r = await clean();
      localStorage.setItem(AUTO_KEY, String(Date.now()));
      if (!auto || r.removed) toast.success(r.removed ? `Removed ${r.removed} unused file${r.removed === 1 ? "" : "s"}` : "No unused files to remove");
      await qc.invalidateQueries({ queryKey: ["storage-report"] });
    } catch (e) {
      if (!auto) toast.error(e instanceof Error ? e.message : "Cleanup failed");
    } finally {
      setBusy(false);
    }
  }

  // Automatic cleanup: runs at most once a day whenever staff open this list.
  useEffect(() => {
    if (autoRan.current) return;
    autoRan.current = true;
    const last = Number(localStorage.getItem(AUTO_KEY) ?? 0);
    if (Date.now() - last > DAY) void run(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const files = q.data?.files ?? [];
  const q2 = search.trim().toLowerCase();
  const shown = files.filter((f) => (filter === "all" || (filter === "linked" ? f.linked : !f.linked)) && (!q2 || f.name.toLowerCase().includes(q2) || f.bucket.includes(q2) || emailFor(ownerOfFile(f)).toLowerCase().includes(q2)));
  const total = files.reduce((s, f) => s + Number(f.size), 0);
  const unused = files.filter((f) => f.removable).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-6 rounded-2xl border border-border bg-card p-5">
        <HardDrive className="h-8 w-8 text-gold" />
        <div><span className="text-2xl font-bold">{files.length}</span><p className="text-xs text-muted-foreground">Files stored · {size(total)}</p></div>
        <div><span className="text-2xl font-bold">{files.filter((f) => f.linked).length}</span><p className="text-xs text-muted-foreground">In use</p></div>
        <div><span className="text-2xl font-bold">{unused}</span><p className="text-xs text-muted-foreground">Unused (ready to remove)</p></div>
        <Button className="ml-auto" variant="destructive" disabled={busy || !unused} onClick={() => { if (window.confirm(`Permanently delete ${unused} unused file(s)?`)) void run(false); }}>
          {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Trash2 className="mr-2 h-4 w-4" />}Clean up now
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">Unused files are removed automatically once a day while staff use the panel, and a member's unused files are also removed when their Premium is revoked. Files still used anywhere, new uploads (24 hours) and chat wallpapers are always kept; Premium-revoke cleanup also keeps payment proofs.</p>
      <div className="flex gap-2">
        {(["all", "linked", "unlinked"] as const).map((f) => (
          <Button key={f} size="sm" variant={filter === f ? "default" : "secondary"} onClick={() => setFilter(f)}>{f === "all" ? "All" : f === "linked" ? "In use" : "Not linked"}</Button>
        ))}
      </div>
      {q.isLoading ? <Loader2 className="mx-auto h-6 w-6 animate-spin" /> : q.error ? <p className="text-destructive">{(q.error as Error).message}</p> : (
        <div className="divide-y divide-border">
          {shown.map((f) => (
            <div key={`${f.bucket}/${f.name}`} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
              <div className="min-w-0"><p className="break-all font-medium" title={f.name}>{f.name.split("/").pop()}</p><p className="text-xs text-muted-foreground">{f.bucket} · {size(Number(f.size))} · {emailFor(ownerOfFile(f))} · {new Date(f.created_at).toLocaleString()}</p></div>
              <span className={f.linked ? "text-xs text-primary" : "text-xs text-destructive"}>{f.linked ? "In use" : f.removable ? "Unused" : "Not linked yet"}</span>
            </div>
          ))}
          {!shown.length && <p className="py-12 text-center text-muted-foreground">No files here.</p>}
        </div>
      )}
    </div>
  );
}
