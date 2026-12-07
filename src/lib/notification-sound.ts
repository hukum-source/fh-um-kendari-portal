const SOUND_PREF_KEY = "fh-notif-sound";
const MIN_CHIME_INTERVAL_MS = 1200;

let sharedCtx: AudioContext | null = null;
let lastPlayedAt = 0;

function getAudioContextConstructor(): typeof AudioContext | null {
  if (typeof window === "undefined") return null;
  const win = window as Window & {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

function ensureAudioContext(): AudioContext | null {
  const AudioCtx = getAudioContextConstructor();
  if (!AudioCtx) return null;
  if (!sharedCtx || sharedCtx.state === "closed") {
    sharedCtx = new AudioCtx();
  }
  return sharedCtx;
}

export function isNotificationSoundEnabled(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return window.localStorage.getItem(SOUND_PREF_KEY) !== "off";
  } catch {
    return true;
  }
}

export function setNotificationSoundEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SOUND_PREF_KEY, enabled ? "on" : "off");
  } catch {
    /* Optional when storage is blocked. */
  }
}

export function unlockNotificationAudio(): void {
  try {
    const ctx = ensureAudioContext();
    if (ctx && ctx.state === "suspended") {
      void ctx.resume().catch(() => undefined);
    }
  } catch {
    /* Ignore unsupported Web Audio environments. */
  }
}

function scheduleTone(
  ctx: AudioContext,
  frequency: number,
  startOffset: number,
  duration: number,
  peakGain: number,
  type: OscillatorType,
) {
  const startAt = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(frequency, startAt);

  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.linearRampToValueAtTime(peakGain, startAt + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(startAt);
  osc.stop(startAt + duration + 0.02);
}

/**
 * Plays a clear three-note academic bell chime via Web Audio API.
 */
export async function playNotificationSound(options?: { force?: boolean }): Promise<boolean> {
  if (!options?.force && !isNotificationSoundEnabled()) return false;
  const now = Date.now();
  if (!options?.force && now - lastPlayedAt < MIN_CHIME_INTERVAL_MS) return false;

  try {
    const ctx = ensureAudioContext();
    if (!ctx) return false;
    if (ctx.state === "suspended") {
      await ctx.resume();
    }
    if (ctx.state !== "running") return false;

    lastPlayedAt = now;

    // Clear 3-note chime (A5 -> D6 -> A6) with warm triangle fundamental and soft sine harmonic.
    scheduleTone(ctx, 880, 0, 0.24, 0.18, "triangle");
    scheduleTone(ctx, 1760, 0, 0.18, 0.06, "sine");

    scheduleTone(ctx, 1174.66, 0.11, 0.28, 0.2, "triangle");
    scheduleTone(ctx, 2349.32, 0.11, 0.2, 0.07, "sine");

    scheduleTone(ctx, 1760, 0.22, 0.45, 0.22, "triangle");
    scheduleTone(ctx, 3520, 0.22, 0.3, 0.05, "sine");
    return true;
  } catch {
    return false;
  }
}
