import { useEffect } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useAuthSession } from "@/lib/auth-session";
import { supabase } from "@/integrations/supabase/client";
import { getMyUnreadNotificationCount } from "@/lib/announcements.functions";
import { NOTIFICATION_CHANGED_EVENT, updateAppBadge, type BadgeNavigator } from "@/lib/app-badge";

export function AppNotificationBadge() {
  const { ready, session } = useAuthSession();
  const readCount = useServerFn(getMyUnreadNotificationCount);
  const userId = session?.user.id;

  useEffect(() => {
    const target = navigator as Navigator & BadgeNavigator;
    if (!ready || !target.setAppBadge) return;
    if (!userId) {
      void updateAppBadge(target, 0);
      return;
    }
    let disposed = false;
    let fetching = false;
    let queued = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    void updateAppBadge(target, 0);
    async function refresh() {
      if (disposed) return;
      if (fetching) {
        queued = true;
        return;
      }
      fetching = true;
      try {
        const result = await readCount();
        if (!disposed) await updateAppBadge(target, result.count);
      } catch {
        /* Session changes or unsupported devices must not interrupt navigation. */
      } finally {
        fetching = false;
        if (queued && !disposed) {
          queued = false;
          void refresh();
        }
      }
    }
    const schedule = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void refresh(), 200);
    };
    const visible = () => {
      if (document.visibilityState === "visible") schedule();
    };
    void refresh();
    window.addEventListener("focus", visible);
    document.addEventListener("visibilitychange", visible);
    window.addEventListener(NOTIFICATION_CHANGED_EVENT, schedule);
    const interval = window.setInterval(visible, 30_000);
    const channel = supabase
      .channel(`app-badge-${userId}-${crypto.randomUUID()}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "notifications",
          filter: `recipient_id=eq.${userId}`,
        },
        schedule,
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "notifications",
          filter: `recipient_id=eq.${userId}`,
        },
        schedule,
      )
      .subscribe();
    return () => {
      disposed = true;
      if (timer) clearTimeout(timer);
      window.clearInterval(interval);
      window.removeEventListener("focus", visible);
      document.removeEventListener("visibilitychange", visible);
      window.removeEventListener(NOTIFICATION_CHANGED_EVENT, schedule);
      void supabase.removeChannel(channel);
    };
  }, [ready, userId, readCount]);
  return null;
}
