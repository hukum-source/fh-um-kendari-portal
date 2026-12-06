import { useState } from "react";
import { PaginationBar, usePagination } from "@/components/paged-list";
import { Megaphone, Pencil, Send, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  announcementAudienceLabels,
  announcementAudiences,
  type AnnouncementAudience,
} from "@/lib/announcements";
import {
  listAnnouncements,
  saveAnnouncement,
  deleteAnnouncement,
} from "@/lib/announcements.functions";
import { useSavingServerFn } from "@/hooks/use-saving-server-fn";
import { confirmAction } from "@/components/confirm-dialog";

type Announcement = {
  id: string;
  title: string;
  body: string;
  audience_roles: string[];
  status: string;
  created_at: string;
};
type InitialData = Awaited<ReturnType<typeof listAnnouncements>>;

const defaultInternalRoles: AnnouncementAudience[] = [
  "student",
  "lecturer",
  "tendik",
  "admin",
  "super_admin",
];

export function AnnouncementsManager({ initialData }: { initialData: InitialData }) {
  const saveAnnouncementFn = useSavingServerFn(saveAnnouncement);
  const deleteAnnouncementFn = useSavingServerFn(deleteAnnouncement);
  const [items, setItems] = useState(initialData.announcements as Announcement[]);
  const [editing, setEditing] = useState<Announcement | null>(null);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [roles, setRoles] = useState<AnnouncementAudience[]>(defaultInternalRoles);
  const [status, setStatus] = useState<"draft" | "published" | "archived">("draft");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const pager = usePagination(items, 10);

  function reset() {
    setEditing(null);
    setTitle("");
    setBody("");
    setRoles(defaultInternalRoles);
    setStatus("draft");
  }
  function edit(item: Announcement) {
    setEditing(item);
    setTitle(item.title);
    setBody(item.body);
    setRoles(
      item.audience_roles.filter((role): role is AnnouncementAudience =>
        announcementAudiences.includes(role as AnnouncementAudience),
      ),
    );
    setStatus(
      item.status === "published" ? "published" : item.status === "archived" ? "archived" : "draft",
    );
  }
  async function save() {
    setBusy(true);
    setMessage("");
    try {
      const result = await saveAnnouncementFn({
        data: {
          ...(editing ? { id: editing.id } : {}),
          title,
          body,
          audience_roles: roles,
          status,
        },
      });
      setItems((current) =>
        editing
          ? current.map((item) =>
              item.id === editing.id ? (result.announcement as Announcement) : item,
            )
          : [result.announcement as Announcement, ...current],
      );
      setMessage(
        status === "published"
          ? roles.includes("public")
            ? "Pengumuman diterbitkan dan ditayangkan pada pesan berjalan publik di bawah header."
            : "Pengumuman diterbitkan dan dikirim ke sasaran terpilih."
          : status === "archived"
            ? "Pengumuman diarsipkan dan dihentikan dari tayangan."
            : "Pengumuman tersimpan sebagai draf.",
      );
      reset();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Pengumuman belum dapat disimpan.");
    } finally {
      setBusy(false);
    }
  }
  async function remove(id: string) {
    if (!(await confirmAction("Hapus pengumuman ini?"))) return;
    try {
      await deleteAnnouncementFn({ data: { id } });
      setItems((current) => current.filter((item) => item.id !== id));
    } catch {
      setMessage("Pengumuman belum dapat dihapus.");
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">Pengumuman &amp; Broadcast</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Kelola informasi resmi untuk akun internal maupun pengunjung publik tanpa login pada
            pesan berjalan di bawah header.
          </p>
        </div>
        <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
          {items.length} pengumuman
        </span>
      </div>
      <section className="rounded-2xl border bg-card p-4 sm:p-6">
        <div className="mb-4 flex items-center gap-2">
          <Megaphone className="size-5 text-primary" />
          <h3 className="font-semibold">{editing ? "Ubah pengumuman" : "Buat pengumuman baru"}</h3>
        </div>
        <div className="grid gap-4">
          <label className="grid gap-1.5 text-sm font-medium">
            Judul
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={180}
              className="h-10 rounded-md border bg-background px-3 font-normal"
              placeholder="Contoh: Informasi jadwal pelayanan"
            />
          </label>
          <label className="grid gap-1.5 text-sm font-medium">
            Isi pengumuman
            <Textarea
              value={body}
              onChange={(event) => setBody(event.target.value)}
              rows={5}
              maxLength={12000}
              placeholder="Tuliskan informasi yang akan disampaikan…"
            />
          </label>
          <fieldset className="grid gap-2">
            <legend className="text-sm font-medium">Penerima</legend>
            <div className="flex flex-wrap gap-3">
              {announcementAudiences.map((value) => (
                <label key={value} className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={roles.includes(value)}
                    onChange={(event) =>
                      setRoles((current) =>
                        event.target.checked
                          ? [...current, value]
                          : current.filter((role) => role !== value),
                      )
                    }
                  />
                  {announcementAudienceLabels[value]}
                </label>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              Pilih <strong>Publik (Tanpa login)</strong> agar pengumuman yang terbit tampil pada
              pesan berjalan di halaman utama dan seluruh laman publik.
            </p>
          </fieldset>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1.5 text-sm font-medium">
              Status
              <select
                value={status}
                onChange={(event) =>
                  setStatus(event.target.value as "draft" | "published" | "archived")
                }
                className="h-10 rounded-md border bg-background px-3 font-normal"
              >
                <option value="draft">Simpan sebagai draf</option>
                <option value="published">Terbitkan &amp; kirim broadcast</option>
                <option value="archived">Arsipkan (hentikan tayangan)</option>
              </select>
            </label>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              disabled={busy || title.trim().length < 3 || !body.trim() || roles.length === 0}
              onClick={() => void save()}
            >
              <Send className="mr-2 size-4" />
              {busy
                ? "Menyimpan…"
                : status === "published"
                  ? "Terbitkan"
                  : status === "archived"
                    ? "Arsipkan"
                    : "Simpan draf"}
            </Button>
            {editing && (
              <Button type="button" variant="outline" onClick={reset}>
                Batal
              </Button>
            )}
          </div>
          {message && (
            <p role="status" className="text-sm text-muted-foreground">
              {message}
            </p>
          )}
        </div>
      </section>
      <section className="space-y-3">
        <h3 className="font-semibold">Riwayat pengumuman</h3>
        {items.length === 0 ? (
          <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
            Belum ada pengumuman.
          </p>
        ) : (
          pager.pageItems.map((item) => (
            <article key={item.id} className="rounded-xl border bg-card p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="font-semibold">{item.title}</h4>
                    <span className="rounded-full bg-muted px-2 py-0.5 text-[11px]">
                      {item.status === "published"
                        ? "Terbit"
                        : item.status === "archived"
                          ? "Arsip"
                          : "Draf"}
                    </span>
                  </div>
                  <p className="mt-1 whitespace-pre-wrap text-sm text-muted-foreground">
                    {item.body}
                  </p>
                  <p className="mt-2 text-xs text-muted-foreground">
                    Sasaran:{" "}
                    {item.audience_roles
                      .map(
                        (role) => announcementAudienceLabels[role as AnnouncementAudience] ?? role,
                      )
                      .join(", ")}
                  </p>
                </div>
                <div className="flex shrink-0 gap-1">
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    aria-label="Ubah pengumuman"
                    onClick={() => edit(item)}
                  >
                    <Pencil className="size-4" />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    aria-label="Hapus pengumuman"
                    onClick={() => void remove(item.id)}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              </div>
            </article>
          ))
        )}
        <PaginationBar {...pager} onPage={pager.setPage} label="pengumuman" />
      </section>
    </div>
  );
}
