import { lazy, Suspense, useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { useNavigate, createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Bell,
  BellOff,
  Camera,
  Check,
  CheckCheck,
  Download,
  Eye,
  FileText,
  Image as ImageIcon,
  Loader2,
  LogOut,
  Mic,
  MoreHorizontal,
  Palette,
  Paperclip,
  Pin,
  Play,
  Pencil,
  RotateCcw,
  Crop,
  Scissors,
  Send,
  SmilePlus,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useCurrentProfile } from "@/hooks/use-current-user";
import { usePremium } from "@/hooks/use-premium";
import { useMediaSrc } from "@/hooks/use-media-url";
import { uploadFile } from "@/lib/media";
import {
  attachmentKind,
  clipboardMediaFiles,
  MAX_PENDING_ATTACHMENTS,
  normalizeAttachmentFile,
  sendAttachmentAfterUpload,
} from "@/lib/chat-media";
import { decryptStoredText, encryptText, getKeyState, migrateConversationHistory, shareConversationKey, unlockWithPassword } from "@/lib/e2ee";
import { canEditMessage, isOneViewExpired, oneViewReopenable, seenCountFor, tickState, type TickState } from "@/lib/chat-rules";
import { exportChatText, filterMessages, messageText, type ChatFilter } from "@/lib/chat-search";
import { BellRing, Reply, Search } from "lucide-react";
import { SoundSettings } from "@/components/sound-settings";
import { formatClockTime, formatDuration, formatLastSeen } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { Conversation, ConversationMember, Message } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { UserAvatar } from "@/components/user-avatar";
import { useCallEngine } from "@/lib/call-engine";
import { Ban, Eraser, Flag, Heart, Phone, ShieldAlert, Video } from "lucide-react";
import { useIsOnline } from "@/lib/presence";
import { useChatActivity } from "@/hooks/use-chat-activity";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Popover, PopoverTrigger } from "@/components/ui/popover";
import { ChatPicker } from "@/components/chat-picker";
import { LongPressSendButton, SchedulePickerDialog, ScheduledCountButton, ScheduledListDialog } from "@/components/schedule-message";
import { addScheduled, formatScheduleTime } from "@/lib/scheduled-messages";
import {
  isDuplicateInsert,
  loadOutbox,
  removeFromOutbox,
  retryDelayMs,
  saveOutbox,
  upsertOutbox,
  type OutboxEntry,
} from "@/lib/message-outbox";

import { ReactionChips, ReactionPicker, toggleReaction, useConversationReactions, type Reaction } from "@/components/message-reactions";
const AttachmentEditor = lazy(() => import("@/components/attachment-editor").then(m => ({ default: m.AttachmentEditor })));

type Wallpaper = { kind: "preset"; id: string } | { kind: "image"; path: string };

/** One not-yet-sent attachment sitting in the composer preview tray. */
type PendingAttachment = {
  id: string;
  file: File;
  kind: "image" | "file";
  url: string;
  source: "paste" | "camera" | "file";
};

const WALLPAPER_PRESETS: { id: string; label: string; style: CSSProperties }[] = [
  {
    id: "dots",
    label: "Dots",
    style: {
      backgroundImage: "radial-gradient(hsl(var(--muted-foreground) / 0.18) 1px, transparent 1px)",
      backgroundSize: "22px 22px",
    },
  },
  {
    id: "grid",
    label: "Grid",
    style: {
      backgroundImage:
        "linear-gradient(hsl(var(--muted-foreground) / 0.08) 1px, transparent 1px), linear-gradient(90deg, hsl(var(--muted-foreground) / 0.08) 1px, transparent 1px)",
      backgroundSize: "26px 26px",
    },
  },
  {
    id: "glow",
    label: "Soft glow",
    style: {
      backgroundImage:
        "linear-gradient(160deg, hsl(var(--accent) / 0.6), transparent 55%), linear-gradient(20deg, hsl(var(--secondary) / 0.7), transparent 50%)",
    },
  },
  {
    id: "dusk",
    label: "Dusk",
    style: { backgroundImage: "linear-gradient(180deg, hsl(var(--gold) / 0.14), transparent 45%, hsl(var(--accent) / 0.45))" },
  },
];

