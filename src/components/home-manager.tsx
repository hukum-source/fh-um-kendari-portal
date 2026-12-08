import { newsSlideId, newsSlideKey } from "@/lib/news-slider";
import { ImageUploadField } from "@/components/image-upload-field";
import { useSavingServerFn } from "@/hooks/use-saving-server-fn";
import { confirmAction } from "@/components/confirm-dialog";
import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { FilePlus2, LoaderCircle, Pencil, Save, Trash2 } from "lucide-react";
import type { Tables } from "@/integrations/supabase/types";
import { deleteHomeContentItem, saveHomeContentItem } from "@/lib/home-content.functions";
import { homeSectionLabels, homeSections, type HomeSection } from "@/lib/home-content";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ActionMenu } from "@/components/action-menu";

type HomeRow = Tables<"home_content_items">;
type HomeDraft = {
  id?: string;
  section: HomeSection;
  title: string;
  subtitle: string;
  body: string;
  value: string;
  media_url: string;
  link_url: string;
  link_label: string;
  sort_order: number;
};

const blankItem = (section: HomeSection = "hero"): HomeDraft => ({
  section,
  title: "",
  subtitle: "",
  body: "",
  value: "",
  media_url: "",
  link_url: "",
  link_label: "",
  sort_order: 0,
});

function toDraft(row: HomeRow): HomeDraft {
  return {
    id: row.id,
    section: row.section as HomeSection,
    title: row.title,
    subtitle: row.subtitle,
    body: row.body,
    value: row.value,
    media_url: row.media_url ?? "",
    link_url: row.link_url ?? "",
    link_label: row.link_label,
    sort_order: row.sort_order,
  };
}

const fieldHelp: Record<HomeSection, string> = {
  hero: "Judul menjadi teks utama slider. Subjudul dan isi menjadi keterangan; media menjadi latar slider.",
  statistics:
    "Judul menjadi nama statistik dan nilai menjadi angka atau keterangan resmi yang ditampilkan.",
  quick_access:
    "Judul menjadi nama tautan, isi atau subjudul menjadi deskripsi kartu, dan URL tautan menjadi tujuan akses cepat.",
  dean_welcome:
    "Judul menjadi nama Dekan, subjudul menjadi jabatan, isi menjadi sambutan, dan media menjadi foto.",
  program_leaders: "Judul menjadi nama pimpinan dan subjudul menjadi program studi atau jabatan.",
  about: "Isi menjadi ringkasan fakultas; media dan tautan bersifat opsional.",
  partnerships:
    "Judul menjadi nama mitra, media menjadi logo, dan tautan menjadi situs mitra resmi.",
  video:
    "Gunakan tautan YouTube pada URL tautan. Judul dan deskripsi video dapat diisi pada judul dan isi.",
};

