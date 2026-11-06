import { lazy, Suspense, useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, SmilePlus } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

const FullEmojiPicker = lazy(() => import("@/components/full-emoji-picker"));
export const QUICK_REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🙏"];

export type Reaction = { message_id: string; user_id: string; emoji: string };

/** All reactions in a conversation, kept live. */
export function useConversationReactions(conversationId: string) {
  const qc = useQueryClient();
  const key = ["reactions", conversationId];
  const q = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data, error } = await supabase.from("message_reactions").select("message_id,user_id,emoji").eq("conversation_id", conversationId);
      if (error) throw error;
      return data as Reaction[];
    },
  });
  useEffect(() => {
    const ch = supabase
      .channel(`reactions-${conversationId}-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "message_reactions", filter: `conversation_id=eq.${conversationId}` }, () => {
        void qc.invalidateQueries({ queryKey: key });
      })
      .subscribe();
    return () => { void supabase.removeChannel(ch); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationId]);
  return q.data ?? [];
}

/** Set, change or (same emoji again) remove my reaction. One reaction per person, like WhatsApp. */
export async function toggleReaction(conversationId: string, messageId: string, meId: string, emoji: string, current?: string) {
  const r = current === emoji
    ? await supabase.from("message_reactions").delete().eq("message_id", messageId).eq("user_id", meId)
    : await supabase.from("message_reactions").upsert({ message_id: messageId, conversation_id: conversationId, user_id: meId, emoji }, { onConflict: "message_id,user_id" });
  if (r.error) toast.error(r.error.message);
}

export function ReactionPicker({ onPick, mine }: { onPick: (emoji: string) => void; mine: boolean }) {
  const [open, setOpen] = useState(false);
  const [full, setFull] = useState(false);
  return (
    <Popover open={open} onOpenChange={(v) => { setOpen(v); if (!v) setFull(false); }}>
      <PopoverTrigger asChild>
        <button className="h-7 w-7 self-center rounded-full text-muted-foreground opacity-60 transition-opacity hover:bg-secondary hover:opacity-100" aria-label="React to message">
          <SmilePlus className="mx-auto h-4 w-4" />
        </button>
      </PopoverTrigger>
      <PopoverContent align={mine ? "end" : "start"} className={cn("p-1.5", full ? "w-80" : "w-auto rounded-full")}>
        {full ? (
          <Suspense fallback={<div className="h-64" />}>
            <FullEmojiPicker onEmoji={(e) => { onPick(e); setOpen(false); setFull(false); }} />
          </Suspense>
        ) : (
          <div className="flex items-center gap-0.5">
            {QUICK_REACTIONS.map((e) => (
              <button key={e} className="rounded-full p-1.5 text-xl transition-transform hover:scale-125 hover:bg-secondary" onClick={() => { onPick(e); setOpen(false); }} aria-label={`React ${e}`}>{e}</button>
            ))}
            <button className="ml-0.5 flex h-8 w-8 items-center justify-center rounded-full bg-secondary hover:bg-accent" onClick={() => setFull(true)} aria-label="More emojis">
              <Plus className="h-4 w-4" />
            </button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

export function ReactionChips({ reactions, meId, names, onPick, mine }: { reactions: Reaction[]; meId: string; names: (id: string) => string; onPick: (emoji: string) => void; mine: boolean }) {
  if (!reactions.length) return null;
  const groups = new Map<string, Reaction[]>();
  for (const r of reactions) groups.set(r.emoji, [...(groups.get(r.emoji) ?? []), r]);
  return (
    <div className={cn("-mt-1.5 flex flex-wrap gap-1 px-2", mine ? "justify-end" : "justify-start")}>
      {[...groups.entries()].map(([emoji, list]) => {
        const reactedByMe = list.some((r) => r.user_id === meId);
        return (
          <button
            key={emoji}
            onClick={() => onPick(emoji)}
            title={list.map((r) => (r.user_id === meId ? "You" : names(r.user_id))).join(", ")}
            className={cn("flex items-center gap-0.5 rounded-full border bg-card px-1.5 py-0.5 text-xs shadow-sm", reactedByMe ? "border-gold" : "border-border")}
          >
            <span className="text-sm">{emoji}</span>{list.length > 1 && <span>{list.length}</span>}
          </button>
        );
      })}
    </div>
  );
}
