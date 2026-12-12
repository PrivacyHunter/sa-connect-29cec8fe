import { describe, expect, it } from "vitest";
import { premiumStatus } from "@/lib/premium-status";
describe("premium subscription status", () => {
  const now = Date.parse("2026-12-12T19:10:00Z");
  it("shows active access before expiry", () => expect(premiumStatus("2026-12-12T19:11:00Z", now)).toBe("Active"));
  it("expires at the exact deadline", () => expect(premiumStatus("2026-12-12T19:10:00Z", now)).toBe("Expired"));
  it("shows no subscription after revocation removes access", () => expect(premiumStatus(null, now)).toBe("No subscription"));
  it("preserves lifetime premium", () => expect(premiumStatus("9999-12-31T00:00:00Z", now)).toBe("Lifetime"));
});