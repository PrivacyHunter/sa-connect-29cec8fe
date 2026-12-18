import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { decryptStoredText, ensureMyKeys } from "@/lib/e2ee";
import { toast } from "sonner";
import {
  currentNotifyVisibility,
  ensureNotificationPermission,
  getSoundPrefs,
  playMessageTone,
  shouldShowSystemNotification,
  showNotification,
  unlockAudio,
} from "@/lib/notify";
import { startScheduledProcessor } from "@/lib/scheduled-messages";
import type { Conversation } from "@/lib/types";

interface IncomingMessage {
  id: string;
  conversation_id: string;
  sender_id: string;
  kind: string;
  body: string | null;
}

/** Global listener: ring + notify for new messages outside the open chat. */
export function ChatNotifier({ meId }: { meId: string | undefined }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const pathnameRef = useRef(pathname);
  pathnameRef.current = pathname;

  useEffect(() => {
    if (!meId) return;
    void ensureMyKeys(meId);
    void ensureNotificationPermission();
    unlockAudio();
    const stopScheduled = startScheduledProcessor(meId, (conversationId) => {
      void qc.invalidateQueries({ queryKey: ["messages", conversationId] });
      void qc.invalidateQueries({ queryKey: ["conversations"] });
    });

    // Dedupe across realtime + polling fallback so one message notifies once.
    const seen = new Set<string>();
    let baselineDone = false;

    const handle = (m: IncomingMessage, notify: boolean) => {
      if (seen.has(m.id)) return;
      seen.add(m.id);
      if (seen.size > 500) seen.clear();
      void qc.invalidateQueries({ queryKey: ["conversations"] });
      void qc.invalidateQueries({ queryKey: ["unread-counts"] });
      if (!notify || m.sender_id === meId) return;
      if (pathnameRef.current.startsWith(`/chat/${m.conversation_id}`)) return;
      const convs = qc.getQueryData<Conversation[]>(["conversations"]);
      const conv = convs?.find((c) => c.id === m.conversation_id);
      if (conv?.conversation_members.some((mm) => mm.user_id === meId && mm.muted)) return;
      const other = conv?.conversation_members.find((mm) => mm.user_id !== meId)?.profiles;
      const title =
        conv?.type === "dm"
          ? (other?.display_name ?? "New message")
          : conv
            ? `${conv.name ?? "Group"} · ${other?.display_name ?? "New message"}`
            : "New message";
      const fallback =
        ({ image: "📷 Photo", voice: "🎤 Voice note", file: "📎 File" } as Record<string, string>)[
          m.kind
        ] ?? "New message";
      const preview =
        m.kind === "text"
          ? decryptStoredText(m.conversation_id, meId, m.body).catch(() => null)
          : Promise.resolve(null);
      void preview.then((body) => {
        const text = body ?? fallback;
        playMessageTone(getSoundPrefs(m.conversation_id).message);
        // Android WebView reports document.hidden === false in background,
        // so this must not gate on document.hidden alone (that was why
        // outside-app notifications never fired).
        const shown =
          shouldShowSystemNotification(currentNotifyVisibility()) &&
          showNotification(title, text, `msg-${m.conversation_id}`);
        if (!shown)
          toast(title, {
            description: text,
            action: {
              label: "Open chat",
              onClick: () => void navigate({ to: "/chat/$id", params: { id: m.conversation_id } }),
            },
          });
      });
    };

    const channel = supabase
      .channel(`notify-${meId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages" },
        (payload) => handle(payload.new as IncomingMessage, true),
      )
      .subscribe();

    // Polling fallback: slow/flaky networks drop the realtime socket; a
    // light poll still surfaces (and notifies) new messages. First poll is
    // a silent baseline so old messages never re-notify on app open.
    const poll = async () => {
      try {
        const { data, error } = await supabase
          .from("messages")
          .select("id, conversation_id, sender_id, kind, body")
          .neq("sender_id", meId)
          .order("created_at", { ascending: false })
          .limit(20);
        if (error || !data) return;
        const rows = (data as IncomingMessage[]).slice().reverse();
        for (const row of rows) handle(row, baselineDone);
        baselineDone = true;
      } catch {
        /* offline/slow: next poll retries */
      }
    };
    void poll();
    const pollIv = window.setInterval(() => void poll(), 15000);
    const onOnline = () => {
      void poll();
      void qc.invalidateQueries({ queryKey: ["conversations"] });
      void qc.invalidateQueries({ queryKey: ["unread-counts"] });
    };
    window.addEventListener("online", onOnline);

    return () => {
      stopScheduled();
      window.clearInterval(pollIv);
      window.removeEventListener("online", onOnline);
      supabase.removeChannel(channel);
    };
  }, [meId, navigate, qc]);

  return null;
}