export function HomeManager({
  initialItems,
  onItemsChange,
  news,
}: {
  news: Tables<"news_posts">[];
  initialItems: HomeRow[];
  onItemsChange: (items: HomeRow[]) => void;
}) {
  const [items, setItems] = useState(initialItems);
  const itemsFingerprint = useMemo(() => JSON.stringify(initialItems), [initialItems]);
  useEffect(() => {
    setItems(initialItems);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [itemsFingerprint]);
  const [draft, setDraft] = useState<HomeDraft | null>(null);
  const [filter, setFilter] = useState<HomeSection | "all">("all");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const save = useSavingServerFn(saveHomeContentItem);
  const remove = useSavingServerFn(deleteHomeContentItem);
  const visibleItems = items
    .filter((item) => filter === "all" || item.section === filter)
    .sort((a, b) => a.section.localeCompare(b.section) || a.sort_order - b.sort_order);

  const linkedId = draft?.section === "hero" ? newsSlideId(draft.value) : null;
  const linkedArticle = news.find((article) => article.id === linkedId);
  async function submit(status: "draft" | "published") {
    if (!draft) return;
    if (draft.section === "statistics" && !draft.value.trim()) {
      setMessage("Nilai statistik wajib diisi agar tidak menampilkan angka kosong.");
      return;
    }
    if (
      linkedId &&
      items.some(
        (item) => item.id !== draft.id && item.section === "hero" && item.value === draft.value,
      )
    ) {
      setMessage("Berita ini sudah memiliki slide. Edit slide yang sudah ada.");
      return;
    }
    setSaving(true);
    setMessage(null);
    try {
      const saved = await save({
        data: {
          ...(draft.id ? { id: draft.id } : {}),
          section: draft.section,
          title: linkedArticle?.title.slice(0, 200) ?? draft.title,
          subtitle: draft.subtitle,
          body: draft.body,
          value: draft.value,
          media_url: draft.media_url || null,
          link_url: draft.link_url || null,
          link_label: draft.link_label,
          sort_order: draft.sort_order,
          status,
        },
      });
      const nextItems = [saved, ...items.filter((item) => item.id !== saved.id)];
      setItems(nextItems);
      onItemsChange(nextItems);
      setDraft(toDraft(saved));
      setMessage(
        status === "published" ? "Konten beranda diterbitkan." : "Draf konten beranda tersimpan.",
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Konten beranda belum dapat disimpan.");
    } finally {
      setSaving(false);
    }
  }

  async function removeItem(row: HomeRow) {
    if (!(await confirmAction(`Hapus konten “${row.title}”?`))) return;
    setSaving(true);
    setMessage(null);
    try {
      await remove({ data: { id: row.id } });
      const nextItems = items.filter((item) => item.id !== row.id);
      setItems(nextItems);
      onItemsChange(nextItems);
      if (draft?.id === row.id) setDraft(null);
      setMessage("Konten beranda dihapus.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Konten beranda belum dapat dihapus.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mt-6 grid gap-8 xl:grid-cols-[minmax(0,1fr)_minmax(20rem,0.8fr)]">
      <div>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-semibold text-foreground">Bagian beranda</h3>
            <p className="mt-1 text-xs text-muted-foreground">Urutan kecil tampil lebih dahulu.</p>
          </div>
          <Button
            type="button"
            size="sm"
            disabled={saving}
            onClick={() => setDraft(blankItem(filter === "all" ? "hero" : filter))}
          >
            <FilePlus2 aria-hidden="true" /> Tambah konten
          </Button>
        </div>
        <div className="mb-4 grid max-w-sm gap-2">
          <Label htmlFor="home-filter">Saring bagian</Label>
          <select
            id="home-filter"
            className="h-9 rounded-md border border-input bg-background px-3 text-sm"
            value={filter}
            onChange={(event) => setFilter(event.target.value as HomeSection | "all")}
          >
            <option value="all">Semua bagian</option>
            {homeSections.map((section) => (
              <option key={section} value={section}>
                {homeSectionLabels[section]}
              </option>
            ))}
          </select>
        </div>
        {message && (
          <p role="status" className="mb-4 text-sm text-muted-foreground">
            {message}
          </p>
        )}
        {visibleItems.length === 0 ? (
          <p className="border-l-2 border-primary/30 bg-muted/50 px-4 py-5 text-sm text-muted-foreground">
            Belum ada konten pada bagian ini.
          </p>
        ) : (
          <div className="divide-y border-y">
            {visibleItems.map((row) => (
              <article key={row.id} className="flex items-start justify-between gap-3 py-4">
                <div className="min-w-0">
                  <p className="text-xs font-medium text-primary">
                    {homeSectionLabels[row.section as HomeSection] ?? row.section}
                  </p>
                  <h4 className="mt-1 font-semibold text-foreground">
                    {row.section === "hero" && newsSlideId(row.value)
                      ? "Berita · " +
                        (news.find((article) => article.id === newsSlideId(row.value))?.title ??
                          row.title)
                      : row.title}
                  </h4>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {row.status === "published" ? "Terbit" : "Draf"} · Urutan {row.sort_order}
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
                      onSelect: () => void removeItem(row),
                    },
                  ]}
                />
              </article>
            ))}
          </div>
        )}
      </div>

      {draft && (
        <div className="border-t pt-5 xl:border-l xl:border-t-0 xl:pl-6 xl:pt-0">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="font-semibold text-foreground">
              {draft.id ? "Edit konten" : "Konten baru"}
            </h3>
            <Button type="button" variant="ghost" size="sm" onClick={() => setDraft(null)}>
              Batal
            </Button>
          </div>
          <div className="grid gap-4">
            <div className="grid gap-2">
              <Label htmlFor="home-section">Bagian beranda</Label>
              <select
                id="home-section"
                className="h-9 rounded-md border border-input bg-background px-3 text-sm"
                value={draft.section}
                onChange={(event) =>
                  setDraft(
                    (current) =>
                      current && {
                        ...current,
                        section: event.target.value as HomeSection,
                        value: "",
                      },
                  )
                }
              >
                {homeSections.map((section) => (
                  <option key={section} value={section}>
                    {homeSectionLabels[section]}
                  </option>
                ))}
              </select>
              <p className="text-xs leading-5 text-muted-foreground">{fieldHelp[draft.section]}</p>
            </div>
            {draft.section === "hero" && (
              <div className="grid gap-2">
                <Label htmlFor="slide-source">Sumber slider</Label>
                <select
                  id="slide-source"
                  className="h-10 w-full min-w-0 rounded-md border bg-background px-3 text-sm"
                  value={linkedId ?? ""}
                  onChange={(event) => {
                    const article = news.find((row) => row.id === event.target.value);
                    setDraft({
                      ...blankItem("hero"),
                      ...(draft.id ? { id: draft.id } : {}),
                      sort_order: draft.sort_order,
                      title: article?.title.slice(0, 200) ?? "",
                      value: article ? newsSlideKey(article.id) : "",
                    });
                  }}
                >
                  <option value="">Slide manual</option>
                  {linkedId && !linkedArticle && (
                    <option value={linkedId}>Berita tidak tersedia dalam daftar</option>
                  )}
                  <optgroup label="Pilih berita">
                    {news.map((article) => (
                      <option key={article.id} value={article.id}>
                        {article.status === "published" ? "" : "(Draf) "}
                        {article.title}
                      </option>
                    ))}
                  </optgroup>
                </select>
                {linkedId && (
                  <p className="text-sm text-muted-foreground">
                    Judul, ringkasan, gambar sampul, dan tautan mengikuti berita. Slide hanya tampil
                    selama berita terbit.
                  </p>
                )}
                {linkedArticle?.cover_image_url && (
                  <img
                    src={linkedArticle.cover_image_url}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    className="aspect-video w-full rounded-lg object-cover"
                  />
                )}
              </div>
            )}
            {!linkedId && (
              <>
                <div className="grid gap-2">
                  <Label htmlFor="home-title">Judul atau nama</Label>
                  <Input
                    id="home-title"
                    value={draft.title}
                    maxLength={200}
                    onChange={(event) =>
                      setDraft((current) => current && { ...current, title: event.target.value })
                    }
                  />
                </div>
                {draft.section === "statistics" ? (
                  <div className="grid gap-2">
                    <Label htmlFor="home-value">Nilai statistik</Label>
                    <Input
                      id="home-value"
                      value={draft.value}
                      maxLength={100}
                      placeholder="Diisi hanya dengan data resmi"
                      onChange={(event) =>
                        setDraft((current) => current && { ...current, value: event.target.value })
                      }
                    />
                  </div>
                ) : (
                  <div className="grid gap-2">
                    <Label htmlFor="home-subtitle">Subjudul atau jabatan (opsional)</Label>
                    <Input
                      id="home-subtitle"
                      value={draft.subtitle}
                      maxLength={500}
                      onChange={(event) =>
                        setDraft(
                          (current) => current && { ...current, subtitle: event.target.value },
                        )
                      }
                    />
                  </div>
                )}
                {draft.section !== "statistics" && (
                  <div className="grid gap-2">
                    <Label htmlFor="home-body">Isi atau deskripsi (opsional)</Label>
                    <Textarea
                      id="home-body"
                      rows={6}
                      value={draft.body}
                      maxLength={20000}
                      onChange={(event) =>
                        setDraft((current) => current && { ...current, body: event.target.value })
                      }
                    />
                  </div>
                )}
                {draft.section !== "statistics" &&
                  draft.section !== "quick_access" &&
                  draft.section !== "video" && (
                    <div className="grid gap-2">
                      <ImageUploadField
                        id="home-media"
                        label="Gambar (opsional)"
                        folder="home"
                        value={draft.media_url}
                        onChange={(url) =>
                          setDraft((current) => current && { ...current, media_url: url })
                        }
                      />
                    </div>
                  )}
                {draft.section !== "statistics" && (
                  <>
                    <div className="grid gap-2">
                      <Label htmlFor="home-link">URL tautan (opsional)</Label>
                      <Input
                        id="home-link"
                        value={draft.link_url}
                        maxLength={2048}
                        placeholder="https://… atau /laman/tujuan"
                        onChange={(event) =>
                          setDraft(
                            (current) => current && { ...current, link_url: event.target.value },
                          )
                        }
                      />
                    </div>
                    <div className="grid gap-2">
                      <Label htmlFor="home-link-label">Teks tombol tautan (opsional)</Label>
                      <Input
                        id="home-link-label"
                        value={draft.link_label}
                        maxLength={80}
                        onChange={(event) =>
                          setDraft(
                            (current) => current && { ...current, link_label: event.target.value },
                          )
                        }
                      />
                    </div>
                  </>
                )}
              </>
            )}
            <div className="grid gap-2">
              <Label htmlFor="home-order">Urutan</Label>
              <Input
                id="home-order"
                type="number"
                value={draft.sort_order}
                onChange={(event) =>
                  setDraft(
                    (current) => current && { ...current, sort_order: Number(event.target.value) },
                  )
                }
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={saving || !draft.title.trim()}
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
                disabled={
                  saving ||
                  !draft.title.trim() ||
                  (draft.section === "statistics" && !draft.value.trim())
                }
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
