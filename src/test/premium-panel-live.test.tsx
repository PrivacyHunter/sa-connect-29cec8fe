import { act, renderHook, cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ invalidate: vi.fn(), remove: vi.fn(), event: undefined as (() => void) | undefined, status: undefined as ((s: string) => void) | undefined }));
vi.mock("@tanstack/react-query", () => { const client = { invalidateQueries: mocks.invalidate, getQueryState: () => ({ dataUpdatedAt: Date.now(), fetchStatus: "idle" }) }; return { useQueryClient: () => client }; });
vi.mock("@/integrations/supabase/client", () => ({ supabase: { channel: () => ({ on(_type: string, _filter: unknown, callback: () => void) { mocks.event = callback; return this; }, subscribe(callback: (s: string) => void) { mocks.status = callback; return this; } }), removeChannel: mocks.remove } }));
import { usePremiumPanelLive } from "@/hooks/use-premium-panel-live";
afterEach(() => { cleanup(); vi.useRealTimers(); vi.clearAllMocks(); });
describe("private premium panel updates", () => {
  it("refetches the panel once for a burst of premium changes", () => {
    vi.useFakeTimers();
    renderHook(() => usePremiumPanelLive(true));
    act(() => { mocks.event?.(); mocks.event?.(); vi.advanceTimersByTime(150); });
    expect(mocks.invalidate).toHaveBeenCalledExactlyOnceWith({ queryKey: ["panel"] });
  });
  it("refreshes missed changes on reconnect and removes the channel when paused", () => {
    vi.useFakeTimers();
    const hook = renderHook(({ enabled }) => usePremiumPanelLive(enabled), { initialProps: { enabled: true } });
    act(() => { mocks.status?.("SUBSCRIBED"); });
    expect(hook.result.current).toBe(true);
    act(() => { mocks.status?.("CHANNEL_ERROR"); mocks.status?.("SUBSCRIBED"); vi.advanceTimersByTime(150); });
    expect(mocks.invalidate).toHaveBeenCalledWith({ queryKey: ["panel"] });
    hook.rerender({ enabled: false });
    expect(mocks.remove).toHaveBeenCalled();
    expect(hook.result.current).toBe(false);
  });
});