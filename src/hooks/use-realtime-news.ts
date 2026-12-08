import { useEffect, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";

const NEWS_BROADCAST_CHANNEL = "fh-news-realtime";
const NEWS_WINDOW_EVENT = "fh:news-updated";
const SUPABASE_NEWS_CHANNEL = "public-news-live";

const PORTAL_BROADCAST_CHANNEL = "fh-portal-realtime";
const PORTAL_WINDOW_EVENT = "fh:portal-updated";
const SUPABASE_PORTAL_CHANNEL = "public-portal-live";

const DEFAULT_PORTAL_TABLES = [
  "portal_settings",
  "navigation_items",
  "cms_pages",
  "home_content_items",
  "banners",
  "news_posts",
  "agendas",
  "lecturer_profiles",
  "lecturer_academic_entries",
  "tendik_profiles",
  "partners",
  "profiles",
  "inventory_items",
  "inventory_item_photos",
] as const;

const TAB_INSTANCE_ID =
  typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `tab-${Math.random().toString(36).slice(2, 10)}`;

export type NewsUpdateEvent = {
  action?: string;
  id?: string;
  slug?: string;
  timestamp?: number;
};

export type PortalUpdateEvent = {
  table?: string;
  scope?: string;
  action?: string;
  id?: string;
  slug?: string;
  originTabId?: string;
  skipSameTab?: boolean;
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
 * Emits a real-time portal change signal across tabs and connected remote clients.
 * When `skipSameTab` is true (e.g. immediately after `router.invalidate()`), listeners
 * in the originating tab skip duplicate invalidation while other tabs still update instantly.
 */
export function notifyPortalUpdated(detail: Omit<PortalUpdateEvent, "originTabId"> = {}) {
  if (typeof window === "undefined") return;
  const payload: PortalUpdateEvent = {
    ...detail,
    originTabId: TAB_INSTANCE_ID,
    timestamp: Date.now(),
  };

  if (!detail.skipSameTab) {
    try {
      window.dispatchEvent(
        new CustomEvent<PortalUpdateEvent>(PORTAL_WINDOW_EVENT, { detail: payload }),
      );
    } catch {
      // Ignore environments where CustomEvent dispatch fails.
    }
  }

  if (typeof BroadcastChannel !== "undefined") {
    try {
      const channel = new BroadcastChannel(PORTAL_BROADCAST_CHANNEL);
      channel.postMessage(payload);
      channel.close();
    } catch {
      // Ignore BroadcastChannel errors in restricted contexts.
    }
  }

  if (isSupabaseConfigured() && typeof supabase.channel === "function") {
    try {
      const rtChannel = supabase.channel(
        `${SUPABASE_PORTAL_CHANNEL}-emit-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      );
      rtChannel.subscribe((status) => {
        if (status === "SUBSCRIBED") {
          void rtChannel
            .send({
              type: "broadcast",
              event: "portal_changed",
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

/**
 * Subscribes any public route, dashboard, or root layout to real-time portal updates
 * across tabs, window focus, Supabase Postgres changes, and optional background polling.
 */
export function useRealtimePortalSync(
  onUpdate: () => void | Promise<void>,
  options: {
    tables?: readonly string[];
    pollIntervalMs?: number;
    enabled?: boolean;
    debounceMs?: number;
  } = {},
) {
  const {
    tables = DEFAULT_PORTAL_TABLES,
    pollIntervalMs = 0,
    enabled = true,
    debounceMs = 120,
  } = options;
  const callbackRef = useRef(onUpdate);
  callbackRef.current = onUpdate;
  const tablesKey = tables.join(",");

  useEffect(() => {
    if (!enabled || typeof window === "undefined") return;

    let alive = true;
    let inFlight = false;
    let queued = false;
    let timerId: number | null = null;

    const runUpdate = () => {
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
            runUpdate();
          }
        });
    };

    const scheduleTrigger = (detail?: PortalUpdateEvent) => {
      if (!alive) return;
      if (detail?.skipSameTab && detail.originTabId === TAB_INSTANCE_ID) return;
      if (debounceMs <= 0) {
        runUpdate();
        return;
      }
      if (timerId !== null) window.clearTimeout(timerId);
      timerId = window.setTimeout(() => {
        timerId = null;
        runUpdate();
      }, debounceMs);
    };

    const handlePortalEvent = (event: Event) => {
      const detail = (event as CustomEvent<PortalUpdateEvent>).detail;
      scheduleTrigger(detail);
    };
    const handleNewsEvent = () => scheduleTrigger();
    const handleVisibility = () => {
      if (document.visibilityState === "visible") scheduleTrigger();
    };
    const handleFocus = () => scheduleTrigger();

    window.addEventListener(PORTAL_WINDOW_EVENT, handlePortalEvent);
    window.addEventListener(NEWS_WINDOW_EVENT, handleNewsEvent);
    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleVisibility);

    let portalChannel: BroadcastChannel | null = null;
    let newsChannel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== "undefined") {
      try {
        portalChannel = new BroadcastChannel(PORTAL_BROADCAST_CHANNEL);
        portalChannel.onmessage = (msg) =>
          scheduleTrigger(msg.data as PortalUpdateEvent | undefined);
      } catch {
        portalChannel = null;
      }
      try {
        newsChannel = new BroadcastChannel(NEWS_BROADCAST_CHANNEL);
        newsChannel.onmessage = () => scheduleTrigger();
      } catch {
        newsChannel = null;
      }
    }

    const activeTables = tablesKey
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);

    let rtChannel: ReturnType<typeof supabase.channel> | null = null;
    if (isSupabaseConfigured() && typeof supabase.channel === "function") {
      try {
        let channel = supabase.channel(
          `${SUPABASE_PORTAL_CHANNEL}-${Math.random().toString(36).slice(2, 8)}`,
        );
        for (const table of activeTables) {
          channel = channel.on("postgres_changes", { event: "*", schema: "public", table }, () =>
            scheduleTrigger(),
          );
        }
        channel = channel.on("broadcast", { event: "portal_changed" }, ({ payload }) =>
          scheduleTrigger(payload as PortalUpdateEvent | undefined),
        );
        rtChannel = channel.subscribe();
      } catch {
        rtChannel = null;
      }
    }

    const intervalId =
      pollIntervalMs > 0
        ? window.setInterval(() => {
            if (document.visibilityState !== "hidden") scheduleTrigger();
          }, pollIntervalMs)
        : null;

    return () => {
      alive = false;
      if (timerId !== null) window.clearTimeout(timerId);
      window.removeEventListener(PORTAL_WINDOW_EVENT, handlePortalEvent);
      window.removeEventListener(NEWS_WINDOW_EVENT, handleNewsEvent);
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleVisibility);
      if (portalChannel) portalChannel.close();
      if (newsChannel) newsChannel.close();
      if (rtChannel) void supabase.removeChannel(rtChannel);
      if (intervalId !== null) window.clearInterval(intervalId);
    };
  }, [debounceMs, enabled, pollIntervalMs, tablesKey]);
}
