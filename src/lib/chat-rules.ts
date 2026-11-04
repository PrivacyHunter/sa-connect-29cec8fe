/** Pure chat rules: premium gating and message deletion permissions. */

export function isPremium(premiumUntil: string | null | undefined, now: Date = new Date()): boolean {
  return !!premiumUntil && new Date(premiumUntil).getTime() > now.getTime();
}

/** Only the sender may delete a message for everyone. */
export function canDeleteForEveryone(viewerId: string, senderId: string): boolean {
  return viewerId === senderId;
}

/** Deleted-for-everyone messages stay visible to premium members. */
export function messageVisibleTo(deletedForEveryone: boolean, viewerPremium: boolean): boolean {
  return !deletedForEveryone || viewerPremium;
}

/** View-once media can be opened again by premium members. */
export function oneViewReopenable(hasViewed: boolean, viewerPremium: boolean): boolean {
  return !hasViewed || viewerPremium;
}

export type TickState = "sent" | "delivered" | "seen";

export function canEditMessage(viewerId: string, message: { sender_id: string; created_at: string; kind: string; deleted_for_everyone: boolean; one_view: boolean }, now = Date.now()): boolean {
  const elapsed = now - new Date(message.created_at).getTime();
  return viewerId === message.sender_id && message.kind === "text" && !message.deleted_for_everyone && !message.one_view && elapsed >= 0 && elapsed < 15 * 60 * 1000;
}

/**
 * Count how many other members have seen a message. Seen is tracked per message
 * with view rows (robust against device clock skew), with a fallback to the
 * reader's last_read_at timestamp for older messages.
 */
export function seenCountFor(
  message: { created_at: string; message_views?: { user_id: string }[] | null },
  others: { user_id: string; last_read_at?: string | null }[],
): number {
  return others.filter(
    (o) =>
      (message.message_views ?? []).some((v) => v.user_id === o.user_id) ||
      (!!o.last_read_at && new Date(o.last_read_at).getTime() >= new Date(message.created_at).getTime()),
  ).length;
}

/**
 * WhatsApp-style receipt for an outgoing message: one tick once sent, two ticks
 * once every other member's device received it, colored ticks once everyone saw it.
 */
export function tickState(otherCount: number, deliveredCount: number, seenCount: number): TickState {
  if (otherCount > 0 && seenCount >= otherCount) return "seen";
  if (otherCount > 0 && deliveredCount >= otherCount) return "delivered";
  return "sent";
}

/**
 * A one-view message reads as expired only when it was viewed in an earlier
 * look. While the viewer has it open in this look it stays visible, even after
 * the view record arrives in real time.
 */
export function isOneViewExpired(mine: boolean, oneView: boolean, viewedByMe: boolean, opened: boolean, premium: boolean): boolean {
  return !mine && oneView && viewedByMe && !premium && !opened;
}
