/** Notification + ringtone helpers (Web Audio tones, browser notifications). */
import { supabase } from "@/integrations/supabase/client";

let ctx: AudioContext | null = null;
let master: GainNode | null = null;

/** Browsers block sound until the user interacts once; unlock on first tap/key. */
export function unlockAudio() {
  if (typeof window === "undefined") return;
  const go = () => { audio(); window.removeEventListener("pointerdown", go); window.removeEventListener("keydown", go); };
  window.addEventListener("pointerdown", go);
  window.addEventListener("keydown", go);
}
function audio(): AudioContext | null {
  try {
    if (!ctx) {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return null;
      ctx = new Ctor();
    }
    if (ctx.state === "suspended") void ctx.resume();
    if (!master) {
      // Loud but clean: boost through a compressor so tones cut through.
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -10;
      comp.ratio.value = 4;
      master = ctx.createGain();
      master.gain.value = 2.2;
      master.connect(comp).connect(ctx.destination);
    }
    return ctx;
  } catch {
    return null;
  }
}

function tone(freq: number, at: number, dur: number, gain = 0.35, type: OscillatorType = "sine") {
  const c = audio();
  if (!c) return;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(gain, at + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  osc.connect(g).connect(master ?? c.destination);
  osc.start(at);
  osc.stop(at + dur + 0.05);
}

/** Short chime for an incoming message. */
export function playMessageSound() {
  try {
    const c = audio();
    if (!c) return;
    const t = c.currentTime;
    tone(880, t, 0.09);
    tone(1174.66, t + 0.1, 0.14);
  } catch {
    /* ignore */
  }
}

/** Classic ringback: the callee's phone is ringing (callee online). */
export function startOutgoingRing(): () => void {
  try {
    const c = audio();
    if (!c) return () => {};
    const beep = () => {
      const t = c.currentTime;
      tone(440, t, 1.8, 0.09);
      tone(480, t, 1.8, 0.09);
    };
    beep();
    const iv = window.setInterval(beep, 4200);
    return () => window.clearInterval(iv);
  } catch {
    return () => {};
  }
}

/** Distinct incoming-call trill; slightly higher pitch for video calls. */
export function startIncomingRing(video = false): () => void {
  try {
    const c = audio();
    if (!c) return () => {};
    const base = video ? 880 : 740;
    const beep = () => {
      const t = c.currentTime;
      tone(base, t, 0.18, 0.16, "triangle");
      tone(base * 1.25, t + 0.2, 0.18, 0.16, "triangle");
      tone(base, t + 0.4, 0.18, 0.16, "triangle");
      tone(base * 1.25, t + 0.6, 0.35, 0.16, "triangle");
    };
    beep();
    const iv = window.setInterval(beep, 2400);
    return () => window.clearInterval(iv);
  } catch {
    return () => {};
  }
}

/** "User is offline" tone: three low beeps, then a pause. */
export function startOfflineTone(): () => void {
  try {
    const c = audio();
    if (!c) return () => {};
    const beep = () => {
      const t = c.currentTime;
      tone(320, t, 0.12, 0.14, "square");
      tone(320, t + 0.18, 0.12, 0.14, "square");
      tone(320, t + 0.36, 0.22, 0.14, "square");
    };
    beep();
    const iv = window.setInterval(beep, 3600);
    return () => window.clearInterval(iv);
  } catch {
    return () => {};
  }
}

/** Short descending beep when a call ends, is declined or goes unanswered. */
export function playCallEnded() {
  try {
    const c = audio();
    if (!c) return;
    const t = c.currentTime;
    tone(660, t, 0.12, 0.14);
    tone(440, t + 0.15, 0.25, 0.14);
  } catch {
    /* ignore */
  }
}

/** Looping ringtone for an incoming call. Returns a stop function. */
export function startRingtone(): () => void {
  try {
    const c = audio();
    if (!c) return () => {};
    const beep = () => {
      const t = c.currentTime;
      tone(783.99, t, 0.22, 0.15, "triangle");
      tone(987.77, t + 0.28, 0.22, 0.15, "triangle");
      tone(783.99, t + 0.56, 0.3, 0.15, "triangle");
    };
    beep();
    const iv = window.setInterval(beep, 1800);
    return () => window.clearInterval(iv);
  } catch {
    return () => {};
  }
}

export async function ensureNotificationPermission() {
  if (!("Notification" in window)) return;
  if (Notification.permission === "default") {
    try {
      await Notification.requestPermission();
    } catch {
      /* ignore */
    }
  }
}

export interface NotifyVisibility {
  hidden: boolean;
  hasFocus: boolean;
  isNativeApp: boolean;
  /** Set by the Android shell (v1.6+); undefined on older APKs / web. */
  nativeForeground?: boolean | undefined;
}

/**
 * Whether a system (outside-the-app) notification should fire.
 * Android WebView keeps document.hidden === false in the background (we
 * deliberately never pause the WebView so realtime stays alive), so gating
 * on document.hidden alone meant native notifications NEVER fired. The
 * shell now reports foreground state; on older APKs native always notifies
 * (the caller already skips the currently open chat).
 */
export function shouldShowSystemNotification(v: NotifyVisibility): boolean {
  if (v.nativeForeground !== undefined) return !v.nativeForeground;
  if (v.isNativeApp) return true;
  return v.hidden || !v.hasFocus;
}

export function isNativeApp(): boolean {
  if (typeof window === "undefined") return false;
  const w = window as unknown as { SANative?: { isNativeApp?: () => boolean } };
  try {
    if (w.SANative?.isNativeApp?.()) return true;
  } catch { /* ignore */ }
  return /SAConnectApp/.test(navigator.userAgent);
}

export function currentNotifyVisibility(): NotifyVisibility {
  const w = window as unknown as { __saAppForeground?: boolean };
  return {
    hidden: document.hidden,
    hasFocus: typeof document.hasFocus === "function" ? document.hasFocus() : true,
    isNativeApp: isNativeApp(),
    nativeForeground: typeof w.__saAppForeground === "boolean" ? w.__saAppForeground : undefined,
  };
}

/** Browser / native-shell notification. */
export function showNotification(title: string, body: string, tag?: string) {
  try { navigator.vibrate?.([200, 100, 200]); } catch { /* ignore */ }
  if (!("Notification" in window) || Notification.permission !== "granted") return false;
  try {
    new Notification(title, { body, icon: "/favicon.png", ...(tag ? { tag } : {}), requireInteraction: tag?.startsWith("call") ?? false });
    return true;
  } catch {
    return false;
  }
}

// ---------- user-selectable tones ----------

type Note = [freq: number, offset: number, dur: number];
const MESSAGE_TONES: Record<string, { label: string; type: OscillatorType; notes: Note[] }> = {
  chime: { label: "Chime", type: "sine", notes: [[880, 0, 0.12], [1174.66, 0.13, 0.2]] },
  pop: { label: "Pop", type: "triangle", notes: [[1318.5, 0, 0.08], [1760, 0.07, 0.1]] },
  bell: { label: "Bell", type: "sine", notes: [[1046.5, 0, 0.5], [1568, 0, 0.35]] },
  ding: { label: "Ding dong", type: "triangle", notes: [[987.77, 0, 0.25], [783.99, 0.28, 0.35]] },
  alert: { label: "Loud alert", type: "square", notes: [[1200, 0, 0.1], [1200, 0.15, 0.1], [1500, 0.3, 0.18]] },
};
const RINGTONES: Record<string, { label: string; type: OscillatorType; notes: Note[]; every: number }> = {
  classic: { label: "Classic trill", type: "triangle", every: 2400, notes: [[740, 0, 0.18], [925, 0.2, 0.18], [740, 0.4, 0.18], [925, 0.6, 0.35]] },
  marimba: { label: "Marimba", type: "sine", every: 2000, notes: [[783.99, 0, 0.2], [987.77, 0.22, 0.2], [1174.66, 0.44, 0.2], [987.77, 0.66, 0.3]] },
  digital: { label: "Digital", type: "square", every: 1600, notes: [[1400, 0, 0.08], [1400, 0.12, 0.08], [1400, 0.24, 0.08], [1400, 0.36, 0.08]] },
  melody: { label: "Melody", type: "triangle", every: 3000, notes: [[659.25, 0, 0.2], [783.99, 0.22, 0.2], [880, 0.44, 0.2], [1046.5, 0.66, 0.4], [880, 1.1, 0.3]] },
  siren: { label: "Loud siren", type: "sawtooth", every: 1800, notes: [[900, 0, 0.4], [1300, 0.45, 0.4], [900, 0.9, 0.4]] },
};
export const messageToneOptions = Object.entries(MESSAGE_TONES).map(([id, t]) => ({ id, label: t.label }));
export const ringtoneOptions = Object.entries(RINGTONES).map(([id, t]) => ({ id, label: t.label }));
export const DEFAULT_MESSAGE_TONE = "chime";
export const DEFAULT_RINGTONE = "marimba";

export interface SoundPrefs { message?: string; ring?: string }
const KEY = "sa-sound-prefs";
function readAll(): Record<string, SoundPrefs> {
  try { return JSON.parse(localStorage.getItem(KEY) ?? "{}"); } catch { return {}; }
}
/** Prefs for a chat (falls back to the user's defaults, then the app defaults). */
export function getSoundPrefs(conversationId?: string | null): Required<SoundPrefs> & { custom: SoundPrefs } {
  const all = readAll();
  const custom = (conversationId && all[conversationId]) || {};
  const def = all["default"] ?? {};
  return { message: custom.message ?? def.message ?? DEFAULT_MESSAGE_TONE, ring: custom.ring ?? def.ring ?? DEFAULT_RINGTONE, custom };
}
export function setSoundPrefs(scope: string, prefs: SoundPrefs) {
  const all = readAll();
  all[scope] = prefs;
  localStorage.setItem(KEY, JSON.stringify(all));
  // Save to the account so every device plays the same tones.
  void pushSoundPrefs(scope, prefs);
}

export interface SoundPrefRow { scope: string; message_tone: string | null; ringtone: string | null }

/** Account-saved prefs win per scope; scopes only on this device stay local. */
export function mergeSoundPrefs(local: Record<string, SoundPrefs>, rows: SoundPrefRow[]): Record<string, SoundPrefs> {
  const merged = { ...local };
  for (const row of rows) {
    const saved: SoundPrefs = {};
    if (row.message_tone) saved.message = row.message_tone;
    if (row.ringtone) saved.ring = row.ringtone;
    merged[row.scope] = saved;
  }
  return merged;
}

/** Push one pref change to the account (no-op when signed out). */
async function pushSoundPrefs(scope: string, prefs: SoundPrefs) {
  try {
    const { data } = await supabase.auth.getSession();
    if (!data.session) return;
    await supabase.from("sound_prefs").upsert(
      { user_id: data.session.user.id, scope, message_tone: prefs.message ?? null, ringtone: prefs.ring ?? null },
      { onConflict: "user_id,scope" },
    );
  } catch { /* offline or signed out: keep local prefs */ }
}

/** Pull the account's saved tones into this device's cache. Returns true when saved prefs were found. */
export async function syncSoundPrefs(): Promise<boolean> {
  try {
    const { data } = await supabase.auth.getSession();
    if (!data.session) return false;
    const res = await supabase.from("sound_prefs").select("scope, message_tone, ringtone");
    if (res.error || !res.data) return false;
    localStorage.setItem(KEY, JSON.stringify(mergeSoundPrefs(readAll(), res.data as SoundPrefRow[])));
    return true;
  } catch {
    return false;
  }
}

export function playMessageTone(id: string) {
  const t = MESSAGE_TONES[id] ?? MESSAGE_TONES[DEFAULT_MESSAGE_TONE]!;
  const c = audio();
  if (!c) return;
  const now = c.currentTime;
  for (const [f, o, d] of t.notes) tone(f, now + o, d, 0.4, t.type);
}
export function startRingtoneById(id: string): () => void {
  const t = RINGTONES[id] ?? RINGTONES[DEFAULT_RINGTONE]!;
  const c = audio();
  if (!c) return () => {};
  const play = () => { const now = c.currentTime; for (const [f, o, d] of t.notes) tone(f, now + o, d, 0.4, t.type); };
  play();
  const iv = window.setInterval(play, t.every);
  return () => window.clearInterval(iv);
}
