import { useRef, useState } from "react";
import ReactCrop, { type PixelCrop, type PercentCrop } from "react-image-crop";
import "react-image-crop/dist/ReactCrop.css";
import { toast } from "sonner";
import { Crop, Scissors } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { trimVideo } from "@/lib/video-trim";

export function AttachmentEditor({ file, url, onApply, onClose }: { file: File; url: string; onApply: (file: File) => void; onClose: () => void }) {
  const image = useRef<HTMLImageElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [crop, setCrop] = useState<PercentCrop>({ unit: "%", x: 0, y: 0, width: 100, height: 100 });
  const [pixels, setPixels] = useState<PixelCrop>();
  const [duration, setDuration] = useState(0);
  const [start, setStart] = useState(0);
  const [end, setEnd] = useState(0);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const isImage = file.type.startsWith("image/");
  async function apply() {
    setBusy(true);
    try {
      if (isImage) {
        const img = image.current;
        if (!img) return;
        const bounds = pixels ?? { x: 0, y: 0, width: img.width, height: img.height };
        const scaleX = img.naturalWidth / img.width;
        const scaleY = img.naturalHeight / img.height;
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(bounds.width * scaleX));
        canvas.height = Math.max(1, Math.round(bounds.height * scaleY));
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("Photo cropping is unavailable");
        ctx.drawImage(img, bounds.x * scaleX, bounds.y * scaleY, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error("Could not crop photo")), "image/png"));
        onApply(new File([blob], `${file.name.replace(/\.[^.]+$/, "")}-cropped.png`, { type: "image/png" }));
      } else {
        if (!(end > start && start >= 0 && end <= duration)) throw new Error("Choose a valid start and end time");
        onApply(await trimVideo(file, start, end, setProgress));
      }
      onClose();
    } catch (error) { toast.error(error instanceof Error ? error.message : "Could not prepare attachment"); }
    finally { setBusy(false); }
  }
  return <Dialog open onOpenChange={open => { if (!open && !busy) onClose(); }}><DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl"><DialogHeader><DialogTitle>{isImage ? "Crop photo" : "Trim video"}</DialogTitle></DialogHeader>
    {isImage ? <ReactCrop crop={crop} onChange={(_, percent) => setCrop(percent)} onComplete={setPixels}><img ref={image} src={url} alt="Crop selection" className="max-h-96 w-auto" /></ReactCrop> : <>
      <video ref={video} src={url} controls className="max-h-80 w-full" onLoadedMetadata={e => { const length = e.currentTarget.duration; if (Number.isFinite(length)) { setDuration(length); setEnd(length); } }} onTimeUpdate={e => { if (e.currentTarget.currentTime > end && end > 0) { e.currentTarget.pause(); e.currentTarget.currentTime = start; } }} />
      <div className="grid grid-cols-2 gap-4"><label className="space-y-2 text-sm">Start (seconds)<Input aria-label="Trim start seconds" type="number" step="0.1" min={0} max={end} value={start} onChange={e => { const n = Number(e.target.value); setStart(n); if (video.current) video.current.currentTime = n; }} /></label><label className="space-y-2 text-sm">End (seconds)<Input aria-label="Trim end seconds" type="number" step="0.1" min={start} max={duration} value={end} onChange={e => setEnd(Number(e.target.value))} /></label></div>
      <p className="text-sm text-muted-foreground">Selected: {Math.max(0, end - start).toFixed(1)} seconds · Total: {duration.toFixed(1)} seconds</p>
    </>}
    <div className="flex justify-end gap-2"><Button variant="ghost" disabled={busy} onClick={onClose}>Cancel</Button><Button disabled={busy || (!isImage && (!duration || end <= start))} onClick={apply}>{isImage ? <Crop className="mr-2 h-4 w-4" /> : <Scissors className="mr-2 h-4 w-4" />}{busy ? `Processing ${progress}%` : "Apply"}</Button></div>
  </DialogContent></Dialog>;
}