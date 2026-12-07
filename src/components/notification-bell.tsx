import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Bell, CheckCheck, Trash2, Volume2, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import {
  deleteReadNotifications,
  getMyNotifications,
  markNotificationRead,
} from "@/lib/announcements.functions";
import {
  isNotificationSoundEnabled,
  playNotificationSound,
  setNotificationSoundEnabled,
  unlockNotificationAudio,
} from "@/lib/notification-sound";
import { PaginationBar, usePagination } from "@/components/paged-list";
import { NOTIFICATION_CHANGED_EVENT } from "@/lib/app-badge";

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
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");
  const [soundEnabled, setSoundEnabled] = useState(() => isNotificationSoundEnabled());
  const knownIdsRef = useRef<Set<string> | null>(null);

  useEffect(() => {
    knownIdsRef.current = null;
  }, [userId]);

  useEffect(() => {
    const unlock = () => {
      unlockNotificationAudio();
    };
    window.addEventListener("pointerdown", unlock, { passive: true, once: true });
    window.addEventListener("keydown", unlock, { passive: true, once: true });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  const refresh = useCallback(async (playChimeOnNew = false) => {
    try {
      const result = await getMyNotifications();
      const next = result.notifications as NotificationItem[];
      const prevKnown = knownIdsRef.current;
      const hasNewUnread =
        prevKnown !== null && next.some((item) => !item.read_at && !prevKnown.has(item.id));
      knownIdsRef.current = new Set(next.map((item) => item.id));
      setItems(next);
      setSelectedIds((prev) =>
        prev.filter((id) => next.some((item) => item.id === id && Boolean(item.read_at))),
      );
      setError("");
      if (playChimeOnNew && hasNewUnread) {
        void playNotificationSound();
      }
    } catch {
      setError("Notifikasi belum dapat dimuat.");
    }
  }, []);

  useEffect(() => {
    void refresh(false);
    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === "visible") {
        void refresh(true);
      }
    };
    window.addEventListener("focus", handleVisibilityOrFocus);
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void refresh(true);
      }
    }, 30_000);
    const channel = supabase
      .channel(`notifications-${userId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "notifications",
          filter: `recipient_id=eq.${userId}`,
        },
        (payload: { eventType?: string }) => {
          const isInsert = payload?.eventType === "INSERT";
          if (isInsert) {
            void playNotificationSound();
          }
          void refresh(!isInsert);
        },
      )
      .subscribe();
    return () => {
      window.removeEventListener("focus", handleVisibilityOrFocus);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
      window.clearInterval(intervalId);
      void supabase.removeChannel(channel);
    };
  }, [refresh, userId]);

  function toggleSound() {
    unlockNotificationAudio();
    const next = !soundEnabled;
    setSoundEnabled(next);
    setNotificationSoundEnabled(next);
    if (next) {
      void playNotificationSound({ force: true });
    }
  }

  const unread = items.filter((item) => !item.read_at).length;
  const readIds = useMemo(
    () => items.filter((item) => Boolean(item.read_at)).map((item) => item.id),
    [items],
  );
  const allReadSelected = readIds.length > 0 && readIds.every((id) => selectedIds.includes(id));
  const pager = usePagination(items, 8);

  async function markRead(id: string) {
    await markNotificationRead({ data: { id } });
    window.dispatchEvent(new Event(NOTIFICATION_CHANGED_EVENT));
    setItems((current) =>
      current.map((item) =>
        item.id === id ? { ...item, read_at: new Date().toISOString() } : item,
      ),
    );
  }

  async function markAllRead() {
    await markNotificationRead({ data: { all: true } });
    window.dispatchEvent(new Event(NOTIFICATION_CHANGED_EVENT));
    setItems((current) =>
      current.map((item) => ({ ...item, read_at: item.read_at ?? new Date().toISOString() })),
    );
  }

  function toggleSelect(id: string, checked: boolean) {
    setSelectedIds((current) =>
      checked ? Array.from(new Set([...current, id])) : current.filter((item) => item !== id),
    );
  }

  function toggleSelectAllRead(checked: boolean) {
    setSelectedIds(checked ? readIds : []);
  }

  async function removeSelected(ids: string[]) {
    if (ids.length === 0) return;
    setDeleting(true);
    setError("");
    try {
      const result = await deleteReadNotifications({ data: { ids } });
      const removed = new Set(result.deletedIds);
      setItems((current) => current.filter((item) => !removed.has(item.id)));
      setSelectedIds((current) => current.filter((id) => !removed.has(id)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Notifikasi belum dapat dihapus.");
    } finally {
      setDeleting(false);
    }
  }

  async function removeAllRead() {
    if (readIds.length === 0) return;
    setDeleting(true);
    setError("");
    try {
      const result = await deleteReadNotifications({ data: { allRead: true } });
      const removed = new Set(result.deletedIds);
      setItems((current) => current.filter((item) => !removed.has(item.id)));
      setSelectedIds([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Notifikasi terbaca belum dapat dihapus.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="relative">
      <Button
        type="button"
        size="icon"
        variant="outline"
        className="dark:border-[#303441] dark:bg-[#171A26] dark:text-[#F5F5F5] dark:hover:border-[#EAB83F]/60 dark:hover:bg-[#1D202C] dark:hover:text-[#EAB83F]"
        aria-label={`Notifikasi, ${unread} belum dibaca`}
        aria-expanded={open}
        onClick={() => {
          unlockNotificationAudio();
          const nextOpen = !open;
          setOpen(nextOpen);
          if (nextOpen) void refresh(true);
        }}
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
          className="absolute right-0 top-12 z-50 w-[min(25rem,calc(100vw-2rem))] overflow-hidden rounded-xl border bg-card text-card-foreground shadow-xl"
        >
          <div className="flex items-center justify-between gap-2 border-b px-4 py-3">
            <div>
              <h2 className="text-sm font-bold">Notifikasi</h2>
              <p className="text-xs text-muted-foreground">{unread} belum dibaca</p>
            </div>
            <div className="flex items-center gap-1">
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="size-8"
                aria-label={
                  soundEnabled ? "Nonaktifkan suara notifikasi" : "Aktifkan suara notifikasi"
                }
                title={
                  soundEnabled
                    ? "Suara notifikasi aktif (klik untuk bisukan)"
                    : "Suara notifikasi dibisukan (klik untuk aktifkan & tes bunyi)"
                }
                onClick={toggleSound}
              >
                {soundEnabled ? (
                  <Volume2 aria-hidden="true" className="size-4 text-primary" />
                ) : (
                  <VolumeX aria-hidden="true" className="size-4 text-muted-foreground" />
                )}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                disabled={unread === 0 || deleting}
                onClick={() => void markAllRead()}
              >
                <CheckCheck className="mr-1 size-4" /> Baca semua
              </Button>
            </div>
          </div>
          {readIds.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-muted/40 px-4 py-2 text-xs">
              <label className="flex cursor-pointer items-center gap-2 font-medium text-foreground">
                <input
                  type="checkbox"
                  checked={allReadSelected}
                  disabled={deleting}
                  onChange={(event) => toggleSelectAllRead(event.target.checked)}
                />
                <span>Pilih semua terbaca ({readIds.length})</span>
              </label>
              <div className="flex items-center gap-1.5">
                {selectedIds.length > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    className="h-7 px-2 text-xs"
                    disabled={deleting}
                    onClick={() => void removeSelected(selectedIds)}
                  >
                    <Trash2 className="mr-1 size-3.5" />
                    Hapus ({selectedIds.length})
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-7 px-2 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
                  disabled={deleting}
                  onClick={() => void removeAllRead()}
                >
                  Hapus terbaca
                </Button>
              </div>
            </div>
          )}
          <div className="max-h-96 overflow-y-auto">
            {error && (
              <p role="alert" className="border-b bg-destructive/5 p-3 text-xs text-destructive">
                {error}
              </p>
            )}
            {items.length === 0 ? (
              <p className="p-6 text-center text-sm text-muted-foreground">Belum ada notifikasi.</p>
            ) : (
              pager.pageItems.map((item) => {
                const isRead = Boolean(item.read_at);
                const isChecked = selectedIds.includes(item.id);
                return (
                  <div
                    key={item.id}
                    className={`flex items-start gap-2 border-b px-3 py-3 transition-colors hover:bg-muted/60 ${isRead ? "" : "bg-primary/5 dark:bg-[#B92735]/15"}`}
                  >
                    <div className="pt-1">
                      {isRead ? (
                        <input
                          type="checkbox"
                          checked={isChecked}
                          disabled={deleting}
                          aria-label={`Pilih notifikasi ${item.title}`}
                          onChange={(event) => toggleSelect(item.id, event.target.checked)}
                        />
                      ) : (
                        <span
                          aria-hidden="true"
                          className="mt-1 block size-2.5 rounded-full bg-primary dark:bg-[#EAB83F]"
                          title="Belum dibaca"
                        />
                      )}
                    </div>
                    <a
                      href={item.href}
                      onClick={(event) => {
                        setOpen(false);
                        if (!item.read_at) {
                          event.preventDefault();
                          void markRead(item.id)
                            .catch(() => undefined)
                            .finally(() => {
                              window.location.assign(item.href);
                            });
                        }
                      }}
                      className="min-w-0 flex-1"
                    >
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
                    </a>
                    {isRead && (
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="size-7 shrink-0 text-muted-foreground hover:text-destructive"
                        disabled={deleting}
                        aria-label={`Hapus notifikasi ${item.title}`}
                        title="Hapus notifikasi"
                        onClick={() => void removeSelected([item.id])}
                      >
                        <Trash2 aria-hidden="true" className="size-3.5" />
                      </Button>
                    )}
                  </div>
                );
              })
            )}
            {items.length > 0 && (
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
