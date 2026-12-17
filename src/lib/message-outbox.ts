/**
 * Offline/slow-network outbox for chat messages.
 *
 * Every outgoing message gets a client-generated UUID that is also used as
 * the database row id. Retrying an insert with the same id can therefore
 * never create a duplicate: the second insert conflicts and we treat the
 * message as already sent.
 */
export interface OutboxEntry {
  /** Client-generated UUID, also the messages.id in the database. */
  id: string;
  conversationId: string;
  senderId: string;
  kind: "text" | "image" | "file" | "voice" | "sticker" | "gif";
  /** Plain text body (encrypted at send time), null for media-only. */
  body: string | null;
  mediaUrl: string | null;
  fileName: string | null;
  durationSeconds: number | null;
  oneView: boolean;
  replyToId: string | null;
  createdAt: string;
  attempts: number;
}

const KEY = "sa-message-outbox-v1";

export function loadOutbox(storage: Pick<Storage, "getItem"> | null = safeStorage()): OutboxEntry[] {
  try {
    const raw = storage?.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (e): e is OutboxEntry =>
        !!e && typeof e === "object" && typeof (e as OutboxEntry).id === "string" &&
        typeof (e as OutboxEntry).conversationId === "string",
    );
  } catch {
    return [];
  }
}

export function saveOutbox(entries: OutboxEntry[], storage: Pick<Storage, "setItem"> | null = safeStorage()) {
  try {
    storage?.setItem(KEY, JSON.stringify(entries));
  } catch {
    /* storage full/blocked — in-memory retry still applies this session */
  }
}

export function upsertOutbox(entries: OutboxEntry[], entry: OutboxEntry): OutboxEntry[] {
  const rest = entries.filter((e) => e.id !== entry.id);
  return [...rest, entry].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export function removeFromOutbox(entries: OutboxEntry[], id: string): OutboxEntry[] {
  return entries.filter((e) => e.id !== id);
}

/** Backoff between automatic retries: 2s, 5s, 15s, then every 30s. */
export function retryDelayMs(attempts: number): number {
  if (attempts <= 1) return 2_000;
  if (attempts === 2) return 5_000;
  if (attempts === 3) return 15_000;
  return 30_000;
}

/** True when an insert error just means the row already exists (retry of a send that actually landed). */
export function isDuplicateInsert(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  return error.code === "23505" || /duplicate key|already exists/i.test(error.message ?? "");
}

function safeStorage(): Storage | null {
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch {
    return null;
  }
}
