import { useCallback, useEffect, useState } from "react";
import { Bell, CheckCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { getMyNotifications, markNotificationRead } from "@/lib/announcements.functions";
import { PaginationBar, usePagination } from "@/components/paged-list";

type NotificationItem = {
  id: string;
  title: string;
  body: string;
  href: string;
  read_at: string | null;
  created_at: string;
};

export function NotificationBell({ userId }: { userId: string }) {
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    try {
      const result = await getMyNotifications();
      setItems(result.notifications as NotificationItem[]);
      setError("");
    } catch {
      setError("Notifikasi belum dapat dimuat.");
    }
  }, []);

  useEffect(() => {
    void refresh();
    const channel = supabase
      .channel(`notifications-${userId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "notifications",
          filter: `recipient_id=eq.${userId}`,
        },
        () => {
          void refresh();
        },
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [refresh, userId]);

  const unread = items.filter((item) => !item.read_at).length;
  const pager = usePagination(items, 8);

  async function markRead(id: string) {
    await markNotificationRead({ data: { id } });
    setItems((current) =>
      current.map((item) =>
        item.id === id ? { ...item, read_at: new Date().toISOString() } : item,
      ),
    );
  }

  async function markAllRead() {
    await markNotificationRead({ data: { all: true } });
    setItems((current) =>
      current.map((item) => ({ ...item, read_at: item.read_at ?? new Date().toISOString() })),
    );
  }

  return (
    <div className="relative">
      <Button
        type="button"
        size="icon"
        variant="outline"
        aria-label={`Notifikasi, ${unread} belum dibaca`}
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <Bell aria-hidden="true" className="size-4" />
        {unread > 0 && (
          <span className="absolute -right-1 -top-1 flex min-w-5 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold leading-5 text-destructive-foreground">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </Button>
      {open && (
        <section
          aria-label="Daftar notifikasi"
          className="absolute right-0 top-12 z-50 w-[min(24rem,calc(100vw-2rem))] overflow-hidden rounded-xl border bg-card text-card-foreground shadow-xl"
        >
          <div className="flex items-center justify-between border-b px-4 py-3">
            <div>
              <h2 className="text-sm font-bold">Notifikasi</h2>
              <p className="text-xs text-muted-foreground">{unread} belum dibaca</p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={unread === 0}
              onClick={() => void markAllRead()}
            >
              <CheckCheck className="mr-1 size-4" /> Baca semua
            </Button>
          </div>
          <div className="max-h-96 overflow-y-auto">
            {error ? (
              <p role="alert" className="p-4 text-sm text-destructive">
                {error}
              </p>
            ) : items.length === 0 ? (
              <p className="p-6 text-center text-sm text-muted-foreground">Belum ada notifikasi.</p>
            ) : (
              pager.pageItems.map((item) => (
                <a
                  key={item.id}
                  href={item.href}
                  onClick={() => {
                    if (!item.read_at) void markRead(item.id);
                    setOpen(false);
                  }}
                  className={`block border-b px-4 py-3 transition-colors hover:bg-muted/60 ${item.read_at ? "" : "bg-primary/5"}`}
                >
                  <span className="flex items-start gap-2">
                    <span
                      className={`mt-1.5 size-2 shrink-0 rounded-full ${item.read_at ? "bg-muted" : "bg-primary"}`}
                    />
                    <span className="min-w-0">
                      <strong className="block text-sm">{item.title}</strong>
                      <span className="mt-1 block line-clamp-2 text-xs text-muted-foreground">
                        {item.body}
                      </span>
                      <time className="mt-1 block text-[11px] text-muted-foreground">
                        {new Intl.DateTimeFormat("id-ID", {
                          dateStyle: "medium",
                          timeStyle: "short",
                          timeZone: "Asia/Makassar",
                        }).format(new Date(item.created_at))}
                      </time>
                    </span>
                  </span>
                </a>
              ))
            )}
            {!error && (
              <div className="px-3 pb-3">
                <PaginationBar {...pager} onPage={pager.setPage} label="notifikasi" />
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
