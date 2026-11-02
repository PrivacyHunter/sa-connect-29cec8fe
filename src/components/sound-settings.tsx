import { useEffect, useRef, useState } from "react";
import { BellRing, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  getSoundPrefs,
  messageToneOptions,
  playMessageTone,
  ringtoneOptions,
  setSoundPrefs,
  startRingtoneById,
  type SoundPrefs,
} from "@/lib/notify";

/** Pick message tone + call ringtone. scope "default" = all chats, otherwise a conversation id. */
export function SoundSettings({ scope }: { scope: string }) {
  const isDefault = scope === "default";
  const [prefs, setPrefs] = useState<SoundPrefs>({});
  const [effective, setEffective] = useState({ message: "", ring: "" });
  const stopRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const p = getSoundPrefs(isDefault ? null : scope);
    setPrefs(isDefault ? { message: p.message, ring: p.ring } : p.custom);
    setEffective({ message: p.message, ring: p.ring });
    return () => stopRef.current?.();
  }, [scope, isDefault]);

  function update(next: SoundPrefs) {
    const clean: SoundPrefs = {};
    if (next.message) clean.message = next.message;
    if (next.ring) clean.ring = next.ring;
    setPrefs(clean);
    setSoundPrefs(scope, clean);
    const p = getSoundPrefs(isDefault ? null : scope);
    setEffective({ message: p.message, ring: p.ring });
  }

  function previewRing() {
    stopRef.current?.();
    const stop = startRingtoneById(effective.ring);
    stopRef.current = stop;
    setTimeout(() => { stop(); if (stopRef.current === stop) stopRef.current = null; }, 3500);
  }

  const select = "h-9 flex-1 rounded-md border border-input bg-background px-2 text-sm";
  return (
    <div className="space-y-3">
      <p className="flex items-center gap-2 text-sm font-semibold"><BellRing className="h-4 w-4 text-gold" /> {isDefault ? "Default sounds" : "Sounds for this chat"}</p>
      <label className="block space-y-1 text-sm">
        <span className="text-muted-foreground">Message notification</span>
        <span className="flex gap-2">
          <select className={select} value={prefs.message ?? ""} onChange={(e) => update({ ...prefs, message: e.target.value })} aria-label="Message tone">
            {!isDefault && <option value="">Use default</option>}
            {messageToneOptions.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
          <Button type="button" size="icon" variant="outline" aria-label="Play message tone" onClick={() => playMessageTone(effective.message)}><Play className="h-4 w-4" /></Button>
        </span>
      </label>
      <label className="block space-y-1 text-sm">
        <span className="text-muted-foreground">Call ringtone</span>
        <span className="flex gap-2">
          <select className={select} value={prefs.ring ?? ""} onChange={(e) => update({ ...prefs, ring: e.target.value })} aria-label="Call ringtone">
            {!isDefault && <option value="">Use default</option>}
            {ringtoneOptions.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
          <Button type="button" size="icon" variant="outline" aria-label="Play ringtone" onClick={previewRing}><Play className="h-4 w-4" /></Button>
        </span>
      </label>
    </div>
  );
}
