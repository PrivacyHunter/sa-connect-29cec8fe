import { describe, expect, it } from "vitest";
import { canDeleteForEveryone, isOneViewExpired, isPremium, messageVisibleTo, oneViewReopenable, seenCountFor, tickState } from "@/lib/chat-rules";

describe("chat rules", () => {
  it("premium is active only while the subscription is valid", () => {
    expect(isPremium("2099-01-01T00:00:00Z")).toBe(true);
    expect(isPremium("2000-01-01T00:00:00Z")).toBe(false);
    expect(isPremium(null)).toBe(false);
    expect(isPremium(undefined)).toBe(false);
  });

  it("only the sender can delete a message for everyone", () => {
    expect(canDeleteForEveryone("user-a", "user-a")).toBe(true);
    expect(canDeleteForEveryone("user-b", "user-a")).toBe(false);
  });

  it("deleted-for-everyone messages stay visible to premium members only", () => {
    expect(messageVisibleTo(true, false)).toBe(false);
    expect(messageVisibleTo(true, true)).toBe(true);
    expect(messageVisibleTo(false, false)).toBe(true);
  });

  it("view-once media reopens only for premium members", () => {
    expect(oneViewReopenable(false, false)).toBe(true);
    expect(oneViewReopenable(true, false)).toBe(false);
    expect(oneViewReopenable(true, true)).toBe(true);
  });

  it("ticks progress sent → delivered → seen only when every other member qualifies", () => {
    expect(tickState(1, 0, 0)).toBe("sent");
    expect(tickState(1, 1, 0)).toBe("delivered");
    expect(tickState(1, 1, 1)).toBe("seen");
    // group: one of two members has not received it yet
    expect(tickState(2, 1, 0)).toBe("sent");
    expect(tickState(2, 2, 1)).toBe("delivered");
    expect(tickState(2, 2, 2)).toBe("seen");
  });
});

describe("seen receipts", () => {
  const msg = { created_at: "2026-01-01T10:00:00Z", message_views: null as { user_id: string }[] | null };
  const other = { user_id: "u2", last_read_at: null as string | null };

  it("a message counts as seen once the other member has a view row", () => {
    msg.message_views = [{ user_id: "u2" }];
    expect(seenCountFor(msg, [other])).toBe(1);
    expect(tickState(1, 1, seenCountFor(msg, [other]))).toBe("seen");
  });

  it("stays delivered until the other member's view arrives", () => {
    msg.message_views = [];
    expect(seenCountFor(msg, [other])).toBe(0);
    expect(tickState(1, 1, seenCountFor(msg, [other]))).toBe("delivered");
  });

  it("a clock-skewed device timestamp cannot unsee a recorded view", () => {
    // Reader's device clock is behind the server: last_read_at predates the message,
    // but the view row still makes the tick gold.
    msg.message_views = [{ user_id: "u2" }];
    expect(seenCountFor(msg, [{ user_id: "u2", last_read_at: "2026-01-01T09:00:00Z" }])).toBe(1);
  });
});

describe("isOneViewExpired", () => {
  it("an incoming one-view message the viewer has open stays visible", () => {
    expect(isOneViewExpired(false, true, true, true, false)).toBe(false);
  });

  it("shows expired once the view was recorded in an earlier look", () => {
    expect(isOneViewExpired(false, true, true, false, false)).toBe(true);
  });

  it("never applies to the sender or to premium viewers", () => {
    expect(isOneViewExpired(true, true, true, false, false)).toBe(false);
    expect(isOneViewExpired(false, true, true, false, true)).toBe(false);
  });
});
