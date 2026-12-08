import { ImageUploadField } from "@/components/image-upload-field";
import { useSavingServerFn } from "@/hooks/use-saving-server-fn";
import { confirmAction } from "@/components/confirm-dialog";
import { useEffect, useMemo, useState } from "react";
import { PaginationBar, usePagination } from "@/components/paged-list";
import { useServerFn } from "@tanstack/react-start";
import { FilePlus2, LoaderCircle, Pencil, Save, Trash2 } from "lucide-react";
import type { Tables } from "@/integrations/supabase/types";
import { deleteBanner, saveBanner } from "@/lib/home-content.functions";
import { formatWitaDateTime, toWitaInputValue, witaInputToIso } from "@/lib/portal-dates";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ActionMenu } from "@/components/action-menu";

type BannerRow = Tables<"banners">;
type BannerDraft = {
  id?: string;
  title: string;
  image_url: string;
  link_url: string;
  placement: "horizontal" | "popup";
  priority: number;
  frequency: "always" | "once_per_session";
  starts_at: string;
  ends_at: string;
};

const blankBanner = (): BannerDraft => ({
  title: "",
  image_url: "",
  link_url: "",
  placement: "horizontal",
  priority: 0,
  frequency: "always",
  starts_at: "",
  ends_at: "",
});

function toDraft(row: BannerRow): BannerDraft {
  return {
    id: row.id,
    title: row.title,
    image_url: row.image_url,
    link_url: row.link_url ?? "",
    placement: row.placement === "popup" ? "popup" : "horizontal",
    priority: row.priority,
    frequency: row.frequency === "once_per_session" ? "once_per_session" : "always",
    starts_at: toWitaInputValue(row.starts_at),
    ends_at: toWitaInputValue(row.ends_at),
  };
}

