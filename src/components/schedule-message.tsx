import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { CalendarClock, Clock, Pencil, Send, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import {
  formatScheduleTime,
  listScheduled,
  removeScheduled,
  sendScheduledNow,
  subscribeScheduled,
  updateScheduled,
  type ScheduledMessage,
} from "@/lib/scheduled-messages";
import { toast } from "sonner";

export const LONG_PRESS_MS = 3000;

/**
 * Send button with schedule-on-hold: tap = send now, hold 3 seconds
 * (progress ring fills) = open the schedule picker instead of sending.
 * Works with touch and mouse; keyboard Enter/Space sends normally.
 */
export function LongPressSendButton({
  onSend,
  onLongPress,
  disabled,
  busy,
  label = "Send — hold 3 seconds to schedule",
  className,
  children,
}: {
  onSend: () => void;
  onLongPress: () => void;
  disabled?: boolean;
  busy?: boolean;
  label?: string;
  className?: string;
  children: ReactNode;
}) {
  const [progress, setProgress] = useState(0);
  const rafRef = useRef<number | null>(null);
  const startRef = useRef(0);
  const firedRef = useRef(false);
  const pressingRef = useRef(false);

  function stopRaf() {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
  }

  function begin(e: ReactPointerEvent) {
    if (disabled || busy) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    pressingRef.current = true;
    firedRef.current = false;
    startRef.current = performance.now();
    const step = () => {
      if (!pressingRef.current) return;
      const p = Math.min(1, (performance.now() - startRef.current) / LONG_PRESS_MS);
      setProgress(p);
      if (p >= 1) {
        firedRef.current = true;
        pressingRef.current = false;
        setProgress(0);
        navigator.vibrate?.(40);
        onLongPress();
        return;
      }
      rafRef.current = requestAnimationFrame(step);
    };
    rafRef.current = requestAnimationFrame(step);
  }

  function end() {
    pressingRef.current = false;
    stopRaf();
    setProgress(0);
  }

  useEffect(() => stopRaf, []);

  const R = 15;
  const C = 2 * Math.PI * R;
  return (
    <span className="relative inline-flex shrink-0">
      <Button
        type="button"
        disabled={disabled || busy}
        aria-label={label}
        title="Tap to send · hold 3 seconds to schedule"
        className={cn("touch-none select-none [-webkit-touch-callout:none]", className)}
        onPointerDown={begin}
        onPointerUp={end}
        onPointerLeave={end}
        onPointerCancel={end}
        onContextMenu={(e) => e.preventDefault()}
        onClick={(e) => {
          if (firedRef.current) {
            e.preventDefault();
            firedRef.current = false;
            return;
          }
          onSend();
        }}
      >
        {children}
      </Button>
      {progress > 0 && (
        <svg className="pointer-events-none absolute inset-0 m-auto h-9 w-9 -rotate-90" viewBox="0 0 36 36" aria-hidden>
          <circle cx="18" cy="18" r={R} fill="none" strokeWidth="3" className="stroke-border" />
          <circle
            cx="18"
            cy="18"
            r={R}
            fill="none"
            strokeWidth="3"
            strokeLinecap="round"
            className="stroke-gold"
            strokeDasharray={C}
            strokeDashoffset={C * (1 - progress)}
          />
        </svg>
      )}
    </span>
  );
}

function toLocalInputValue(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function SchedulePickerDialog({
  open,
  onOpenChange,
  preview,
  initialAt,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  preview: string;
  initialAt?: number;
  onConfirm: (sendAt: number) => void | Promise<void>;
}) {
  const [value, setValue] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) setValue(toLocalInputValue(initialAt ?? Date.now() + 3_600_000));
  }, [open, initialAt]);

  const quick: { label: string; at: () => number }[] = [
    { label: "In 1 hour", at: () => Date.now() + 3_600_000 },
    {
      label: "Tonight 8 PM",
      at: () => {
        const d = new Date();
        d.setHours(20, 0, 0, 0);
        if (d.getTime() <= Date.now()) d.setDate(d.getDate() + 1);
        return d.getTime();
      },
    },
    {
      label: "Tomorrow 9 AM",
      at: () => {
        const d = new Date(Date.now() + 86_400_000);
        d.setHours(9, 0, 0, 0);
        return d.getTime();
      },
    },
  ];

  async function confirm() {
    const ts = new Date(value).getTime();
    if (!ts || ts <= Date.now()) {
      toast.error("Choose a future date and time");
      return;
    }
    setSaving(true);
    try {
      await onConfirm(ts);
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CalendarClock className="h-5 w-5 text-gold" /> Schedule message
          </DialogTitle>
          <DialogDescription className="truncate">{preview}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {quick.map((q) => (
              <Button key={q.label} type="button" size="sm" variant="secondary" onClick={() => setValue(toLocalInputValue(q.at()))}>
                {q.label}
              </Button>
            ))}
          </div>
          <Input
            type="datetime-local"
            aria-label="Send date and time"
            value={value}
            min={toLocalInputValue(Date.now() + 60_000)}
            onChange={(e) => setValue(e.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            The message sends automatically at this time while SA Connect is open or running in the background.
          </p>
        </div>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" disabled={saving} onClick={confirm}>
            <Clock className="mr-1.5 h-4 w-4" /> Schedule
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function ScheduledListDialog({
  open,
  onOpenChange,
  conversationId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  conversationId: string;
}) {
  const [items, setItems] = useState<ScheduledMessage[]>([]);
  const [editing, setEditing] = useState<ScheduledMessage | null>(null);

  useEffect(() => {
    if (!open) return;
    const load = () => void listScheduled(conversationId).then(setItems);
    load();
    return subscribeScheduled(load);
  }, [open, conversationId]);

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CalendarClock className="h-5 w-5 text-gold" /> Scheduled messages
            </DialogTitle>
            <DialogDescription>These send automatically at their set time.</DialogDescription>
          </DialogHeader>
          {items.length === 0 ? (
            <p className="py-4 text-center text-sm text-muted-foreground">
              Nothing scheduled. Hold the send button for 3 seconds to schedule a message.
            </p>
          ) : (
            <ul className="max-h-80 space-y-2 overflow-y-auto">
              {items.map((m) => (
                <li key={m.id} className="flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm">{m.preview}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatScheduleTime(m.sendAt)}
                      {m.error ? ` · retrying (${m.error})` : ""}
                    </p>
                  </div>
                  <Button type="button" size="icon" variant="ghost" aria-label="Send now" title="Send now"
                    onClick={() => void sendScheduledNow(m).then((ok) => ok && toast.success("Message sent"))}>
                    <Send className="h-4 w-4" />
                  </Button>
                  <Button type="button" size="icon" variant="ghost" aria-label="Change time" title="Change time"
                    onClick={() => setEditing(m)}>
                    <Pencil className="h-4 w-4" />
                  </Button>
                  <Button type="button" size="icon" variant="ghost" aria-label="Cancel scheduled message" title="Cancel"
                    onClick={() => void removeScheduled(m.id).then(() => toast.success("Scheduled message cancelled"))}>
                    <Trash2 className="h-4 w-4 text-destructive" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              <X className="mr-1 h-4 w-4" /> Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {editing && (
        <SchedulePickerDialog
          open
          onOpenChange={(o) => !o && setEditing(null)}
          preview={editing.preview}
          initialAt={editing.sendAt}
          onConfirm={async (ts) => {
            await updateScheduled(editing.id, { sendAt: ts, error: undefined });
            toast.success(`Rescheduled for ${formatScheduleTime(ts)}`);
          }}
        />
      )}
    </>
  );
}

/** Small clock button with count badge for the composer. */
export function ScheduledCountButton({ conversationId, onClick }: { conversationId: string; onClick: () => void }) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    const load = () => void listScheduled(conversationId).then((l) => setCount(l.length));
    load();
    return subscribeScheduled(load);
  }, [conversationId]);
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className="relative"
      aria-label={count ? `${count} scheduled messages` : "Scheduled messages"}
      title="Scheduled messages"
      onClick={onClick}
    >
      <CalendarClock className={cn("h-5 w-5", count > 0 && "text-gold")} />
      {count > 0 && (
        <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-gold px-1 text-[10px] font-bold text-black">
          {count}
        </span>
      )}
    </Button>
  );
}
