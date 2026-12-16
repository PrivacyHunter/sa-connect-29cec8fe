/**
 * Scheduled messages — device-local queue (IndexedDB).
 *
 * Media is uploaded to storage when the message is scheduled and text is
 * stored already E2EE-encrypted, so sending at the due time is a single
 * `messages` insert. The queue is processed while the app is open or running
 * in the background (the Android shell keeps the WebView alive); if the app
 * is fully closed/force-stopped, due messages send on next launch.
 */
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

export type ScheduledMessage = {
  id: string;
  conversationId: string;
  senderId: string;
  kind: "text" | "image" | "file" | "voice";
  /** E2EE ciphertext for text, null for media. */
  body: string | null;
  /** Short local-only label shown in the scheduled list. */
  preview: string;
  mediaPath: string | null;
  fileName: string | null;
  durationSeconds: number | null;
  oneView: boolean;
  replyToId: string | null;
  sendAt: number;
  createdAt: number;
  error?: string | undefined;
};

const DB_NAME = "sa-connect-scheduled";
const STORE = "scheduled_messages";
const EVENT = "scheduled-messages-changed";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE, { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const req = run(t.objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    t.oncomplete = () => db.close();
  });
}

function emitChanged() {
  window.dispatchEvent(new CustomEvent(EVENT));
}

export function subscribeScheduled(cb: () => void): () => void {
  window.addEventListener(EVENT, cb);
  return () => window.removeEventListener(EVENT, cb);
}

export async function addScheduled(item: Omit<ScheduledMessage, "id" | "createdAt">): Promise<ScheduledMessage> {
  const full: ScheduledMessage = {
    ...item,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
    createdAt: Date.now(),
  };
  await tx("readwrite", (s) => s.put(full));
  emitChanged();
  return full;
}

export async function listScheduled(conversationId?: string): Promise<ScheduledMessage[]> {
  const all = await tx<ScheduledMessage[]>("readonly", (s) => s.getAll() as IDBRequest<ScheduledMessage[]>);
  return all
    .filter((m) => !conversationId || m.conversationId === conversationId)
    .sort((a, b) => a.sendAt - b.sendAt);
}

export async function removeScheduled(id: string): Promise<void> {
  await tx("readwrite", (s) => s.delete(id));
  emitChanged();
}

export async function updateScheduled(id: string, patch: Partial<ScheduledMessage>): Promise<void> {
  const all = await listScheduled();
  const item = all.find((m) => m.id === id);
  if (!item) return;
  await tx("readwrite", (s) => s.put({ ...item, ...patch }));
  emitChanged();
}

/** Insert one scheduled message into the chat now. Returns true on success. */
export async function sendScheduledNow(item: ScheduledMessage): Promise<boolean> {
  const { error } = await supabase.from("messages").insert({
    conversation_id: item.conversationId,
    sender_id: item.senderId,
    body: item.body,
    kind: item.kind,
    media_url: item.mediaPath,
    file_name: item.fileName,
    duration_seconds: item.durationSeconds,
    one_view: item.oneView,
    reply_to_id: item.replyToId,
  });
  if (error) {
    await updateScheduled(item.id, { error: error.message, sendAt: Date.now() + 60_000 });
    return false;
  }
  await removeScheduled(item.id);
  return true;
}

let processing = false;

/**
 * Start the due-message processor. Call once globally (ChatNotifier).
 * Checks every 10s, on launch, and when the app returns to foreground.
 */
export function startScheduledProcessor(meId: string, onSent?: (conversationId: string) => void): () => void {
  const tick = async () => {
    if (processing) return;
    processing = true;
    try {
      const due = (await listScheduled()).filter((m) => m.senderId === meId && m.sendAt <= Date.now());
      for (const item of due) {
        const ok = await sendScheduledNow(item);
        if (ok) {
          toast.success("Scheduled message sent");
          onSent?.(item.conversationId);
        } else {
          toast.error("Scheduled message could not send — will retry in a minute");
        }
      }
    } catch {
      /* IndexedDB unavailable — retry next tick */
    } finally {
      processing = false;
    }
  };
  void tick();
  const iv = window.setInterval(() => void tick(), 10_000);
  const onVisible = () => {
    if (!document.hidden) void tick();
  };
  document.addEventListener("visibilitychange", onVisible);
  const unsub = subscribeScheduled(() => void tick());
  return () => {
    window.clearInterval(iv);
    document.removeEventListener("visibilitychange", onVisible);
    unsub();
  };
}

export function formatScheduleTime(ts: number): string {
  const d = new Date(ts);
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  const tomorrow = new Date(today.getTime() + 86_400_000).toDateString() === d.toDateString();
  const time = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  if (sameDay) return `Today ${time}`;
  if (tomorrow) return `Tomorrow ${time}`;
  return `${d.toLocaleDateString([], { day: "numeric", month: "short" })} ${time}`;
}