/** Chat-header presence line: scrolls overflowing text (e.g. long last-seen) back and forth. */
function ScrollingSubtitle({ text }: { text: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [shift, setShift] = useState(0);
  useEffect(() => {
    const el = ref.current;
    const parent = el?.parentElement;
    if (!el || !parent) return;
    const check = () => setShift(Math.max(0, el.scrollWidth - parent.clientWidth + 12));
    check();
    const ro = new ResizeObserver(check);
    ro.observe(parent);
    ro.observe(el);
    return () => ro.disconnect();
  }, [text]);
  return (
    <span className="block min-w-0 flex-1 overflow-hidden whitespace-nowrap">
      <span
        ref={ref}
        className={cn("inline-block", shift > 0 && "subtitle-marquee")}
        style={{ "--subtitle-shift": `${-shift}px` } as CSSProperties}
      >
        {text}
      </span>
    </span>
  );
}

function TypingDots() {
  return (
    <span className="inline-flex items-end gap-0.5" aria-hidden>
      {[0, 150, 300].map((d) => (
        <span key={d} className="h-1.5 w-1.5 animate-bounce rounded-full bg-current" style={{ animationDelay: `${d}ms` }} />
      ))}
    </span>
  );
}

function RecordingBars() {
  return (
    <span className="inline-flex h-3 items-center gap-0.5" aria-hidden>
      {[0, 120, 240, 360].map((d) => (
        <span key={d} className="h-full w-0.5 animate-pulse rounded-full bg-current" style={{ animationDelay: `${d}ms`, animationDuration: "0.7s" }} />
      ))}
    </span>
  );
}

export const Route = createFileRoute("/_authenticated/chat/$id")({
  validateSearch: (search: { [key: string]: unknown }): { call?: "voice" | "video" } => {
    const value = search["call"];
    return value === "video" || value === "voice" ? { call: value } : {};
  },
  head: () => ({
    meta: [
      { title: "Conversation — SA Connect" },
      { name: "description", content: "Your messages and shared moments on SA Connect." },
      { property: "og:title", content: "Conversation — SA Connect" },
      { property: "og:description", content: "Your messages and shared moments on SA Connect." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ConversationPage,
});

function ConversationPage() {
  const { id } = Route.useParams();
  const reactions = useConversationReactions(id);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data: me } = useCurrentProfile();
  const { premium } = usePremium(me?.id);
  const [text, setText] = useState("");
  const [confirm, setConfirm] = useState<"clear" | "block" | null>(null);
  const [reportMode, setReportMode] = useState<"report" | "block" | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [oneView, setOneView] = useState(false);
  const [pendingList, setPendingList] = useState<PendingAttachment[]>([]);
  const [activePendingId, setActivePendingId] = useState<string | null>(null);
  const [attachmentEditingId, setAttachmentEditingId] = useState<string | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraRecording, setCameraRecording] = useState(false);
  const [editing, setEditing] = useState<Message | null>(null);
  const [editText, setEditText] = useState("");
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [soundsOpen, setSoundsOpen] = useState(false);
  const [filter, setFilter] = useState<ChatFilter>({ keyword: "", date: "", senderId: "" });
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const cameraVideoRef = useRef<HTMLVideoElement>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const cameraRecorderRef = useRef<MediaRecorder | null>(null);
  const cameraChunksRef = useRef<Blob[]>([]);
  // Mirror of pendingList for use inside paste/unmount handlers, which must
  // not depend on the render they were registered in.
  const pendingListRef = useRef<PendingAttachment[]>([]);
  const canPasteMediaRef = useRef(false);
  const recordStartRef = useRef(0);
  const call = useCallEngine();
  const [wallpaperOpen, setWallpaperOpen] = useState(false);
  const [scheduledOpen, setScheduledOpen] = useState(false);
  const [scheduleTarget, setScheduleTarget] = useState<"text" | "pending" | "voice" | null>(null);
  const [pendingVoice, setPendingVoice] = useState<{ file: File; duration: number; url: string } | null>(null);
  const [wallpaper, setWallpaper] = useState<Wallpaper | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);

  // Wallpaper is a per-device preference, kept in localStorage per conversation.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(`chat-wallpaper:${id}`);
      if (raw) setWallpaper(JSON.parse(raw) as Wallpaper);
    } catch {
      /* ignore corrupt value */
    }
  }, [id]);

  useEffect(() => {
    if (!cameraOpen) {
      cameraStreamRef.current?.getTracks().forEach((track) => track.stop());
      cameraStreamRef.current = null;
      setCameraReady(false);
      return;
    }
    let active = true;
    let stream: MediaStream | null = null;
    if (!navigator.mediaDevices?.getUserMedia) {
      toast.error("Camera access is not available in this browser.");
      setCameraOpen(false);
      return;
    }
    void navigator.mediaDevices
      .getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false })
      .then((cameraStream) => {
        if (!active) {
          cameraStream.getTracks().forEach((track) => track.stop());
          return;
        }
        stream = cameraStream;
        cameraStreamRef.current = cameraStream;
        if (cameraVideoRef.current) cameraVideoRef.current.srcObject = cameraStream;
        setCameraReady(true);
      })
      .catch(() => {
        if (!active) return;
        toast.error("Allow camera access to take a photo or video.");
        setCameraOpen(false);
      });
    return () => {
      active = false;
      stream?.getTracks().forEach((track) => track.stop());
      if (cameraStreamRef.current === stream) cameraStreamRef.current = null;
    };
  }, [cameraOpen]);

  const customWallpaperPath = wallpaper?.kind === "image" ? wallpaper.path : null;
  const { data: wallpaperSrc } = useMediaSrc(customWallpaperPath ? "media" : null, customWallpaperPath);
  const messagesStyle: CSSProperties =
    wallpaper?.kind === "image" && wallpaperSrc
      ? { backgroundImage: `url(${wallpaperSrc})`, backgroundSize: "cover", backgroundPosition: "center" }
      : wallpaper?.kind === "preset"
        ? (WALLPAPER_PRESETS.find((w) => w.id === wallpaper.id)?.style ?? {})
        : {};

  function chooseWallpaper(w: Wallpaper | null) {
    setWallpaper(w);
    try {
      if (w) localStorage.setItem(`chat-wallpaper:${id}`, JSON.stringify(w));
      else localStorage.removeItem(`chat-wallpaper:${id}`);
    } catch {
      /* storage full/blocked — wallpaper just won't persist */
    }
  }

  async function uploadWallpaper(file: File) {
    try {
      const path = await uploadFile("media", file, "wallpaper-");
      chooseWallpaper({ kind: "image", path });
      toast.success("Wallpaper set");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not upload wallpaper");
    }
  }


  const conv = useQuery({
    queryKey: ["conversation", id],
    queryFn: async (): Promise<Conversation | null> => {
      const { data, error } = await supabase
        .from("conversations")
        .select("*, conversation_members(user_id, last_read_at, muted, profiles(*))")
        .eq("id", id)
        .maybeSingle();
      if (error) throw error;
      return data as Conversation | null;
    },
  });

  const messages = useQuery({
    queryKey: ["messages", id],
    enabled: !!me,
    // Polling fallback: on slow/flaky networks realtime can silently drop,
    // so refetch regularly and on reconnect. Realtime still gives instant
    // delivery when it works; dedupe by id prevents doubles.
    refetchInterval: 8_000,
    refetchOnReconnect: true,
    refetchOnWindowFocus: true,
    queryFn: async (): Promise<Message[]> => {
      const { data, error } = await supabase
        .from("messages")
        .select("*, profiles!messages_sender_id_fkey(*), message_deletes(user_id), message_views(user_id), message_deliveries(user_id)")
        .eq("conversation_id", id)
        .order("created_at", { ascending: false })
        .limit(300);
      if (error) throw error;
      const mine = me!.id;
      // newest 300, displayed oldest → newest
      const rows = ((data ?? []) as unknown as Message[]).reverse();
      const visible = rows.filter((r) => {
        if (r.message_deletes?.some((d) => d.user_id === mine)) return false;
        // The database already hides an opened one-view message for non-premium
        // viewers; this is just a client-side safety net.
        if (r.one_view && !premium && r.sender_id !== mine && r.message_views?.some((v) => v.user_id === mine)) return false;
        return true;
      });
      void markDelivered(visible);
      void markSeen(visible);
      const decrypted = await Promise.all(visible.map(async (r) => {
        let body = await decryptStoredText(id, mine, r.body);
        if (!body && r.body?.startsWith("enc:")) {
          const copies = await supabase.from("message_key_copies").select("body").eq("message_id", r.id);
          for (const copy of copies.data ?? []) { body = await decryptStoredText(id, mine, copy.body); if (body) break; }
        }
        return { ...r, body };
      }));
      // Keep not-yet-sent outbox messages visible across polling refetches.
      const queued = loadOutbox()
        .filter((e) => e.conversationId === id && e.senderId === mine && !decrypted.some((m) => m.id === e.id))
        .map((e) => optimisticMessage(e, "queued"));
      return [...decrypted, ...queued].sort((a, b) => a.created_at.localeCompare(b.created_at));
    },
  });

  // realtime: decrypt and append new messages directly for instant delivery
  useEffect(() => {
    const channel = supabase
      .channel(`messages-${id}-${Math.random().toString(36).slice(2)}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages", filter: `conversation_id=eq.${id}` },
        async (payload) => {
          const row = payload.new as {
            id: string;
            conversation_id: string;
            sender_id: string;
            body: string | null;
            kind: Message["kind"];
            media_url: string | null;
            file_name: string | null;
            duration_seconds: number | null;
            one_view: boolean;
            deleted_for_everyone: boolean;
            created_at: string;
          };
          qc.invalidateQueries({ queryKey: ["conversations"] });
          if (!me) return;
          const current = qc.getQueryData<Message[]>(["messages", id]) ?? [];
          if (current.some((m) => m.id === row.id)) return;
          const convCache = qc.getQueryData<Conversation | null>(["conversation", id]);
          const profile =
            convCache?.conversation_members?.find((m) => m.user_id === row.sender_id)?.profiles ?? {
              id: row.sender_id,
              username: "?",
              display_name: "Member",
              bio: "",
              avatar_url: null,
              banner_url: null,
              created_at: row.created_at,
            };
          const body = await decryptStoredText(id, me.id, row.body);
          qc.setQueryData<Message[]>(["messages", id], [
            ...current,
            { ...row, body, profiles: profile, message_deletes: [], message_views: [], message_deliveries: [] },
          ]);
          // receipts: this device received the message, and an open chat means it was seen
          void markDelivered([row as unknown as Message]);
          void markSeen([row as unknown as Message]);
          void supabase
            .from("conversation_members")
            .update({ last_read_at: new Date().toISOString() })
            .eq("conversation_id", id)
            .eq("user_id", me.id);
        },
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "messages", filter: `conversation_id=eq.${id}` },
        (payload) => {
          const row = payload.new as { id: string; deleted_for_everyone: boolean; one_view: boolean };
          // Delete-for-everyone arrives as an UPDATE — patch it in immediately,
          // then refetch so message_views/message_deletes stay accurate.
          qc.setQueryData<Message[]>(["messages", id], (cur) =>
            (cur ?? []).map((m) =>
              m.id === row.id ? { ...m, deleted_for_everyone: row.deleted_for_everyone, one_view: row.one_view } : m,
            ),
          );
          void qc.invalidateQueries({ queryKey: ["messages", id] });
        },
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "message_deliveries" },
        (payload) => {
          const row = payload.new as { message_id: string; user_id: string };
          qc.setQueryData<Message[]>(["messages", id], (cur) =>
            (cur ?? []).map((m) =>
              m.id === row.message_id && !(m.message_deliveries ?? []).some((d) => d.user_id === row.user_id)
                ? { ...m, message_deliveries: [...(m.message_deliveries ?? []), { user_id: row.user_id }] }
                : m,
            ),
          );
        },
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "message_views" },
        (payload) => {
          // Someone opened the chat and saw our message — patch the receipt live.
          const row = payload.new as { message_id: string; user_id: string };
          qc.setQueryData<Message[]>(["messages", id], (cur) =>
            (cur ?? []).map((m) =>
              m.id === row.message_id && !(m.message_views ?? []).some((v) => v.user_id === row.user_id)
                ? { ...m, message_views: [...(m.message_views ?? []), { user_id: row.user_id }] }
                : m,
            ),
          );
        },
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "conversation_members", filter: `conversation_id=eq.${id}` },
        () => {
          // last_read_at moves when the other side reads — refreshes the seen ticks
          void qc.invalidateQueries({ queryKey: ["conversation", id] });
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [id, qc, me]);

  // Keys: a device whose key does not match the account (new device or an
  // old divergent key) must unlock with the password before it can read.
  const [keysLocked, setKeysLocked] = useState(false);
  const [unlockPassword, setUnlockPassword] = useState("");
  const [unlocking, setUnlocking] = useState(false);

  // Repair on open, after a rotation, and after unlocking: re-share the key
  // with any member who cannot open it, re-encrypt history this device can
  // still read into it, then re-decrypt the list.
  useEffect(() => {
    if (!me) return;
    let cancelled = false;
    const repair = async () => {
      const state = await getKeyState(me.id);
      if (cancelled) return;
      setKeysLocked(state === "locked");
      if (state !== "ready") return;
      const shared = await shareConversationKey(id, me.id);
      const migrated = await migrateConversationHistory(id, me.id);
      if (!cancelled && (shared || migrated > 0)) void qc.invalidateQueries({ queryKey: ["messages", id] });
    };
    void repair();
    const onRotated = (e: Event) => {
      const detail = (e as CustomEvent<{ conversationId?: string }>).detail;
      if (detail?.conversationId !== id) return;
      void qc.invalidateQueries({ queryKey: ["messages", id] });
      void repair();
    };
    const onUnlocked = () => {
      void qc.invalidateQueries({ queryKey: ["messages", id] });
      void repair();
    };
    window.addEventListener("conv-key-rotated", onRotated);
    window.addEventListener("e2ee-unlocked", onUnlocked);
    return () => {
      cancelled = true;
      window.removeEventListener("conv-key-rotated", onRotated);
      window.removeEventListener("e2ee-unlocked", onUnlocked);
    };
  }, [id, qc, me]);

  async function unlockKeys(e: FormEvent) {
    e.preventDefault();
    if (!me || !unlockPassword) return;
    setUnlocking(true);
    try {
      const { data } = await supabase.auth.getUser();
      const email = data.user?.email;
      if (!email) {
        toast.error("Sign in with your email and password to unlock your messages");
        return;
      }
      const result = await unlockWithPassword(me.id, email, unlockPassword);
      if (result === "wrong-password") toast.error("That password is not correct");
      else if (result === "failed") toast.error("Could not unlock messages — please try again");
      else {
        setUnlockPassword("");
        setKeysLocked(false);
        toast.success("Messages unlocked on this device");
      }
    } finally {
      setUnlocking(false);
    }
  }

  // mark read + scroll to bottom
  useEffect(() => {
    if (!me) return;
    void supabase
      .from("conversation_members")
      .update({ last_read_at: new Date().toISOString() })
      .eq("conversation_id", id)
      .eq("user_id", me.id)
      .then(() => {
        qc.invalidateQueries({ queryKey: ["unread-counts"] });
        qc.invalidateQueries({ queryKey: ["conversations"] });
      });
  }, [id, me, qc]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.data?.length]);

  const members = conv.data?.conversation_members ?? [];
  const other = members.find((m) => m.user_id !== me?.id);
  const myMember = members.find((m) => m.user_id === me?.id);
  const isDm = conv.data?.type === "dm";
  const title = isDm ? other?.profiles.display_name : conv.data?.name;
  const isChannel = conv.data?.type === "channel";
  const canPost = !isChannel || conv.data?.created_by === me?.id;
  const otherId = isDm ? other?.user_id : undefined;
  const otherOnline = useIsOnline(otherId);

  const blockState = useQuery({
    queryKey: ["block", id, otherId],
    enabled: !!me && !!otherId,
    queryFn: async () => {
      const [{ data: mine }, { data: any }] = await Promise.all([
        supabase.from("user_blocks").select("blocked_id").eq("blocker_id", me!.id).eq("blocked_id", otherId!).maybeSingle(),
        supabase.rpc("chat_is_blocked", { p_conversation: id }),
      ]);
      return { iBlocked: !!mine, blocked: !!any };
    },
  });
  const iBlocked = !!blockState.data?.iBlocked;
  const chatBlocked = !!blockState.data?.blocked;
  canPasteMediaRef.current = canPost && !chatBlocked;
  const activePending = pendingList.find((item) => item.id === activePendingId) ?? pendingList[0] ?? null;
  const editingPending = pendingList.find((item) => item.id === attachmentEditingId) ?? null;
  const { others: activity, setActivity } = useChatActivity(id, me?.id, !chatBlocked);
  const activeEntries = Object.entries(activity);
  const activityKind = activeEntries.some(([, a]) => a === "recording") ? "recording" : activeEntries.length ? "typing" : null;
  const activityNames = activeEntries
    .filter(([, a]) => a === activityKind)
    .map(([uid]) => members.find((m) => m.user_id === uid)?.profiles.display_name ?? "Someone");
  const activityLabel = !activityKind
    ? null
    : `${isDm ? "" : activityNames.join(", ") + " "}${activityKind === "recording" ? "recording voice…" : "typing…"}`.trim();

  // Auto-start a call when the chat is opened from the Calls page (?call=voice|video).
  const autoCall = Route.useSearch({ select: (s) => s.call });
  const autoStartedRef = useRef(false);
  useEffect(() => {
    if (!autoCall || autoStartedRef.current || !me || !isDm || !other || chatBlocked) return;
    if (call.status !== "idle") return;
    autoStartedRef.current = true;
    void call.start(id, other.user_id, other.profiles.display_name, autoCall === "video");
    void navigate({ to: "/chat/$id", params: { id }, search: {}, replace: true });
  }, [autoCall, me, isDm, other, chatBlocked, call, id, navigate]);

  function optimisticMessage(entry: OutboxEntry, status: "sending" | "queued"): Message {
    return {
      id: entry.id,
      conversation_id: entry.conversationId,
      sender_id: entry.senderId,
      body: entry.body,
      kind: entry.kind,
      media_url: entry.mediaUrl,
      file_name: entry.fileName,
      duration_seconds: entry.durationSeconds,
      one_view: entry.oneView,
      deleted_for_everyone: false,
      created_at: entry.createdAt,
      reply_to_id: entry.replyToId,
      client_status: status,
      profiles: me as Message["profiles"],
      message_deletes: [],
      message_views: [],
      message_deliveries: [],
    };
  }

  function showOptimistic(entry: OutboxEntry, status: "sending" | "queued") {
    qc.setQueryData<Message[]>(["messages", id], (cur) => {
      const list = cur ?? [];
      const rest = list.filter((m) => m.id !== entry.id);
      return [...rest, optimisticMessage(entry, status)].sort((a, b) =>
        a.created_at.localeCompare(b.created_at),
      );
    });
  }

  /** One delivery attempt. Returns true when the row is in the database. */
  async function deliver(entry: OutboxEntry): Promise<boolean> {
    const stored = entry.body ? await encryptText(entry.conversationId, entry.senderId, entry.body) : null;
    const { data, error } = await supabase
      .from("messages")
      .insert({
        id: entry.id,
        conversation_id: entry.conversationId,
        sender_id: entry.senderId,
        body: stored,
        kind: entry.kind,
        media_url: entry.mediaUrl,
        file_name: entry.fileName,
        duration_seconds: entry.durationSeconds,
        one_view: entry.oneView,
        reply_to_id: entry.replyToId,
      })
      .select("*, profiles!messages_sender_id_fkey(*), message_deletes(user_id), message_views(user_id), message_deliveries(user_id)")
      .single();
    if (error) {
      // A retry of a send that actually landed conflicts on the client id —
      // that means delivered, not failed. Never create a duplicate.
      if (isDuplicateInsert(error)) return true;
      throw error;
    }
    const row = data as unknown as Message;
    const decrypted = { ...row, body: entry.body ?? (await decryptStoredText(id, entry.senderId, row.body)) };
    qc.setQueryData<Message[]>(["messages", id], (cur) => {
      const rest = (cur ?? []).filter((m) => m.id !== row.id);
      return [...rest, decrypted].sort((a, b) => a.created_at.localeCompare(b.created_at));
    });
    return true;
  }

  const flushingRef = useRef(false);
  async function flushOutbox() {
    if (!me || flushingRef.current) return;
    flushingRef.current = true;
    try {
      for (const entry of loadOutbox().filter((e) => e.senderId === me.id)) {
        try {
          await deliver(entry);
          saveOutbox(removeFromOutbox(loadOutbox(), entry.id));
          if (entry.conversationId === id) {
            qc.setQueryData<Message[]>(["messages", id], (cur) =>
              (cur ?? []).map((m) => (m.id === entry.id ? { ...m, client_status: undefined } : m)),
            );
          }
        } catch {
          const bumped = { ...entry, attempts: entry.attempts + 1 };
          saveOutbox(upsertOutbox(loadOutbox(), bumped));
          if (entry.conversationId === id) showOptimistic(bumped, "queued");
          window.setTimeout(() => void flushOutbox(), retryDelayMs(bumped.attempts));
        }
      }
      qc.invalidateQueries({ queryKey: ["conversations"] });
    } finally {
      flushingRef.current = false;
    }
  }

  // Flush queued messages on open, when the network returns, and periodically.
  useEffect(() => {
    if (!me) return;
    void flushOutbox();
    const onOnline = () => void flushOutbox();
    window.addEventListener("online", onOnline);
    const timer = window.setInterval(() => void flushOutbox(), 15_000);
    return () => {
      window.removeEventListener("online", onOnline);
      window.clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me?.id, id]);

  async function send(kind: Message["kind"], body: string | null, mediaUrl: string | null, fileName: string | null, duration: number | null, oneViewFlag = oneView, replyToId?: string | null) {
    if (!me) return false;
    const entry: OutboxEntry = {
      id: crypto.randomUUID(),
      conversationId: id,
      senderId: me.id,
      kind,
      body,
      mediaUrl,
      fileName,
      durationSeconds: duration,
      oneView: oneViewFlag,
      replyToId: replyToId !== undefined ? replyToId : (replyTo?.id ?? null),
      createdAt: new Date().toISOString(),
      attempts: 0,
    };
    // Optimistic: the message appears instantly, even on a slow network.
    showOptimistic(entry, "sending");
    setReplyTo(null);
    if (oneViewFlag) setOneView(false);
    try {
      await deliver(entry);
      qc.invalidateQueries({ queryKey: ["conversations"] });
      return true;
    } catch {
      // Slow/offline/encryption-not-ready: keep it queued and retry
      // automatically instead of losing the message.
      const queued = { ...entry, attempts: 1 };
      saveOutbox(upsertOutbox(loadOutbox(), queued));
      showOptimistic(queued, "queued");
      toast("Message queued — it will send automatically when the connection improves");
      window.setTimeout(() => void flushOutbox(), retryDelayMs(1));
      return true;
    }
  }

  const fullHistory = useQuery({
    queryKey: ["messages-full", id],
    enabled: !!me && searchOpen,
    staleTime: 30_000,
    queryFn: () => loadFullHistory(),
  });
  async function loadFullHistory(): Promise<Message[]> {
    const mine = me!.id;
    const out: Message[] = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase
        .from("messages")
        .select("*, profiles!messages_sender_id_fkey(*), message_deletes(user_id), message_views(user_id)")
        .eq("conversation_id", id)
        .order("created_at", { ascending: true })
        .range(from, from + 999);
      if (error) throw error;
      const rows = (data ?? []) as unknown as Message[];
      for (const r of rows) {
        if (r.message_deletes?.some((d) => d.user_id === mine)) continue;
        if (r.one_view && r.sender_id !== mine) continue;
        out.push({ ...r, body: await decryptStoredText(id, mine, r.body) });
      }
      if (rows.length < 1000) break;
    }
    return out;
  }
  const allMessages = messages.data ?? [];
  const historyMessages = fullHistory.data ?? allMessages;
  const byId = new Map(allMessages.map((m) => [m.id, m]));
  const filtering = !!(filter.keyword.trim() || filter.date || filter.senderId);
  const results = filtering ? filterMessages(historyMessages.filter((m) => !m.deleted_for_everyone), filter) : [];

  function jumpTo(messageId: string) {
    if (!document.getElementById(`msg-${messageId}`)) { toast("This older message is shown in the search results above."); return; }
    document.getElementById(`msg-${messageId}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    setHighlightId(messageId);
    setTimeout(() => setHighlightId((h) => (h === messageId ? null : h)), 2000);
  }

  async function exportChat() {
    const name = title ?? "Chat";
    const toastId = toast.loading("Preparing full chat export…");
    let rows: Message[];
    try { rows = await qc.fetchQuery({ queryKey: ["messages-full", id], queryFn: loadFullHistory, staleTime: 30_000 }); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Export failed", { id: toastId }); return; }
    toast.dismiss(toastId);
    const content = exportChatText(name, rows, ((m: Message) => (m.sender_id === me?.id ? "You" : m.profiles?.display_name ?? "Member")) as never);
    const url = URL.createObjectURL(new Blob([content], { type: "text/plain;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${name.replace(/[^\w-]+/g, "_")}-chat.txt`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("Chat exported");
  }

  function insertEmoji(emoji: string) {
    setText((t) => t + emoji);
    setActivity("typing");
  }

  async function sendSticker(kind: "sticker" | "gif", url: string) {
    setPickerOpen(false);
    await send(kind, null, url, null, null, false);
  }

  async function saveSticker(mediaPath: string) {
    if (!me) return;
    const { error } = await supabase.from("sticker_favorites").insert({ user_id: me.id, media_path: mediaPath });
    if (error && error.code !== "23505") {
      toast.error(error.message);
      return;
    }
    toast.success("Sticker saved to favorites");
  }

  /** Receipt: tells senders their message reached this device (drives the double tick). */
  async function markDelivered(rows: Pick<Message, "id" | "sender_id">[]) {
    if (!me) return;
    const incoming = rows.filter((r) => r.sender_id !== me.id);
    if (!incoming.length) return;
    await supabase
      .from("message_deliveries")
      .upsert(incoming.map((r) => ({ message_id: r.id, user_id: me.id })), {
        onConflict: "message_id,user_id",
        ignoreDuplicates: true,
      });
  }

  // Open chat = seen: record a per-message view for every incoming message so the
  // sender's ticks turn gold. One-view media is excluded — those are acknowledged
  // only when the viewer actually opens them.
  async function markSeen(rows: Pick<Message, "id" | "sender_id" | "one_view">[]) {
    if (!me) return;
    const incoming = rows.filter((r) => r.sender_id !== me.id && !r.one_view);
    if (!incoming.length) return;
    await supabase
      .from("message_views")
      .upsert(incoming.map((r) => ({ message_id: r.id, user_id: me.id })), {
        onConflict: "message_id,user_id",
        ignoreDuplicates: true,
      });
  }


  async function submitText(e: FormEvent) {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    setText("");
    setActivity("idle");
    await send("text", t, null, null, null);
  }

  function commitPending(next: PendingAttachment[]) {
    pendingListRef.current = next;
    setPendingList(next);
    setActivePendingId((current) =>
      current && next.some((item) => item.id === current) ? current : (next[0]?.id ?? null),
    );
  }

  /**
   * Preview chosen/pasted/captured media on-site first; it only uploads when
   * the user sends it. New items join the tray instead of replacing it, so
   * several photos/videos can be pasted or picked and sent together.
   */
  function addPendingFiles(files: File[], source: PendingAttachment["source"]) {
    if (!files.length) return;
    const room = MAX_PENDING_ATTACHMENTS - pendingListRef.current.length;
    if (room <= 0) {
      toast.error(`You can preview up to ${MAX_PENDING_ATTACHMENTS} attachments at a time. Send or cancel some first.`);
      return;
    }
    const accepted = files.slice(0, room);
    if (accepted.length < files.length) {
      toast.error(`Only the first ${accepted.length} were added — up to ${MAX_PENDING_ATTACHMENTS} attachments at a time.`);
    }
    const items = accepted.map((raw) => {
      const file = normalizeAttachmentFile(raw);
      return {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
        file,
        kind: attachmentKind(file),
        url: URL.createObjectURL(file),
        source,
      } satisfies PendingAttachment;
    });
    commitPending([...pendingListRef.current, ...items]);
    // Show the newest capture/paste large; earlier items stay as thumbnails.
    setActivePendingId(items[items.length - 1]!.id);
  }

  function pickFile(file: File, source: PendingAttachment["source"] = "file") {
    addPendingFiles([file], source);
  }

  function removePending(item: PendingAttachment) {
    URL.revokeObjectURL(item.url);
    if (attachmentEditingId === item.id) setAttachmentEditingId(null);
    commitPending(pendingListRef.current.filter((entry) => entry.id !== item.id));
  }

  function cancelPending() {
    pendingListRef.current.forEach((item) => URL.revokeObjectURL(item.url));
    setAttachmentEditingId(null);
    commitPending([]);
  }

  /** Discard a camera capture and reopen the camera to take it again. */
  function retakePending(item: PendingAttachment) {
    removePending(item);
    setCameraOpen(true);
  }

  // Ctrl+V anywhere in the chat (not just the composer) previews pasted
  // photos/videos. Pastes aimed at another text field or an open dialog
  // (search, edit, report, camera…) are left alone, and a plain-text paste
  // into the composer still inserts text as usual.
  useEffect(() => {
    function onPaste(event: ClipboardEvent) {
      if (event.defaultPrevented || !canPasteMediaRef.current) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (target?.closest('[role="dialog"], [role="alertdialog"], textarea, [contenteditable="true"]')) return;
      const input = target?.closest("input");
      if (input && !input.hasAttribute("data-chat-composer")) return;
      const files = clipboardMediaFiles(event.clipboardData);
      if (!files.length) return;
      event.preventDefault();
      addPendingFiles(files, "paste");
    }
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
    // addPendingFiles only touches refs/setState, so one registration is enough.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Unsent previews belong to this conversation only: drop them (and their
  // object URLs) when switching chats or leaving the page.
  useEffect(() => {
    return () => {
      pendingListRef.current.forEach((item) => URL.revokeObjectURL(item.url));
      pendingListRef.current = [];
      setPendingList([]);
      setActivePendingId(null);
      setAttachmentEditingId(null);
    };
  }, [id]);

  function captureCameraPhoto() {
    const video = cameraVideoRef.current;
    if (!video?.videoWidth || !video.videoHeight) {
      toast.error("The camera is still starting. Try again in a moment.");
      return;
    }
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const context = canvas.getContext("2d");
    if (!context) {
      toast.error("Could not capture this photo.");
      return;
    }
    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
      if (!blob) {
        toast.error("Could not capture this photo.");
        return;
      }
      pickFile(new File([blob], `camera-${Date.now()}.jpg`, { type: "image/jpeg" }), "camera");
      setCameraOpen(false);
    }, "image/jpeg", 0.92);
  }

  function toggleCameraRecording() {
    if (cameraRecording) {
      cameraRecorderRef.current?.stop();
      return;
    }
    if (typeof MediaRecorder === "undefined") {
      toast.error("Video recording is not supported in this browser.");
      return;
    }
    const stream = cameraStreamRef.current;
    if (!stream) return;
    const mimeType = ["video/webm;codecs=vp9", "video/webm", "video/mp4"].find((type) => MediaRecorder.isTypeSupported(type));
    const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    cameraRecorderRef.current = recorder;
    cameraChunksRef.current = [];
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) cameraChunksRef.current.push(event.data);
    };
    recorder.onstop = () => {
      const blob = new Blob(cameraChunksRef.current, { type: recorder.mimeType || mimeType || "video/webm" });
      cameraRecorderRef.current = null;
      setCameraRecording(false);
      setCameraOpen(false);
      if (blob.size > 0) {
        const extension = blob.type.includes("mp4") ? "mp4" : "webm";
        pickFile(new File([blob], `camera-${Date.now()}.${extension}`, { type: blob.type }), "camera");
      }
    };
    recorder.start();
    setCameraRecording(true);
  }

  async function saveEdit() {
    if (!me || !editing || !editText.trim()) return;
    setBusy(true);
    try {
      const body = await encryptText(id, me.id, editText.trim());
      const { error } = await supabase.rpc("edit_own_text_message", { p_message: editing.id, p_body: body });
      if (error) throw error;
      await qc.invalidateQueries({ queryKey: ["messages", id] });
      await qc.invalidateQueries({ queryKey: ["message-edit-history", editing.id] });
      setEditing(null);
    } catch (error) { toast.error(error instanceof Error ? error.message : "Could not edit message"); }
    finally { setBusy(false); }
  }

  /**
   * Send every previewed attachment, one message each, in tray order.
   * Items leave the tray only after their message is saved; on the first
   * failure the rest stay previewed so nothing is silently lost.
   */
  async function sendPending() {
    if (!pendingListRef.current.length || !me || busy) return;
    const items = [...pendingListRef.current];
    const oneViewFlag = oneView;
    setBusy(true);
    try {
      for (const [index, item] of items.entries()) {
        const sent = await sendAttachmentAfterUpload({
          upload: () => uploadFile("media", item.file),
          // Only the first attachment carries the reply quote.
          send: (path) => send(item.kind, null, path, item.file.name, null, oneViewFlag, index === 0 ? undefined : null),
          onSent: () => removePending(item),
        });
        if (!sent) break;
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setBusy(false);
    }
  }

  async function sendVoiceNow() {
    if (!pendingVoice || !me) return;
    const { file, duration, url } = pendingVoice;
    setBusy(true);
    try {
      const path = await uploadFile("media", file);
      if (await send("voice", null, path, file.name, duration)) {
        URL.revokeObjectURL(url);
        setPendingVoice(null);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not send voice note");
    } finally {
      setBusy(false);
    }
  }

  /** Schedule whatever is in the composer (text / attachment / voice) for sendAt. */
  async function scheduleCurrent(sendAt: number) {
    if (!me || !scheduleTarget) return;
    setBusy(true);
    try {
      if (scheduleTarget === "text") {
        const t = text.trim();
        if (!t) return;
        await addScheduled({
          conversationId: id,
          senderId: me.id,
          kind: "text",
          body: await encryptText(id, me.id, t),
          preview: t.slice(0, 80),
          mediaPath: null,
          fileName: null,
          durationSeconds: null,
          oneView,
          replyToId: replyTo?.id ?? null,
          sendAt,
        });
        setText("");
        setReplyTo(null);
        if (oneView) setOneView(false);
        setActivity("idle");
      } else if (scheduleTarget === "pending" && pendingListRef.current.length) {
        // Hold-to-schedule covers the whole tray: every previewed attachment
        // is uploaded now and scheduled for the same time, one message each.
        const items = [...pendingListRef.current];
        for (const [index, item] of items.entries()) {
          const path = await uploadFile("media", item.file);
          await addScheduled({
            conversationId: id,
            senderId: me.id,
            kind: item.kind,
            body: null,
            preview: item.file.type.startsWith("video/") ? `🎬 ${item.file.name}` : item.kind === "image" ? `📷 ${item.file.name}` : `📎 ${item.file.name}`,
            mediaPath: path,
            fileName: item.file.name,
            durationSeconds: null,
            oneView,
            replyToId: index === 0 ? (replyTo?.id ?? null) : null,
            sendAt,
          });
          removePending(item);
        }
        setReplyTo(null);
        if (oneView) setOneView(false);
      } else if (scheduleTarget === "voice" && pendingVoice) {
        const { file, duration, url } = pendingVoice;
        const path = await uploadFile("media", file);
        await addScheduled({
          conversationId: id,
          senderId: me.id,
          kind: "voice",
          body: null,
          preview: `🎤 Voice note (${formatDuration(duration)})`,
          mediaPath: path,
          fileName: file.name,
          durationSeconds: duration,
          oneView,
          replyToId: replyTo?.id ?? null,
          sendAt,
        });
        URL.revokeObjectURL(url);
        setPendingVoice(null);
        setReplyTo(null);
        if (oneView) setOneView(false);
      }
      toast.success(`Scheduled for ${formatScheduleTime(sendAt)}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not schedule message");
      throw err;
    } finally {
      setBusy(false);
      setScheduleTarget(null);
    }
  }

  async function toggleRecording() {
    if (recording) {
      recorderRef.current?.stop();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      recorderRef.current = rec;
      chunksRef.current = [];
      recordStartRef.current = Date.now();
      rec.ondataavailable = (ev) => chunksRef.current.push(ev.data);
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        setRecording(false);
        setActivity("idle");
        const blob = new Blob(chunksRef.current, { type: rec.mimeType || "audio/webm" });
        const duration = Math.max(1, Math.round((Date.now() - recordStartRef.current) / 1000));
        const file = new File([blob], `voice-${Date.now()}.webm`, { type: blob.type });
        // Preview first so the voice note can be sent now (tap) or scheduled (hold send 3s).
        setPendingVoice({ file, duration, url: URL.createObjectURL(blob) });
      };
      rec.start();
      setRecording(true);
      setActivity("recording");
    } catch {
      toast.error("Microphone permission needed for voice notes");
    }
  }

  async function leave() {
    if (!me) return;
    const { error } = await supabase
      .from("conversation_members")
      .delete()
      .eq("conversation_id", id)
      .eq("user_id", me.id);
    if (error) {
      toast.error(error.message);
      return;
    }
    qc.invalidateQueries({ queryKey: ["conversations"] });
    navigate({ to: "/chat" });
  }

  async function toggleMute() {
    if (!me) return;
    const muted = !!myMember?.muted;
    const { error } = await supabase
      .from("conversation_members")
      .update({ muted: !muted })
      .eq("conversation_id", id)
      .eq("user_id", me.id);
    if (error) {
      toast.error(error.message);
      return;
    }
    qc.invalidateQueries({ queryKey: ["conversation", id] });
    qc.invalidateQueries({ queryKey: ["conversations"] });
    toast.success(muted ? "Notifications unmuted" : "Chat muted");
  }

  async function pinLast() {
    const last = messages.data?.[messages.data.length - 1];
    if (!last) {
      toast.error("Nothing to pin yet");
      return;
    }
    const body =
      last.kind === "text"
        ? last.body
        : last.kind === "image"
          ? "📷 Photo"
          : last.kind === "sticker"
            ? "🖼️ Sticker"
            : last.kind === "gif"
              ? "GIF"
              : last.kind === "voice"
                ? "🎤 Voice note"
                : `📎 ${last.file_name ?? "File"}`;
    const { error } = await supabase
      .from("conversations")
      .update({ pinned_body: body, pinned_at: last.created_at })
      .eq("id", id);
    if (error) {
      toast.error(error.message);
      return;
    }
    qc.invalidateQueries({ queryKey: ["conversation", id] });
    toast.success("Announcement pinned");
  }

  async function deleteForMe(messageId: string) {
    if (!me) return;
    const { error } = await supabase.from("message_deletes").insert({ message_id: messageId, user_id: me.id });
    if (error) {
      toast.error(error.message);
      return;
    }
    qc.setQueryData<Message[]>(["messages", id], (cur) => (cur ?? []).filter((m) => m.id !== messageId));
  }

  async function deleteForEveryone(messageId: string) {
    const { error } = await supabase.from("messages").update({ deleted_for_everyone: true }).eq("id", messageId);
    if (error) {
      toast.error(error.message);
      return;
    }
    qc.setQueryData<Message[]>(["messages", id], (cur) =>
      (cur ?? []).map((m) => (m.id === messageId ? { ...m, deleted_for_everyone: true } : m)),
    );
    toast.success("Message deleted for everyone");
  }

  const lastMessage = messages.data?.[messages.data.length - 1];

  async function clearChat() {
    const { error } = await supabase.rpc("clear_chat", { p_conversation: id });
    setConfirm(null);
    if (error) return void toast.error(error.message);
    qc.setQueryData<Message[]>(["messages", id], []);
    toast.success("Chat cleared from your side");
  }

  async function block() {
    if (!me || !other) return;
    const { error } = await supabase.from("user_blocks").insert({ blocker_id: me.id, blocked_id: other.user_id });
    setConfirm(null);
    if (error && error.code !== "23505") return void toast.error(error.message);
    void qc.invalidateQueries({ queryKey: ["block", id] });
    toast.success(`${other.profiles.display_name} blocked`);
  }

  async function unblock() {
    if (!me || !other) return;
    if (!premium) return void navigate({ to: "/premium" });
    const { error } = await supabase.from("user_blocks").delete().eq("blocker_id", me.id).eq("blocked_id", other.user_id);
    if (error) return void toast.error(error.message);
    void qc.invalidateQueries({ queryKey: ["block", id] });
    toast.success(`${other.profiles.display_name} unblocked`);
  }

  async function submitReport() {
    if (!me || !other) return;
    const { error } = await supabase
      .from("user_reports")
      .insert({ reporter_id: me.id, reported_id: other.user_id, conversation_id: id, reason: reason.trim() });
    if (error) return void toast.error(error.message);
    const alsoBlock = reportMode === "block";
    setReportMode(null);
    setReason("");
    toast.success("Report sent — thank you");
    if (alsoBlock) await block();
  }

  return (
    <div className="mx-auto flex h-[calc(100dvh-3.5rem)] max-w-3xl flex-col lg:h-dvh">
      {/* header */}
      <header className="flex items-center gap-3 border-b border-border px-4 py-2.5">
        <Button
          variant="ghost"
          size="icon"
          className="lg:hidden"
          onClick={() => navigate({ to: "/chat" })}
          aria-label="Back to chats"
        >
          <ArrowLeft className="h-5 w-5" />
        </Button>
        {isDm && other ? (
          <UserAvatar profile={other.profiles} showOnline />
        ) : (
          <span className="flex h-10 w-10 items-center justify-center rounded-full bg-secondary text-gold">
            {isChannel ? <Pin className="h-5 w-5" /> : <Users className="h-5 w-5" />}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-semibold">{title ?? "Loading…"}</h2>
          <p className={cn("flex min-w-0 items-center gap-1 text-xs text-muted-foreground", (activityLabel || (isDm && otherOnline)) && "text-gold")}>
            {myMember?.muted && <BellOff className="inline h-3 w-3 shrink-0" />}
            {activityLabel ? (
              <>
                {activityKind === "recording" ? <RecordingBars /> : <TypingDots />}
                {activityLabel}
              </>
            ) : isDm ? (
              other ? (
                <ScrollingSubtitle text={chatBlocked ? "encrypted" : otherOnline ? "Online" : other.profiles.last_seen_at ? `Last seen ${formatLastSeen(other.profiles.last_seen_at)}` : "Last seen a while ago"} />
              ) : (
                "encrypted"
              )
            ) : (
              <ScrollingSubtitle text={`${members.length} ${members.length === 1 ? "member" : "members"}${isChannel ? " · broadcast channel · encrypted" : " · group · encrypted"}`} />
            )}
          </p>
        </div>
        {isDm && other && !chatBlocked && (
          <>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Voice call"
              disabled={call.status !== "idle"}
              onClick={() => call.start(id, other.user_id, other.profiles.display_name, false)}
            >
              <Phone className="h-5 w-5" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Video call"
              disabled={call.status !== "idle"}
              onClick={() => call.start(id, other.user_id, other.profiles.display_name, true)}
            >
              <Video className="h-5 w-5" />
            </Button>
          </>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label="Options">
              <MoreHorizontal className="h-5 w-5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={toggleMute}>
              {myMember?.muted ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
              {myMember?.muted ? "Unmute notifications" : "Mute notifications"}
            </DropdownMenuItem>
            {isChannel && conv.data?.created_by === me?.id && (
              <DropdownMenuItem onClick={pinLast}>
                <Pin className="h-4 w-4" /> Pin latest message
              </DropdownMenuItem>
            )}
            <DropdownMenuItem onClick={() => setSearchOpen(true)}>
              <Search className="h-4 w-4" /> Search chat
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => void exportChat()}>
              <Download className="h-4 w-4" /> Export chat
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setSoundsOpen(true)}>
              <BellRing className="h-4 w-4" /> Notification sounds
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setWallpaperOpen(true)}>
              <Palette className="h-4 w-4" /> Chat wallpaper
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setConfirm("clear")}>
              <Eraser className="h-4 w-4" /> Clear chat
            </DropdownMenuItem>
            {isDm && other && (
              <>
                {iBlocked ? (
                  <DropdownMenuItem onClick={() => (premium ? unblock() : navigate({ to: "/premium" }))}>
                    <Ban className="h-4 w-4" /> {premium ? "Unblock" : "Unblock (Premium)"}
                  </DropdownMenuItem>
                ) : (
                  <DropdownMenuItem onClick={() => setConfirm("block")}>
                    <Ban className="h-4 w-4" /> Block
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onClick={() => setReportMode("report")}>
                  <Flag className="h-4 w-4" /> Report
                </DropdownMenuItem>
                {!iBlocked && (
                  <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={() => setReportMode("block")}>
                    <ShieldAlert className="h-4 w-4" /> Report and block
                  </DropdownMenuItem>
                )}
              </>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="text-destructive focus:text-destructive"
              onClick={leave}
            >
              <LogOut className="h-4 w-4" /> Leave
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </header>

      {/* pinned announcement */}
      {isChannel && conv.data?.pinned_body && (
        <div className="flex items-start gap-2 border-b border-border bg-accent px-4 py-2 text-sm text-accent-foreground">
          <Pin className="mt-0.5 h-4 w-4 shrink-0" />
          <span className="min-w-0">
            <span className="block font-semibold">Pinned announcement</span>
            <span className="block truncate">{conv.data.pinned_body}</span>
          </span>
        </div>
      )}

      {keysLocked && (
        <form onSubmit={unlockKeys} className="flex flex-wrap items-center gap-2 border-b border-border bg-secondary/60 px-4 py-3 text-sm">
          <span className="w-full text-foreground sm:w-auto sm:flex-1">
            Your messages are locked on this device. Enter your account password to read them.
          </span>
          <Input
            type="password"
            autoComplete="current-password"
            value={unlockPassword}
            onChange={(e) => setUnlockPassword(e.target.value)}
            placeholder="Password"
            aria-label="Account password"
            className="h-9 w-44"
          />
          <Button type="submit" size="sm" disabled={unlocking || !unlockPassword}>
            {unlocking ? "Unlocking…" : "Unlock"}
          </Button>
        </form>
      )}

      <Dialog open={soundsOpen} onOpenChange={setSoundsOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Notification sounds</DialogTitle></DialogHeader>
          <SoundSettings scope={id} />
        </DialogContent>
      </Dialog>

      {searchOpen && (
        <div className="space-y-2 border-b border-border bg-card px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <Input autoFocus value={filter.keyword} onChange={(e) => setFilter((f) => ({ ...f, keyword: e.target.value }))} placeholder="Search messages" aria-label="Search keyword" className="h-9 min-w-40 flex-1" />
            <Input type="date" value={filter.date} onChange={(e) => setFilter((f) => ({ ...f, date: e.target.value }))} aria-label="Filter by date" className="h-9 w-40" />
            <select value={filter.senderId} onChange={(e) => setFilter((f) => ({ ...f, senderId: e.target.value }))} aria-label="Filter by sender" className="h-9 rounded-md border border-input bg-background px-2 text-sm">
              <option value="">Anyone</option>
              {members.map((m) => <option key={m.user_id} value={m.user_id}>{m.user_id === me?.id ? "You" : m.profiles.display_name}</option>)}
            </select>
            <Button type="button" variant="ghost" size="icon" aria-label="Close search" onClick={() => { setSearchOpen(false); setFilter({ keyword: "", date: "", senderId: "" }); }}><X className="h-4 w-4" /></Button>
          </div>
          {filtering && (
            <div className="max-h-56 overflow-y-auto rounded-lg border border-border">
              <p className="px-3 py-1.5 text-xs text-muted-foreground">{fullHistory.isFetching ? "Searching full history… " : ""}{results.length} result{results.length === 1 ? "" : "s"}</p>
              {results.slice().reverse().map((m) => (
                <button key={m.id} type="button" onClick={() => jumpTo(m.id)} className="block w-full border-t border-border px-3 py-2 text-left text-sm hover:bg-secondary">
                  <span className="text-xs text-muted-foreground">{m.sender_id === me?.id ? "You" : m.profiles?.display_name} · {new Date(m.created_at).toLocaleString()}</span>
                  <span className="line-clamp-1 block">{messageText(m)}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* messages */}
      <div className="flex-1 space-y-2 overflow-y-auto px-4 py-4" style={messagesStyle}>
        {messages.isLoading && <p className="text-sm text-muted-foreground">Loading messages…</p>}
        {messages.data?.length === 0 && (
          <p className="py-10 text-center text-sm text-muted-foreground">
            No messages yet — say hello 👋
          </p>
        )}
        {messages.data?.map((m) => (
          <MessageBubble
            key={m.id}
            message={m}
            mine={m.sender_id === me?.id}
            meId={me?.id ?? ""}
            premium={premium}
            members={members}
            onDeleteForMe={deleteForMe}
            onDeleteForEveryone={deleteForEveryone}
            onSaveSticker={(p) => void saveSticker(p)}
            onEdit={(message) => { setEditing(message); setEditText(message.body ?? ""); }}
            onReply={setReplyTo}
            quoted={m.reply_to_id ? byId.get(m.reply_to_id) : undefined}
            highlight={highlightId === m.id}
            reactions={reactions.filter((r) => r.message_id === m.id)}
            onReact={(emoji, current) => void toggleReaction(id, m.id, me?.id ?? "", emoji, current)}
          />
        ))}
        {activityLabel && (
          <div className="flex w-fit items-center gap-2 rounded-2xl bg-secondary px-3 py-2 text-xs text-secondary-foreground">
            {activityKind === "recording" ? <RecordingBars /> : <TypingDots />}
            {activityLabel}
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* composer */}
      <form onSubmit={submitText} className="border-t border-border p-3">
        {replyTo && (
          <div className="mb-2 flex items-start gap-2 rounded-xl border-l-4 border-gold bg-secondary px-3 py-2 text-sm">
            <Reply className="mt-0.5 h-4 w-4 shrink-0 text-gold" />
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-gold">Replying to {replyTo.sender_id === me?.id ? "yourself" : replyTo.profiles?.display_name}</p>
              <p className="truncate text-muted-foreground">{messageText(replyTo)}</p>
            </div>
            <Button type="button" variant="ghost" size="icon" className="h-6 w-6" aria-label="Cancel reply" onClick={() => setReplyTo(null)}><X className="h-4 w-4" /></Button>
          </div>
        )}
        {activePending && (
          <div className="mb-2 grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3 rounded-xl border border-border bg-card p-3">
            <div className="min-w-0 space-y-2">
              <p className="text-xs font-medium text-muted-foreground">
                {pendingList.length > 1
                  ? `${pendingList.length} attachments ready — tap a thumbnail to preview it`
                  : activePending.source === "paste"
                    ? "Pasted attachment ready to send"
                    : activePending.source === "camera"
                      ? "Camera capture ready to send"
                      : "Attachment ready to send"}
              </p>
              {activePending.kind === "image" ? (
                <img src={activePending.url} alt="Attachment preview" className="max-h-64 max-w-full rounded-lg object-contain" />
              ) : activePending.file.type.startsWith("video/") ? (
                <video key={activePending.id} src={activePending.url} className="max-h-64 w-full rounded-lg bg-black object-contain" muted playsInline controls preload="metadata" aria-label="Video attachment preview" />
              ) : (
                <span className="flex h-20 w-20 items-center justify-center rounded-lg bg-secondary">
                  <FileText className="h-6 w-6" />
                </span>
              )}
              {pendingList.length > 1 && (
                <div className="flex flex-wrap gap-2" aria-label="Attachments waiting to send">
                  {pendingList.map((item) => (
                    <span key={item.id} className="relative inline-block">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setActivePendingId(item.id)}
                        aria-label={`Preview ${item.file.name}`}
                        aria-pressed={item.id === activePending.id}
                        className={cn(
                          "block h-14 w-14 overflow-hidden rounded-lg border border-border bg-secondary",
                          item.id === activePending.id && "ring-2 ring-gold",
                        )}
                      >
                        {item.kind === "image" ? (
                          <img src={item.url} alt="" className="h-full w-full object-cover" />
                        ) : item.file.type.startsWith("video/") ? (
                          <video src={item.url} muted playsInline preload="metadata" className="h-full w-full object-cover" aria-hidden />
                        ) : (
                          <span className="flex h-full w-full items-center justify-center">
                            <FileText className="h-5 w-5" />
                          </span>
                        )}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => removePending(item)}
                        aria-label={`Remove ${item.file.name}`}
                        className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-destructive text-destructive-foreground disabled:opacity-50"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
              <p className="truncate text-sm font-medium">
                {activePending.file.name}
                <span className="ml-2 font-normal text-muted-foreground">
                  {activePending.file.size >= 1024 * 1024
                    ? `${(activePending.file.size / (1024 * 1024)).toFixed(1)} MB`
                    : `${Math.max(1, Math.round(activePending.file.size / 1024))} KB`}
                </span>
              </p>
              <div className="flex flex-wrap gap-2">
                {(activePending.kind === "image" || activePending.file.type.startsWith("video/")) && (
                  <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => setAttachmentEditingId(activePending.id)}>
                    {activePending.kind === "image" ? <Crop className="mr-1 h-4 w-4" /> : <Scissors className="mr-1 h-4 w-4" />}
                    {activePending.kind === "image" ? "Crop" : "Trim"}
                  </Button>
                )}
                {activePending.source === "camera" && (
                  <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => retakePending(activePending)}>
                    <RotateCcw className="mr-1 h-4 w-4" /> Retake
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant={oneView ? "default" : "secondary"}
                  aria-pressed={oneView}
                  aria-label="Toggle one view for these attachments"
                  onClick={() => setOneView((v) => !v)}
                >
                  <Eye className="mr-1.5 h-4 w-4" /> {oneView ? "One view: on" : "One view: off"}
                </Button>
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              <LongPressSendButton
                busy={busy}
                label={
                  pendingList.length > 1
                    ? `Send ${pendingList.length} attachments — hold 3 seconds to schedule`
                    : "Send attachment — hold 3 seconds to schedule"
                }
                onSend={() => void sendPending()}
                onLongPress={() => setScheduleTarget("pending")}
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                {pendingList.length > 1 ? ` Send (${pendingList.length})` : " Send"}
              </LongPressSendButton>
              <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={cancelPending} aria-label="Cancel attachments">
                <X className="h-4 w-4" /> Cancel
              </Button>
            </div>
          </div>
        )}
        {pendingVoice && (
          <div className="mb-2 flex items-center gap-3 rounded-xl border border-border bg-card p-3">
            <audio src={pendingVoice.url} controls className="h-10 min-w-0 flex-1" aria-label="Voice note preview" />
            <span className="shrink-0 text-sm text-muted-foreground">{formatDuration(pendingVoice.duration)}</span>
            <LongPressSendButton
              busy={busy}
              label="Send voice note — hold 3 seconds to schedule"
              onSend={() => void sendVoiceNow()}
              onLongPress={() => setScheduleTarget("voice")}
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Send
            </LongPressSendButton>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              aria-label="Discard voice note"
              onClick={() => {
                URL.revokeObjectURL(pendingVoice.url);
                setPendingVoice(null);
              }}
            >
              <X className="h-4 w-4" /> Cancel
            </Button>
          </div>
        )}
        <div className="flex items-center gap-2">
        {isDm && chatBlocked ? (
          <div className="flex w-full flex-wrap items-center justify-center gap-2 py-2 text-center text-sm text-muted-foreground">
            {iBlocked ? (
              <>
                <span>You blocked {other?.profiles.display_name}.</span>
                {premium ? (
                  <Button type="button" size="sm" variant="secondary" onClick={unblock}>
                    Unblock
                  </Button>
                ) : (
                  <Button type="button" size="sm" variant="secondary" onClick={() => navigate({ to: "/premium" })}>
                    Unblock with Premium
                  </Button>
                )}
              </>
            ) : (
              <span>You can’t send messages in this chat.</span>
            )}
          </div>
        ) : canPost ? (
          <>
            {me && (
              <Popover open={pickerOpen} onOpenChange={setPickerOpen}>
                <PopoverTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Emoji, stickers and GIFs"
                    disabled={recording}
                  >
                    <SmilePlus className={cn("h-5 w-5", pickerOpen && "text-gold")} />
                  </Button>
                </PopoverTrigger>
                <ChatPicker
                  meId={me.id}
                  onEmoji={insertEmoji}
                  onSticker={(p) => void sendSticker("sticker", p)}
                  onGif={(u) => void sendSticker("gif", u)}
                />
              </Popover>
            )}
            <input type="file" accept="image/*,video/*" multiple className="hidden" id={`img-${id}`} onChange={(e) => { addPendingFiles(Array.from(e.target.files ?? []), "file"); e.currentTarget.value = ""; }} />
            <input type="file" multiple className="hidden" id={`file-${id}`} onChange={(e) => { addPendingFiles(Array.from(e.target.files ?? []), "file"); e.currentTarget.value = ""; }} />
            <Button type="button" variant="ghost" size="icon" aria-label="Take photo or video" onClick={() => setCameraOpen(true)}>
              <Camera className="h-5 w-5" />
            </Button>
            <Button type="button" variant="ghost" size="icon" asChild>
              <label htmlFor={`img-${id}`} aria-label="Send image" className="cursor-pointer">
                <ImageIcon className="h-5 w-5" />
              </label>
            </Button>
            <Button type="button" variant="ghost" size="icon" asChild>
              <label htmlFor={`file-${id}`} aria-label="Send file" className="cursor-pointer">
                <Paperclip className="h-5 w-5" />
              </label>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={toggleRecording}
              aria-label={recording ? "Stop recording" : "Record voice note"}
              className={cn(recording && "text-destructive")}
            >
              {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Mic className={cn("h-5 w-5", recording && "animate-pulse")} />}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-pressed={oneView}
              aria-label="One view: next message can be seen only once"
              title="One view — next message disappears after the recipient opens it once"
              onClick={() => setOneView((v) => !v)}
              className={cn(oneView && "text-gold")}
            >
              <Eye className="h-5 w-5" />
            </Button>
            {recording ? (
              <div className="flex h-10 flex-1 items-center gap-2 rounded-md border border-destructive/40 px-3 text-sm text-destructive">
                <RecordingBars /> Recording voice note…
              </div>
            ) : (
              <Input
                data-chat-composer="true"
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  setActivity(e.target.value ? "typing" : "idle");
                }}
                onBlur={() => setActivity("idle")}
                placeholder={oneView ? "One-view message — type and send" : "Type a message"}
              />
            )}
            <ScheduledCountButton conversationId={id} onClick={() => setScheduledOpen(true)} />
            <LongPressSendButton
              disabled={!text.trim()}
              className="h-10 w-10 px-0"
              onSend={() => void submitText({ preventDefault: () => {} } as FormEvent)}
              onLongPress={() => {
                if (text.trim()) setScheduleTarget("text");
              }}
            >
              <Send className="h-4 w-4" />
            </LongPressSendButton>
          </>
        ) : (
          <p className="w-full py-2 text-center text-sm text-muted-foreground">
            Only channel admins can broadcast here — this feed is read-only for subscribers.
          </p>
        )}
        </div>
      </form>

      <SchedulePickerDialog
        open={scheduleTarget !== null}
        onOpenChange={(o) => !o && setScheduleTarget(null)}
        preview={
          scheduleTarget === "text"
            ? text.trim().slice(0, 80)
            : scheduleTarget === "voice"
              ? `🎤 Voice note (${pendingVoice ? formatDuration(pendingVoice.duration) : ""})`
              : pendingList.length > 1
                ? `📎 ${pendingList.length} attachments`
                : activePending
                  ? `📎 ${activePending.file.name}`
                  : ""
        }
        onConfirm={scheduleCurrent}
      />
      <ScheduledListDialog open={scheduledOpen} onOpenChange={setScheduledOpen} conversationId={id} />

      <AlertDialog open={confirm !== null} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirm === "clear" ? "Clear this chat?" : `Block ${other?.profiles.display_name ?? "this person"}?`}</AlertDialogTitle>
            <AlertDialogDescription>
              {confirm === "clear"
                ? "All messages in this chat will be removed from your side only. The other person still keeps their copy."
                : premium
                  ? "They won’t be able to message you here. You can unblock anytime."
                  : "They won’t be able to message you here. Unblocking is a Premium feature."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => (confirm === "clear" ? clearChat() : block())}>
              {confirm === "clear" ? "Clear chat" : "Block"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={reportMode !== null} onOpenChange={(o) => !o && setReportMode(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{reportMode === "block" ? "Report and block" : "Report"} {other?.profiles.display_name}</DialogTitle>
            <DialogDescription>Tell us what happened. Our team reviews every report.</DialogDescription>
          </DialogHeader>
          <Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (spam, harassment, scam…)" maxLength={2000} />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setReportMode(null)}>Cancel</Button>
            <Button variant="destructive" disabled={reason.trim().length < 3} onClick={submitReport}>
              {reportMode === "block" ? "Report & block" : "Send report"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={cameraOpen} onOpenChange={(open) => { if (!open && cameraRecording) return; setCameraOpen(open); }}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Capture a photo or video</DialogTitle>
            <DialogDescription>After capturing, you will see a preview — send it, retake it, or cancel.</DialogDescription>
          </DialogHeader>
          <video ref={cameraVideoRef} autoPlay muted playsInline className="aspect-video w-full rounded-md bg-muted object-cover" />
          <DialogFooter className="gap-2 sm:gap-0">
            <Button type="button" variant="ghost" disabled={cameraRecording} onClick={() => setCameraOpen(false)}>Cancel</Button>
            <Button type="button" variant="outline" disabled={!cameraReady || cameraRecording} onClick={captureCameraPhoto}>Take photo</Button>
            <Button type="button" disabled={!cameraReady} variant={cameraRecording ? "destructive" : "default"} onClick={toggleCameraRecording}>
              {cameraRecording ? "Stop video" : "Record video"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {editingPending && (
        <Suspense fallback={<p className="p-4">Loading attachment…</p>}>
          <AttachmentEditor
            file={editingPending.file}
            url={editingPending.url}
            onClose={() => setAttachmentEditingId(null)}
            onApply={(file) => {
              const edited = normalizeAttachmentFile(file);
              URL.revokeObjectURL(editingPending.url);
              commitPending(
                pendingListRef.current.map((item) =>
                  item.id === editingPending.id
                    ? { ...item, file: edited, kind: attachmentKind(edited), url: URL.createObjectURL(edited) }
                    : item,
                ),
              );
            }}
          />
        </Suspense>
      )}
      <Dialog open={!!editing} onOpenChange={open => { if (!open && !busy) setEditing(null); }}><DialogContent><DialogHeader><DialogTitle>Edit message</DialogTitle></DialogHeader><Textarea aria-label="Edited message" value={editText} onChange={e => setEditText(e.target.value)} maxLength={10000} /><DialogFooter><Button variant="ghost" disabled={busy} onClick={() => setEditing(null)}>Cancel</Button><Button disabled={busy || !editText.trim()} onClick={saveEdit}>Save changes</Button></DialogFooter></DialogContent></Dialog>
      <Dialog open={wallpaperOpen} onOpenChange={setWallpaperOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Chat wallpaper</DialogTitle>
            <DialogDescription>Pick a background for this chat. Only you see it, on this device.</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-3 gap-2">
            {WALLPAPER_PRESETS.map((w) => (
              <button
                key={w.id}
                type="button"
                onClick={() =>
                  chooseWallpaper(wallpaper?.kind === "preset" && wallpaper.id === w.id ? null : { kind: "preset", id: w.id })
                }
                className={cn(
                  "flex h-16 items-end justify-start rounded-xl border border-border p-1.5 text-[11px] font-medium",
                  wallpaper?.kind === "preset" && wallpaper.id === w.id && "ring-2 ring-gold",
                )}
                style={w.style}
                aria-pressed={wallpaper?.kind === "preset" && wallpaper.id === w.id}
              >
                {w.label}
              </button>
            ))}
            <label className="flex h-16 cursor-pointer items-center justify-center rounded-xl border border-dashed border-border text-[11px] text-muted-foreground hover:border-gold/60 hover:text-foreground">
              Upload photo
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void uploadWallpaper(f);
                }}
              />
            </label>
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => chooseWallpaper(null)} disabled={!wallpaper}>
              Remove wallpaper
            </Button>
            <Button onClick={() => setWallpaperOpen(false)}>Done</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function MessageBubble({
  message,
  mine,
  meId,
  premium,
  members,
  onDeleteForMe,
  onDeleteForEveryone,
  onSaveSticker,
  onEdit,
  onReply,
  quoted,
  highlight,
  reactions,
  onReact,
}: {
  message: Message;
  mine: boolean;
  meId: string;
  premium: boolean;
  members: ConversationMember[];
  onDeleteForMe: (id: string) => void;
  onDeleteForEveryone: (id: string) => void;
  onSaveSticker: (mediaPath: string) => void;
  onEdit: (message: Message) => void;
  onReply: (message: Message) => void;
  quoted?: Message | undefined;
  highlight?: boolean;
  reactions: Reaction[];
  onReact: (emoji: string, current?: string) => void;
}) {
  const myReaction = reactions.find((r) => r.user_id === meId)?.emoji;
  const nameOf = (uid: string) => members.find((mm) => mm.user_id === uid)?.profiles?.display_name ?? "Member";
  // Stickers and GIFs from the built-in pack are plain asset URLs, not storage paths.
  const storagePath = message.media_url?.startsWith("/") ? null : message.media_url;
  const { data: mediaSrc } = useMediaSrc(storagePath ? "media" : null, storagePath);
  const [opened, setOpened] = useState(false);
  const viewedByMe = message.message_views?.some((v) => v.user_id === meId) ?? false;
  const viewed = viewedByMe || opened;
  const tombstone = message.deleted_for_everyone && !premium;
  const expired = isOneViewExpired(!!mine, message.one_view, viewedByMe, opened, premium);
  const locked = !mine && message.one_view && !viewed;
  const stickerish = (message.kind === "sticker" || message.kind === "gif") && !tombstone && !expired && !locked;
  const stickerSrc = stickerish ? (message.media_url?.startsWith("/") ? message.media_url : mediaSrc) : null;

  // WhatsApp-style receipt for my own messages: ✓ sent, ✓✓ delivered, gold ✓✓ seen.
  // Seen is tracked with per-message views (robust against device clock skew),
  // falling back to the reader's last_read_at for older messages.
  const others = members.filter((m) => m.user_id !== meId);
  const deliveredCount = others.filter((o) => (message.message_deliveries ?? []).some((d) => d.user_id === o.user_id)).length;
  const seenCount = seenCountFor(message, others);
  const receipt = tickState(others.length, deliveredCount, seenCount);

  async function openOneView() {
    setOpened(true);
    if (!meId) return;
    const views = await supabase.from("message_views").insert({ message_id: message.id, user_id: meId });
    if (views.error) toast.error(views.error.message);
    if (!premium) {
      // view-once: gone for non-premium viewers after a single look
      const del = await supabase.from("message_deletes").insert({ message_id: message.id, user_id: meId });
      if (del.error) toast.error(del.error.message);
    }
  }

  const label = message.one_view ? "One view" : null;

  return (
    <div id={`msg-${message.id}`} className={cn("group flex items-end gap-1 rounded-xl transition-colors", mine ? "justify-end" : "justify-start", highlight && "bg-gold/15")}>
      {!mine && <UserAvatar profile={message.profiles} size="sm" />}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7 self-center opacity-60 transition-opacity hover:opacity-100"
            aria-label="Message options"
          >
            <MoreHorizontal className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align={mine ? "end" : "start"}>
          {!message.deleted_for_everyone && <DropdownMenuItem onClick={() => onReply(message)}><Reply className="h-4 w-4" /> Reply</DropdownMenuItem>}
          {message.body && canEditMessage(meId, message) && <DropdownMenuItem onClick={() => onEdit(message)}><Pencil className="h-4 w-4" /> Edit message</DropdownMenuItem>}
          <DropdownMenuItem onClick={() => onDeleteForMe(message.id)}>
            <Trash2 className="h-4 w-4" /> Delete for me
          </DropdownMenuItem>
          {message.kind === "sticker" && message.media_url && !tombstone && !expired && !locked && (
            <DropdownMenuItem onClick={() => onSaveSticker(message.media_url!)}>
              <Heart className="h-4 w-4" /> Save sticker
            </DropdownMenuItem>
          )}
          {mine && !message.deleted_for_everyone && (
            <DropdownMenuItem
              className="text-destructive focus:text-destructive"
              onClick={() => onDeleteForEveryone(message.id)}
            >
              <Trash2 className="h-4 w-4" /> Delete for everyone
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {!message.deleted_for_everyone && <ReactionPicker mine={mine} onPick={(e) => onReact(e, myReaction)} />}
      <div className={cn("flex max-w-[75%] flex-col", mine ? "items-end" : "items-start")}>
      <div
        className={cn(
          "max-w-full rounded-2xl text-sm",
          stickerish ? "px-0 py-0" : "px-3.5 py-2",
          !stickerish &&
            (mine
              ? "rounded-br-md bg-primary text-primary-foreground"
              : "rounded-bl-md border border-border bg-card"),
        )}
      >
        {!mine && !tombstone && (
          <div className="mb-0.5 text-xs font-semibold text-gold">{message.profiles.display_name}</div>
        )}
        {tombstone ? (
          <p className="flex items-center gap-1.5 italic opacity-80">
            <Trash2 className="h-4 w-4" /> This message was deleted
          </p>
        ) : expired ? (
          <p className="flex items-center gap-1.5 italic opacity-80">
            <Eye className="h-4 w-4" /> One-view message expired
          </p>
        ) : locked ? (
          <button
            onClick={openOneView}
            className="flex items-center gap-2 rounded-xl px-2 py-1.5"
            aria-label="Open one-view message"
          >
            <span className={cn("flex h-9 w-9 items-center justify-center rounded-full", mine ? "bg-primary-foreground/20" : "bg-secondary")}>
              <Eye className="h-4 w-4" />
            </span>
            <span>
              <span className="block font-medium">{message.kind === "text" ? "Hidden message" : "Tap to view once"}</span>
              <span className="block text-[11px] opacity-70">Disappears after one look</span>
            </span>
          </button>
        ) : (
          <>
            {quoted && (
              <button
                type="button"
                onClick={() => document.getElementById(`msg-${quoted.id}`)?.scrollIntoView({ behavior: "smooth", block: "center" })}
                className={cn("mb-1.5 block w-full rounded-lg border-l-4 border-gold px-2 py-1 text-left text-xs", mine ? "bg-primary-foreground/15" : "bg-secondary")}
              >
                <span className="block font-semibold text-gold">{quoted.sender_id === meId ? "You" : quoted.profiles?.display_name}</span>
                <span className="line-clamp-2 opacity-80">{quoted.deleted_for_everyone ? "This message was deleted" : messageText(quoted)}</span>
              </button>
            )}
            {message.reply_to_id && !quoted && <p className="mb-1 text-xs italic opacity-70">Replying to an earlier message</p>}
            {message.kind === "text" && <p className="whitespace-pre-wrap break-words">{message.body ?? "(encrypted message)"}</p>}
            {message.edited_at && <div className="mt-1 text-xs opacity-75">Edited{premium && <MessageEditHistory message={message} meId={meId} />}</div>}
            {message.kind === "image" &&
              (mediaSrc ? (
                <span className="relative block">
                  <a href={mediaSrc} target="_blank" rel="noreferrer">
                    <img src={mediaSrc} alt="Shared image" className="max-h-72 rounded-xl object-cover" />
                  </a>
                  {premium && message.one_view && (
                    <a
                      href={mediaSrc}
                      download={message.file_name ?? "photo"}
                      className="absolute bottom-2 right-2 rounded-md bg-black/60 p-1.5 text-white hover:bg-black/80"
                      aria-label="Save one-view photo"
                      title="Save photo (Premium)"
                    >
                      <Download className="h-4 w-4" />
                    </a>
                  )}
                </span>
              ) : (
                <div className="h-40 w-56 animate-pulse rounded-xl bg-muted" />
              ))}
            {message.kind === "voice" && mediaSrc && (
              <div className="relative flex items-center gap-2 py-1">
                <span className={cn("flex h-8 w-8 items-center justify-center rounded-full", mine ? "bg-primary-foreground/20" : "bg-secondary")}>
                  <Play className="h-4 w-4" />
                </span>
                <div>
                  <audio controls src={mediaSrc} className="h-8 max-w-[220px]" preload="none" />
                  <div className="text-[11px] opacity-70">Voice note · {formatDuration(message.duration_seconds)}</div>
                </div>
                {premium && message.one_view && (
                  <a
                    href={mediaSrc}
                    download={message.file_name ?? "voice-note"}
                    className="absolute top-0 right-0 rounded-md bg-black/60 p-1.5 text-white hover:bg-black/80"
                    aria-label="Save one-view voice note"
                    title="Save voice note (Premium)"
                  >
                    <Download className="h-4 w-4" />
                  </a>
                )}
              </div>
            )}
            {message.kind === "file" && mediaSrc && /\.(mp4|webm|mov|m4v)$/i.test(message.file_name ?? "") ? (
              <span className="relative block">
                <video src={mediaSrc} controls preload="metadata" className="max-h-72 rounded-xl" />
                {premium && message.one_view && (
                  <a
                    href={mediaSrc}
                    download={message.file_name ?? "video"}
                    className="absolute bottom-2 right-2 rounded-md bg-black/60 p-1.5 text-white hover:bg-black/80"
                    aria-label="Save one-view video"
                    title="Save video (Premium)"
                  >
                    <Download className="h-4 w-4" />
                  </a>
                )}
              </span>
            ) : message.kind === "file" && (
              <a
                href={mediaSrc ?? "#"}
                download={!message.one_view || premium ? message.file_name ?? undefined : undefined}
                target="_blank"
                rel="noreferrer"
                className={cn(
                  "flex items-center gap-2 rounded-xl px-2 py-1.5",
                  mine ? "bg-primary-foreground/15" : "bg-secondary",
                )}
              >
                <FileText className="h-5 w-5" />
                <span className="max-w-[180px] truncate underline">
                  {message.one_view && !premium ? message.file_name ?? "View file" : message.file_name ?? "Download file"}
                </span>
                {(!message.one_view || premium) && <Download className="h-4 w-4" />}
              </a>
            )}
            {stickerish &&
              (stickerSrc ? (
                <img
                  src={stickerSrc}
                  alt={message.kind === "sticker" ? "Sticker" : "GIF"}
                  className="max-h-48 w-auto max-w-[220px]"
                />
              ) : (
                <div className="h-36 w-36 animate-pulse rounded-xl bg-muted" />
              ))}
            {message.deleted_for_everyone && premium && (
              <div className="mt-1 flex items-center gap-1.5 text-[11px] italic opacity-75">
                <Trash2 className="h-3 w-3" /> Deleted for everyone · kept visible for you (Premium)
              </div>
            )}
            {message.one_view && (
              <div className={cn("mt-0.5 text-[10px]", mine ? "text-primary-foreground/70" : "text-muted-foreground")}>
                {label}
                {mine
                  ? message.message_views?.length
                    ? " · opened ✓"
                    : " · not opened yet"
                  : premium
                    ? " · kept for you (Premium)"
                    : viewed
                      ? " · opened — disappears when you leave"
                      : ""}
              </div>
            )}
          </>
        )}
        <div className={cn("mt-0.5 flex items-center justify-end gap-1 text-[10px]", stickerish ? "text-muted-foreground" : mine ? "text-primary-foreground/70" : "text-muted-foreground")}>
          {formatClockTime(message.created_at)}
          {mine && message.client_status ? (
            <span aria-label={message.client_status === "queued" ? "Queued, will send automatically" : "Sending"}>
              {message.client_status === "queued" ? "🕐 queued" : "…"}
            </span>
          ) : mine ? (
            <span className={cn(receipt === "seen" && "rounded-full bg-tick-seen-bg px-0.5")}><Ticks state={receipt} /></span>
          ) : null}
        </div>
      </div>
      <ReactionChips reactions={reactions} meId={meId} names={nameOf} mine={mine} onPick={(e) => onReact(e, myReaction)} />
      </div>
    </div>
  );
}

/** Sent / delivered / seen ticks for outgoing messages. Gold reads well in both themes. */
function MessageEditHistory({ message, meId }: { message: Message; meId: string }) {
  const [open, setOpen] = useState(false);
  const history = useQuery({ queryKey: ["message-edit-history", message.id, meId, message.edited_at], enabled: open, queryFn: async () => {
    const { data, error } = await supabase.from("message_edit_history").select("id,body,edited_at").eq("message_id", message.id).order("edited_at");
    if (error) throw error;
    return Promise.all((data ?? []).map(async row => ({ ...row, body: await decryptStoredText(message.conversation_id, meId, row.body) })));
  } });
  return <><Button variant="ghost" size="sm" onClick={() => setOpen(true)}>View originals</Button><Dialog open={open} onOpenChange={setOpen}><DialogContent><DialogHeader><DialogTitle>Message history · Premium</DialogTitle></DialogHeader><div className="max-h-80 space-y-4 overflow-y-auto">{history.isLoading && <p>Loading…</p>}{history.error && <p role="alert">History is unavailable.</p>}{history.data?.map((row, i) => <div key={row.id}><p className="text-xs text-muted-foreground">{i === 0 ? "Original" : "Previous version"} · {new Date(row.edited_at).toLocaleString()}</p><p className="whitespace-pre-wrap break-words">{row.body ?? "Encrypted original unavailable on this device"}</p></div>)}<div><p className="text-xs text-muted-foreground">Current message</p><p className="whitespace-pre-wrap break-words">{message.body}</p></div></div></DialogContent></Dialog></>;
}

function Ticks({ state }: { state: TickState }) {
  if (state === "sent") return <Check className="h-3.5 w-3.5" aria-label="Sent" />;
  return (
    <CheckCheck
      className={cn("h-4 w-4", state === "seen" && "text-tick-seen opacity-100")}
      strokeWidth={state === "seen" ? 3 : 2}
      aria-label={state === "seen" ? "Seen" : "Delivered"}
    />
  );
}
