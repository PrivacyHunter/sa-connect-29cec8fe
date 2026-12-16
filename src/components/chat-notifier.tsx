import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { decryptStoredText, ensureMyKeys } from "@/lib/e2ee";
import { toast } from "sonner";
import { ensureNotificationPermission, getSoundPrefs, playMessageTone, showNotification, unlockAudio } from "@/lib/notify";
import { startScheduledProcessor } from "@/lib/scheduled-messages";
import type { Conversation } from "@/lib/types";

/** Global listener: ring + notify for new messages outside the open chat. */
export function ChatNotifier({ meId }: { meId: string | undefined }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  useEffect(() => {
    if (!meId) return;
    void ensureMyKeys(meId);
    void ensureNotificationPermission();
    unlockAudio();
    const stopScheduled = startScheduledProcessor(meId, (conversationId) => {
      void qc.invalidateQueries({ queryKey: ["messages", conversationId] });
      void qc.invalidateQueries({ queryKey: ["conversations"] });
    });
    const channel = supabase
      .channel(`notify-${meId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, (payload) => {
        const m = payload.new as {
          id: string;
          conversation_id: string;
          sender_id: string;
          kind: string;
          body: string | null;
        };
        qc.invalidateQueries({ queryKey: ["conversations"] });
        qc.invalidateQueries({ queryKey: ["unread-counts"] });
        if (m.sender_id === meId) return;
        const convs = qc.getQueryData<Conversation[]>(["conversations"]);
        const conv = convs?.find((c) => c.id === m.conversation_id);
        if (pathname.startsWith(`/chat/${m.conversation_id}`)) return;
        if (conv?.conversation_members.some((mm) => mm.user_id === meId && mm.muted)) return;
        const other = conv?.conversation_members.find((mm) => mm.user_id !== meId)?.profiles;
        const title =
          conv?.type === "dm"
            ? (other?.display_name ?? "New message")
            : conv
              ? `${conv.name ?? "Group"} · ${other?.display_name ?? "New message"}`
              : "New message";
        const preview =
          m.kind === "text"
            ? decryptStoredText(m.conversation_id, meId, m.body)
            : Promise.resolve(null);
        void preview.then((body) => {
          const text =
            body ??
            ({ image: "📷 Photo", voice: "🎤 Voice note", file: "📎 File" } as Record<string, string>)[m.kind] ??
            "New message";
          playMessageTone(getSoundPrefs(m.conversation_id).message);
          const shown = document.hidden && showNotification(title, text, `msg-${m.conversation_id}`);
          if (!shown) toast(title, {
            description: text,
            action: {
              label: "Open chat",
              onClick: () => void navigate({ to: "/chat/$id", params: { id: m.conversation_id } }),
            },
          });
        });
      })
      .subscribe();
    return () => {
      stopScheduled();
      supabase.removeChannel(channel);
    };
  }, [meId, navigate, pathname, qc]);

  return null;
}
