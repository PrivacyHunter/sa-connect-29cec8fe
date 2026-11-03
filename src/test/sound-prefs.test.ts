import { describe, expect, it } from "vitest";
import { mergeSoundPrefs, type SoundPrefRow, type SoundPrefs } from "../lib/notify";

describe("sound preference sync", () => {
  it("account-saved tones replace the local scope", () => {
    const local: Record<string, SoundPrefs> = { default: { message: "chime" } };
    const rows: SoundPrefRow[] = [{ scope: "default", message_tone: "siren", ringtone: "digital" }];
    expect(mergeSoundPrefs(local, rows)).toEqual({ default: { message: "siren", ring: "digital" } });
  });

  it("scopes saved as empty mean use-default, clearing stale local values", () => {
    const local: Record<string, SoundPrefs> = { "conv-1": { message: "pop" } };
    const rows: SoundPrefRow[] = [{ scope: "conv-1", message_tone: null, ringtone: null }];
    expect(mergeSoundPrefs(local, rows)["conv-1"]).toEqual({});
  });

  it("scopes only on this device survive the merge", () => {
    const local: Record<string, SoundPrefs> = { default: { ring: "melody" }, "conv-9": { message: "bell" } };
    const rows: SoundPrefRow[] = [{ scope: "default", message_tone: "ding", ringtone: null }];
    const merged = mergeSoundPrefs(local, rows);
    expect(merged["conv-9"]).toEqual({ message: "bell" });
    expect(merged["default"]).toEqual({ message: "ding" });
  });
});
