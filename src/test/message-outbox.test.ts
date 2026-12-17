import { describe, expect, it } from "vitest";
import {
  isDuplicateInsert,
  loadOutbox,
  removeFromOutbox,
  retryDelayMs,
  saveOutbox,
  upsertOutbox,
  type OutboxEntry,
} from "@/lib/message-outbox";

const entry = (id: string, createdAt: string): OutboxEntry => ({
  id,
  conversationId: "c1",
  senderId: "u1",
  kind: "text",
  body: "hi",
  mediaUrl: null,
  fileName: null,
  durationSeconds: null,
  oneView: false,
  replyToId: null,
  createdAt,
  attempts: 0,
});

describe("message outbox", () => {
  it("upserts without duplicating the same client id and keeps order", () => {
    let box = upsertOutbox([], entry("b", "2026-12-17T10:00:02Z"));
    box = upsertOutbox(box, entry("a", "2026-12-17T10:00:01Z"));
    box = upsertOutbox(box, { ...entry("a", "2026-12-17T10:00:01Z"), attempts: 2 });
    expect(box.map((e) => e.id)).toEqual(["a", "b"]);
    expect(box[0]?.attempts).toBe(2);
  });

  it("removes sent entries", () => {
    expect(removeFromOutbox([entry("a", "t")], "a")).toEqual([]);
  });

  it("round-trips through storage and survives corrupt data", () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    };
    saveOutbox([entry("a", "t")], storage);
    expect(loadOutbox(storage)).toHaveLength(1);
    store.set("sa-message-outbox-v1", "{broken");
    expect(loadOutbox(storage)).toEqual([]);
  });

  it("backs off retries and caps at 30s", () => {
    expect(retryDelayMs(1)).toBe(2_000);
    expect(retryDelayMs(3)).toBe(15_000);
    expect(retryDelayMs(99)).toBe(30_000);
  });

  it("treats unique-violation as already sent", () => {
    expect(isDuplicateInsert({ code: "23505" })).toBe(true);
    expect(isDuplicateInsert({ message: "duplicate key value" })).toBe(true);
    expect(isDuplicateInsert({ code: "42501", message: "permission denied" })).toBe(false);
    expect(isDuplicateInsert(null)).toBe(false);
  });
});
