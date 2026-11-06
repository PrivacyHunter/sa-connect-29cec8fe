import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, Loader2, ShieldCheck, ScanEye } from "lucide-react";
import { checkPhotoPrivacy } from "@/lib/photo-privacy.functions";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type Result = { summary: string; findings: { type: string; detail: string; risk: "low" | "medium" | "high" }[] };

/** Shrink a photo to a JPEG data URL so it uploads quickly for the check. */
async function toDataUrl(file: File, max = 1600): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.85);
}

const LABEL: Record<string, string> = { face: "Face", name: "Name", phone: "Phone number", email: "Email", address: "Address", id_document: "ID document", card_or_bank: "Card / bank details", license_plate: "Number plate", location: "Location", other: "Other" };

/** Check selected photos for visible personal info before posting. */
export function PhotoPrivacyCheck({ files }: { files: File[] }) {
  const check = useServerFn(checkPhotoPrivacy);
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<{ name: string; result?: Result; error?: string }[] | null>(null);

  async function run() {
    setBusy(true);
    const out: { name: string; result?: Result; error?: string }[] = [];
    for (const f of files) {
      try {
        const r = await check({ data: { image: await toDataUrl(f) } });
        out.push(r.ok ? { name: f.name, result: r.result } : { name: f.name, error: r.error });
        if (!r.ok) break; // stop on errors like credits or rate limits
      } catch (e) {
        out.push({ name: f.name, error: e instanceof Error ? e.message : "Check failed" });
        break;
      }
    }
    setResults(out);
    setBusy(false);
  }

  if (!files.length) return null;
  return (
    <div className="space-y-2 rounded-xl border border-border bg-secondary/40 p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">Check your photo for faces, numbers, addresses or IDs before sharing.</p>
        <Button size="sm" variant="secondary" disabled={busy} onClick={run}>
          {busy ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <ScanEye className="mr-1 h-4 w-4" />}
          {results ? "Check again" : "Check privacy"}
        </Button>
      </div>
      {results?.map((r, i) => (
        <div key={i} className="text-sm">
          {files.length > 1 && <p className="text-xs font-medium">Photo {i + 1}</p>}
          {r.error ? <p className="text-destructive">{r.error}</p> : r.result && (
            r.result.findings.length === 0 ? (
              <p className="flex items-center gap-1.5 text-primary"><ShieldCheck className="h-4 w-4" /> No personal information spotted.</p>
            ) : (
              <div>
                <p className="flex items-center gap-1.5 font-medium"><AlertTriangle className="h-4 w-4 text-gold" />{r.result.summary}</p>
                <ul className="mt-1 space-y-0.5 pl-5 text-xs">
                  {r.result.findings.map((f, j) => (
                    <li key={j} className="list-disc"><span className={cn("font-semibold", f.risk === "high" ? "text-destructive" : f.risk === "medium" ? "text-gold" : "")}>{LABEL[f.type] ?? f.type}</span> — {f.detail}</li>
                  ))}
                </ul>
                <p className="mt-1 text-xs text-muted-foreground">You can still post, or remove the photo and pick another.</p>
              </div>
            )
          )}
        </div>
      ))}
    </div>
  );
}
