import { expect, it } from "vitest";
import { canEditMessage } from "@/lib/chat-rules";
const message = { sender_id: "alice", created_at: "2026-11-02T07:00:00Z", kind: "text", deleted_for_everyone: false, one_view: false };
it("allows own text edits before 15 minutes and rejects them at the deadline", () => {
  expect(canEditMessage("alice", message, Date.parse("2026-11-02T07:14:59Z"))).toBe(true);
  expect(canEditMessage("alice", message, Date.parse("2026-11-02T07:15:00Z"))).toBe(false);
});
it("does not allow editing another member's message", () => {
  expect(canEditMessage("bob", message, Date.parse("2026-11-02T07:01:00Z"))).toBe(false);
});