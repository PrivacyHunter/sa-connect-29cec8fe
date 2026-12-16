import { describe, expect, it } from "vitest";
import { ownerOfFile, selectPremiumRevokeCleanup, type StorageFile } from "@/lib/storage-cleanup-rules";

const ME = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const now = Date.parse("2026-12-16T12:00:00Z");
const old = "2026-12-10T12:00:00Z";

function file(p: Partial<StorageFile>): StorageFile {
  return { bucket: "media", name: `${ME}/123-abc.jpg`, size: 10, created_at: old, owner: ME, linked: false, removable: true, ...p };
}

describe("ownerOfFile", () => {
  it("uses the storage owner when present", () => expect(ownerOfFile(file({}))).toBe(ME));
  it("falls back to the <userId>/ path prefix", () => expect(ownerOfFile(file({ owner: null }))).toBe(ME));
  it("returns null when owner and path disagree", () => expect(ownerOfFile(file({ owner: OTHER }))).toBeNull());
  it("returns null for non-user paths", () => expect(ownerOfFile(file({ owner: null, name: "site/logo.png" }))).toBeNull());
});

describe("selectPremiumRevokeCleanup", () => {
  it("selects the revoked user's old unused file", () => {
    expect(selectPremiumRevokeCleanup([file({})], ME, now)).toHaveLength(1);
  });
  it("selects via path prefix when owner is null", () => {
    expect(selectPremiumRevokeCleanup([file({ owner: null })], ME, now)).toHaveLength(1);
  });
  it("never selects referenced (linked) files", () => {
    expect(selectPremiumRevokeCleanup([file({ linked: true, removable: false })], ME, now)).toHaveLength(0);
    // even if removable were wrongly true, linked wins
    expect(selectPremiumRevokeCleanup([file({ linked: true })], ME, now)).toHaveLength(0);
  });
  it("never selects another user's files", () => {
    expect(selectPremiumRevokeCleanup([file({ name: `${OTHER}/x.jpg`, owner: OTHER })], ME, now)).toHaveLength(0);
  });
  it("keeps chat wallpapers (localStorage-only reference)", () => {
    expect(selectPremiumRevokeCleanup([file({ name: `${ME}/wallpaper-123-abc.jpg` })], ME, now)).toHaveLength(0);
  });
  it("keeps uploads younger than 24h (may still be mid-post)", () => {
    expect(selectPremiumRevokeCleanup([file({ created_at: "2026-12-16T11:00:00Z" })], ME, now)).toHaveLength(0);
  });
  it("keeps payment proofs", () => {
    expect(selectPremiumRevokeCleanup([file({ bucket: "payments" })], ME, now)).toHaveLength(0);
  });
  it("keeps files with unprovable or conflicting ownership", () => {
    expect(selectPremiumRevokeCleanup([file({ owner: OTHER })], ME, now)).toHaveLength(0);
    expect(selectPremiumRevokeCleanup([file({ owner: null, name: "misc/x.jpg" })], ME, now)).toHaveLength(0);
  });
  it("keeps files the RPC did not mark removable", () => {
    expect(selectPremiumRevokeCleanup([file({ removable: false })], ME, now)).toHaveLength(0);
  });
  it("rejects a non-uuid target", () => {
    expect(selectPremiumRevokeCleanup([file({})], "not-a-user", now)).toHaveLength(0);
  });
});
