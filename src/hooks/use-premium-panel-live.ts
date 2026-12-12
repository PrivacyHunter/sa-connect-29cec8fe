import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export function usePremiumPanelLive(enabled: boolean) {
  const queryClient = useQueryClient();
  const [connected, setConnected] = useState(false);
  useEffect(() => {
    if (!enabled) { setConnected(false); return; }
    let timer: ReturnType<typeof setTimeout> | undefined;
    let subscribed = false;
    const refresh = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => { void queryClient.invalidateQueries({ queryKey: ["panel"] }); }, 150);
    };
    const channel = supabase.channel("staff:premium", { config: { private: true } })
      .on("broadcast", { event: "premium-changed" }, refresh)
      .subscribe(status => {
        setConnected(status === "SUBSCRIBED");
        if (status === "SUBSCRIBED") {
          const state = queryClient.getQueryState(["panel"]);
          if (subscribed || (state && Date.now() - state.dataUpdatedAt > 10_000 && state.fetchStatus !== "fetching")) refresh();
          subscribed = true;
        }
      });
    return () => { if (timer) clearTimeout(timer); void supabase.removeChannel(channel); };
  }, [enabled, queryClient]);
  return connected;
}