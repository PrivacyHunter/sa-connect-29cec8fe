import { describe, expect, it } from "vitest";
import { shouldShowSystemNotification } from "@/lib/notify";

describe("shouldShowSystemNotification", () => {
  it("native background (document.hidden false) still notifies", () => {
    expect(shouldShowSystemNotification({ hidden: false, hasFocus: true, isNativeApp: true, nativeForeground: false })).toBe(true);
  });
  it("native foreground does not heads-up", () => {
    expect(shouldShowSystemNotification({ hidden: false, hasFocus: true, isNativeApp: true, nativeForeground: true })).toBe(false);
  });
  it("older APK without foreground flag always notifies", () => {
    expect(shouldShowSystemNotification({ hidden: false, hasFocus: true, isNativeApp: true })).toBe(true);
  });
  it("web hidden tab notifies, focused tab does not", () => {
    expect(shouldShowSystemNotification({ hidden: true, hasFocus: false, isNativeApp: false })).toBe(true);
    expect(shouldShowSystemNotification({ hidden: false, hasFocus: true, isNativeApp: false })).toBe(false);
    expect(shouldShowSystemNotification({ hidden: false, hasFocus: false, isNativeApp: false })).toBe(true);
  });
});
