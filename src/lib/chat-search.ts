import type { Message } from "@/lib/types";

export interface ChatFilter {
  keyword: string;
  date: string; // YYYY-MM-DD (local) or ""
  senderId: string; // "" = anyone
}

function localDay(iso: string) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function messageText(m: Pick<Message, "kind" | "body" | "file_name">) {
  if (m.kind === "text") return m.body ?? "";
  return m.file_name ?? `[${m.kind}]`;
}

export function filterMessages<T extends Pick<Message, "kind" | "body" | "file_name" | "created_at" | "sender_id">>(rows: T[], f: ChatFilter): T[] {
  const k = f.keyword.trim().toLowerCase();
  return rows.filter((m) =>
    (!k || messageText(m).toLowerCase().includes(k)) &&
    (!f.date || localDay(m.created_at) === f.date) &&
    (!f.senderId || m.sender_id === f.senderId),
  );
}

export function exportChatText(title: string, rows: Pick<Message, "kind" | "body" | "file_name" | "created_at" | "deleted_for_everyone">[], nameOf: (row: never) => string) {
  const lines = rows.map((m) => {
    const when = new Date(m.created_at).toLocaleString();
    const text = m.deleted_for_everyone ? "This message was deleted" : messageText(m);
    return `[${when}] ${nameOf(m as never)}: ${text}`;
  });
  return `Chat export — ${title}\n\n${lines.join("\n")}\n`;
}
