import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

/**
 * Unread message counts per conversation (messages from others newer than my
 * last_read_at). Shared by the chat list badges and the nav badge so both
 * always agree. Refreshed by ChatNotifier on every incoming message and by
 * the open chat when it marks itself read.
 */
export function useUnreadCounts(meId: string | undefined) {
  return useQuery({
    queryKey: ["unread-counts", meId],
    enabled: !!meId,
    queryFn: async (): Promise<Record<string, number>> => {
      const { data: mine, error } = await supabase
        .from("conversation_members")
        .select("conversation_id, last_read_at, deleted_at")
        .eq("user_id", meId!);
      if (error) throw error;
      const memberships = (mine ?? []).filter((m) => m.conversation_id);
      if (memberships.length === 0) return {};
      const { data: convs, error: cErr } = await supabase
        .from("conversations")
        .select("id, last_message_at")
        .in("id", memberships.map((m) => m.conversation_id));
      if (cErr) throw cErr;
      const lastMsg = new Map((convs ?? []).map((c) => [c.id, c.last_message_at]));
      // Only count chats that actually have something newer than my last read
      // (and that I have not deleted since that message arrived).
      const candidates = memberships.filter((m) => {
        const last = lastMsg.get(m.conversation_id);
        if (!last) return false;
        if (m.deleted_at && new Date(last) <= new Date(m.deleted_at)) return false;
        return !m.last_read_at || new Date(last) > new Date(m.last_read_at);
      });
      const entries = await Promise.all(
        candidates.map(async (m) => {
          let q = supabase
            .from("messages")
            .select("id", { count: "exact", head: true })
            .eq("conversation_id", m.conversation_id)
            .neq("sender_id", meId!)
            .eq("deleted_for_everyone", false);
          if (m.last_read_at) q = q.gt("created_at", m.last_read_at);
          const { count, error: mErr } = await q;
          if (mErr) throw mErr;
          return [m.conversation_id, count ?? 0] as const;
        }),
      );
      return Object.fromEntries(entries.filter(([, n]) => n > 0));
    },
  });
}

export function totalUnread(counts: Record<string, number> | undefined): number {
  return Object.values(counts ?? {}).reduce((sum, n) => sum + n, 0);
}

export function unreadLabel(total: number): string {
  return total === 1 ? "1 unread message" : `${total} unread messages`;
}
