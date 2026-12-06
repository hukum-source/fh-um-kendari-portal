import { useEffect, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";

const NEWS_BROADCAST_CHANNEL = "fh-news-realtime";
const NEWS_WINDOW_EVENT = "fh:news-updated";
const SUPABASE_NEWS_CHANNEL = "public-news-live";

export type NewsUpdateEvent = {
  action?: string;
  id?: string;
  slug?: string;
  timestamp?: number;
};

function isSupabaseConfigured(): boolean {
  if (typeof window === "undefined") return false;
  const url = import.meta.env["VITE_SUPABASE_URL"];
  return Boolean(url && !url.includes("placeholder.supabase.co"));
}

/**
 * Emits a real-time news change signal across the current tab, other browser tabs,
 * and connected remote clients (via Supabase Realtime broadcast when configured).
 */
export function notifyNewsUpdated(detail: NewsUpdateEvent = {}) {
  if (typeof window === "undefined") return;
  const payload: NewsUpdateEvent = { ...detail, timestamp: Date.now() };

  try {
    window.dispatchEvent(new CustomEvent<NewsUpdateEvent>(NEWS_WINDOW_EVENT, { detail: payload }));
  } catch {
    // Ignore environments where CustomEvent dispatch fails.
  }

  if (typeof BroadcastChannel !== "undefined") {
    try {
      const channel = new BroadcastChannel(NEWS_BROADCAST_CHANNEL);
      channel.postMessage(payload);
      channel.close();
    } catch {
      // Ignore BroadcastChannel errors in restricted contexts.
    }
  }

  if (isSupabaseConfigured() && typeof supabase.channel === "function") {
    try {
      const rtChannel = supabase.channel(`${SUPABASE_NEWS_CHANNEL}-emit-${Date.now()}`);
      rtChannel.subscribe((status) => {
        if (status === "SUBSCRIBED") {
          void rtChannel
            .send({
              type: "broadcast",
              event: "news_changed",
              payload,
            })
            .finally(() => {
              void supabase.removeChannel(rtChannel);
            });
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          void supabase.removeChannel(rtChannel);
        }
      });
    } catch {
      // Ignore realtime broadcast errors when offline.
    }
  }
}

/**
 * Subscribes a news view or dashboard list to real-time updates via Supabase Realtime
 * (postgres_changes + broadcast), cross-tab BroadcastChannel, focus/visibility sync,
 * and a light background interval so scheduled articles publish on time automatically.
 */
export function useRealtimeNews(
  onUpdate: () => void | Promise<void>,
  options: { pollIntervalMs?: number; enabled?: boolean } = {},
) {
  const { pollIntervalMs = 15_000, enabled = true } = options;
  const callbackRef = useRef(onUpdate);
  callbackRef.current = onUpdate;

  useEffect(() => {
    if (!enabled || typeof window === "undefined") return;

    let alive = true;
    let inFlight = false;
    let queued = false;

    const trigger = () => {
      if (!alive) return;
      if (inFlight) {
        queued = true;
        return;
      }
      inFlight = true;
      void Promise.resolve(callbackRef.current())
        .catch(() => undefined)
        .finally(() => {
          inFlight = false;
          if (alive && queued) {
            queued = false;
            trigger();
          }
        });
    };

    const handleWindowEvent = () => trigger();
    const handleVisibility = () => {
      if (document.visibilityState === "visible") trigger();
    };
    const handleFocus = () => trigger();

    window.addEventListener(NEWS_WINDOW_EVENT, handleWindowEvent);
    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleVisibility);

    let broadcastChannel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== "undefined") {
      try {
        broadcastChannel = new BroadcastChannel(NEWS_BROADCAST_CHANNEL);
        broadcastChannel.onmessage = () => trigger();
      } catch {
        broadcastChannel = null;
      }
    }

    let rtChannel: ReturnType<typeof supabase.channel> | null = null;
    if (isSupabaseConfigured() && typeof supabase.channel === "function") {
      try {
        rtChannel = supabase
          .channel(`${SUPABASE_NEWS_CHANNEL}-${Math.random().toString(36).slice(2, 8)}`)
          .on("postgres_changes", { event: "*", schema: "public", table: "news_posts" }, () =>
            trigger(),
          )
          .on("broadcast", { event: "news_changed" }, () => trigger())
          .subscribe();
      } catch {
        rtChannel = null;
      }
    }

    const intervalId =
      pollIntervalMs > 0
        ? window.setInterval(() => {
            if (document.visibilityState !== "hidden") trigger();
          }, pollIntervalMs)
        : null;

    return () => {
      alive = false;
      window.removeEventListener(NEWS_WINDOW_EVENT, handleWindowEvent);
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleVisibility);
      if (broadcastChannel) broadcastChannel.close();
      if (rtChannel) void supabase.removeChannel(rtChannel);
      if (intervalId !== null) window.clearInterval(intervalId);
    };
  }, [enabled, pollIntervalMs]);
}
