import { describe, expect, it } from "vitest";
import { filterMessages } from "@/lib/chat-search";

const rows = [
  { kind: "text", body: "Hello World", file_name: null, created_at: new Date(2026, 9, 4, 10).toISOString(), sender_id: "a" },
  { kind: "text", body: "bye", file_name: null, created_at: new Date(2026, 9, 5, 10).toISOString(), sender_id: "b" },
] as never[];

describe("chat search filters", () => {
  it("matches keyword case-insensitively", () => {
    expect(filterMessages(rows, { keyword: "world", date: "", senderId: "" })).toHaveLength(1);
  });
  it("filters by date", () => {
    expect(filterMessages(rows, { keyword: "", date: "2026-10-05", senderId: "" })).toEqual([rows[1]]);
  });
  it("filters by sender", () => {
    expect(filterMessages(rows, { keyword: "", date: "", senderId: "a" })).toEqual([rows[0]]);
  });
});