export function BannerManager({
  initialBanners,
  onBannersChange,
}: {
  initialBanners: BannerRow[];
  onBannersChange: (banners: BannerRow[]) => void;
}) {
  const [banners, setBanners] = useState(initialBanners);
  const bannersFingerprint = useMemo(() => JSON.stringify(initialBanners), [initialBanners]);
  useEffect(() => {
    setBanners(initialBanners);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bannersFingerprint]);
  const [draft, setDraft] = useState<BannerDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const save = useSavingServerFn(saveBanner);
  const remove = useSavingServerFn(deleteBanner);
  const pager = usePagination(banners, 10);

  async function submit(status: "draft" | "published") {
    if (!draft) return;
    setSaving(true);
    setMessage(null);
    try {
      const saved = await save({
        data: {
          ...(draft.id ? { id: draft.id } : {}),
          title: draft.title,
          image_url: draft.image_url,
          link_url: draft.link_url || null,
          placement: draft.placement,
          priority: draft.priority,
          frequency: draft.frequency,
          starts_at: witaInputToIso(draft.starts_at),
          ends_at: witaInputToIso(draft.ends_at),
          status,
        },
      });
      const nextBanners = [saved, ...banners.filter((item) => item.id !== saved.id)];
      setBanners(nextBanners);
      onBannersChange(nextBanners);
      setDraft(toDraft(saved));
      setMessage(
        status === "published" ? "Banner diterbitkan sesuai jadwal." : "Draf banner tersimpan.",
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Banner belum dapat disimpan.");
    } finally {
      setSaving(false);
    }
  }

  async function removeBanner(row: BannerRow) {
    if (!(await confirmAction(`Hapus banner “${row.title}”?`))) return;
    setSaving(true);
    setMessage(null);
    try {
      await remove({ data: { id: row.id } });
      const nextBanners = banners.filter((item) => item.id !== row.id);
      setBanners(nextBanners);
      onBannersChange(nextBanners);
      if (draft?.id === row.id) setDraft(null);
      setMessage("Banner dihapus.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Banner belum dapat dihapus.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mt-6 grid gap-8 xl:grid-cols-[minmax(0,1fr)_minmax(20rem,0.8fr)]">
      <div>
        <div className="mb-4 flex items-center justify-between gap-4">
          <div>
            <h3 className="font-semibold text-foreground">Daftar banner</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              Prioritas lebih besar tampil lebih dahulu.
            </p>
          </div>
          <Button type="button" size="sm" disabled={saving} onClick={() => setDraft(blankBanner())}>
            <FilePlus2 aria-hidden="true" /> Tambah banner
          </Button>
        </div>
        {message && (
          <p role="status" className="mb-4 text-sm text-muted-foreground">
            {message}
          </p>
        )}
        {banners.length === 0 ? (
          <p className="border-l-2 border-primary/30 bg-muted/50 px-4 py-5 text-sm text-muted-foreground">
            Belum ada banner tersimpan.
          </p>
        ) : (
          <div className="divide-y border-y">
            {pager.pageItems.map((row) => (
              <article key={row.id} className="flex items-start justify-between gap-3 py-4">
                <div className="min-w-0">
                  <h4 className="font-semibold text-foreground">{row.title}</h4>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {row.placement === "popup" ? "Popup" : "Horizontal"} ·{" "}
                    {row.status === "published" ? "Terbit" : "Draf"} · Prioritas {row.priority}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {row.starts_at
                      ? `Mulai ${formatWitaDateTime(row.starts_at)}`
                      : "Tanpa batas mulai"}
                    {row.ends_at ? ` · Berakhir ${formatWitaDateTime(row.ends_at)}` : ""}
                  </p>
                </div>
                <ActionMenu
                  label={row.title}
                  disabled={saving}
                  items={[
                    { label: "Edit", icon: Pencil, onSelect: () => setDraft(toDraft(row)) },
                    {
                      label: "Hapus",
                      icon: Trash2,
                      destructive: true,
                      onSelect: () => void removeBanner(row),
                    },
                  ]}
                />
              </article>
            ))}
          </div>
        )}
        <PaginationBar {...pager} onPage={pager.setPage} label="banner" />
      </div>

      {draft && (
        <div className="border-t pt-5 xl:border-l xl:border-t-0 xl:pl-6 xl:pt-0">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="font-semibold text-foreground">
              {draft.id ? "Edit banner" : "Banner baru"}
            </h3>
            <Button type="button" variant="ghost" size="sm" onClick={() => setDraft(null)}>
              Batal
            </Button>
          </div>
          <div className="grid gap-4">
            <div className="grid gap-2">
              <Label htmlFor="banner-title">Nama banner</Label>
              <Input
                id="banner-title"
                value={draft.title}
                maxLength={200}
                onChange={(event) =>
                  setDraft((current) => current && { ...current, title: event.target.value })
                }
              />
            </div>
            <div className="grid gap-2">
              <ImageUploadField
                id="banner-image"
                label="Gambar banner"
                required
                folder="banners"
                value={draft.image_url}
                onChange={(url) => setDraft((current) => current && { ...current, image_url: url })}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="banner-link">Tujuan saat diklik (opsional)</Label>
              <Input
                id="banner-link"
                value={draft.link_url}
                maxLength={2048}
                placeholder="https://… atau /laman/tujuan"
                onChange={(event) =>
                  setDraft((current) => current && { ...current, link_url: event.target.value })
                }
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor="banner-placement">Penempatan</Label>
                <select
                  id="banner-placement"
                  className="h-9 rounded-md border border-input bg-background px-3 text-sm"
                  value={draft.placement}
                  onChange={(event) =>
                    setDraft(
                      (current) =>
                        current && {
                          ...current,
                          placement: event.target.value as BannerDraft["placement"],
                        },
                    )
                  }
                >
                  <option value="horizontal">Horizontal di beranda</option>
                  <option value="popup">Popup beranda</option>
                </select>
              </div>
              <div className="grid gap-2">
                <Label htmlFor="banner-priority">Prioritas</Label>
                <Input
                  id="banner-priority"
                  type="number"
                  value={draft.priority}
                  onChange={(event) =>
                    setDraft(
                      (current) => current && { ...current, priority: Number(event.target.value) },
                    )
                  }
                />
              </div>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="banner-frequency">Frekuensi popup</Label>
              <select
                id="banner-frequency"
                className="h-9 rounded-md border border-input bg-background px-3 text-sm"
                value={draft.frequency}
                disabled={draft.placement !== "popup"}
                onChange={(event) =>
                  setDraft(
                    (current) =>
                      current && {
                        ...current,
                        frequency: event.target.value as BannerDraft["frequency"],
                      },
                  )
                }
              >
                <option value="always">Setiap kunjungan beranda</option>
                <option value="once_per_session">Sekali per sesi setelah ditutup</option>
              </select>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-2">
                <Label htmlFor="banner-starts">Mulai tayang WITA (opsional)</Label>
                <Input
                  id="banner-starts"
                  type="datetime-local"
                  value={draft.starts_at}
                  onChange={(event) =>
                    setDraft((current) => current && { ...current, starts_at: event.target.value })
                  }
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="banner-ends">Berakhir WITA (opsional)</Label>
                <Input
                  id="banner-ends"
                  type="datetime-local"
                  value={draft.ends_at}
                  onChange={(event) =>
                    setDraft((current) => current && { ...current, ends_at: event.target.value })
                  }
                />
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={saving || !draft.title.trim() || !draft.image_url.trim()}
                onClick={() => void submit("draft")}
              >
                {saving ? (
                  <LoaderCircle aria-hidden="true" className="animate-spin" />
                ) : (
                  <Save aria-hidden="true" />
                )}{" "}
                Simpan draf
              </Button>
              <Button
                type="button"
                disabled={saving || !draft.title.trim() || !draft.image_url.trim()}
                onClick={() => void submit("published")}
              >
                Terbitkan
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
