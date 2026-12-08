import { useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Camera, CheckCircle2, Eye, RefreshCw, Trash2, Upload } from "lucide-react";
import { confirmAction } from "@/components/confirm-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { filePayload } from "@/lib/file-payload";
import type { InventoryItemPhotoRow, InventoryItemRow } from "@/lib/inventory-database";
import { deleteInventoryPhoto, uploadInventoryPhoto } from "@/lib/inventory.functions";
import { notifyPortalUpdated } from "@/hooks/use-realtime-news";
import {
  ALLOWED_INVENTORY_PHOTO_MIMES,
  INVENTORY_PHOTO_SIDES,
  MAX_INVENTORY_PHOTO_BYTES,
  publicInventoryPhotoUrl,
  type InventoryPhotoSide,
} from "@/lib/inventory-rules";

type InventoryPhotoGalleryProps = {
  item: InventoryItemRow;
  photos: InventoryItemPhotoRow[];
  canEdit: boolean;
  onUpdated: () => Promise<void> | void;
};

function formatDateOnly(value: string | null | undefined) {
  if (!value) return "-";
  const d = new Date(`${value}T00:00:00`);
  if (Number.isNaN(d.getTime())) return value;
  return new Intl.DateTimeFormat("id-ID", { dateStyle: "medium" }).format(d);
}

export function InventoryPhotoGallery({
  item,
  photos,
  canEdit,
  onUpdated,
}: InventoryPhotoGalleryProps) {
  const runUpload = useServerFn(uploadInventoryPhoto);
  const runDelete = useServerFn(deleteInventoryPhoto);

  const [busySide, setBusySide] = useState<InventoryPhotoSide | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [previewSide, setPreviewSide] = useState<InventoryPhotoSide | null>(null);
  const [captions, setCaptions] = useState<Partial<Record<InventoryPhotoSide, string>>>({});
  const [dates, setDates] = useState<Partial<Record<InventoryPhotoSide, string>>>({});
  const [pendingPreviews, setPendingPreviews] = useState<
    Partial<Record<InventoryPhotoSide, string>>
  >({});

  const inputRefs = useRef<Partial<Record<InventoryPhotoSide, HTMLInputElement | null>>>({});
  const pendingPreviewsRef = useRef(pendingPreviews);
  pendingPreviewsRef.current = pendingPreviews;

  useEffect(() => {
    return () => {
      if (typeof URL?.revokeObjectURL !== "function") return;
      for (const url of Object.values(pendingPreviewsRef.current)) {
        if (url) URL.revokeObjectURL(url);
      }
    };
  }, []);

  const photoMap = new Map<InventoryPhotoSide, InventoryItemPhotoRow>(
    photos.filter((p) => p.item_id === item.id).map((p) => [p.side, p]),
  );

  const documentedCount = INVENTORY_PHOTO_SIDES.filter((s) => photoMap.has(s.side)).length;
  const today = new Date().toISOString().slice(0, 10);

  async function handleFileSelected(side: InventoryPhotoSide, file: File | undefined) {
    if (!file) return;
    setErrorMsg(null);
    setStatusMsg(null);

    if (
      !ALLOWED_INVENTORY_PHOTO_MIMES.includes(
        file.type as (typeof ALLOWED_INVENTORY_PHOTO_MIMES)[number],
      )
    ) {
      setErrorMsg("Format foto harus JPG, PNG, atau WebP.");
      return;
    }
    if (file.size <= 0 || file.size > MAX_INVENTORY_PHOTO_BYTES) {
      setErrorMsg("Ukuran foto maksimal 10 MB.");
      return;
    }

    const previewUrl =
      typeof URL !== "undefined" && typeof URL.createObjectURL === "function"
        ? URL.createObjectURL(file)
        : null;
    if (previewUrl) {
      setPendingPreviews((prev) => {
        const previousUrl = prev[side];
        if (previousUrl && typeof URL?.revokeObjectURL === "function") {
          URL.revokeObjectURL(previousUrl);
        }
        return { ...prev, [side]: previewUrl };
      });
    }

    setBusySide(side);
    try {
      const existing = photoMap.get(side);
      const { prepareHdImage } = await import("@/lib/image-hd");
      const readyFile = await prepareHdImage(file, {
        maxBytes: 700 * 1024,
        maxLongEdge: 1600,
      });
      const payload = await filePayload(readyFile, readyFile.name);
      const captionValue = captions[side] ?? existing?.caption ?? "";
      const dateValue = dates[side] ?? existing?.documented_at ?? today;

      await runUpload({
        data: {
          item_id: item.id,
          side,
          mime_type: readyFile.type as "image/jpeg" | "image/png" | "image/webp",
          base64: payload.base64,
          caption: captionValue,
          documented_at: dateValue,
        },
      });
      setStatusMsg(`Foto ${INVENTORY_PHOTO_SIDES.find((s) => s.side === side)?.label} tersimpan.`);
      await onUpdated();
      notifyPortalUpdated({ table: "inventory_item_photos", id: item.id });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Foto belum dapat diunggah.");
    } finally {
      setBusySide(null);
      if (previewUrl) {
        setPendingPreviews((prev) => {
          const next = { ...prev };
          delete next[side];
          return next;
        });
        if (typeof URL?.revokeObjectURL === "function") {
          URL.revokeObjectURL(previewUrl);
        }
      }
      const inputEl = inputRefs.current[side];
      if (inputEl) inputEl.value = "";
    }
  }

  async function handleDelete(photo: InventoryItemPhotoRow, sideLabel: string) {
    const ok = await confirmAction(`Hapus ${sideLabel}?`, {
      description: `Foto sisi ${sideLabel.toLowerCase()} untuk "${item.name}" akan dihapus dari penyimpanan.`,
      confirmLabel: "Hapus foto",
      destructive: true,
    });
    if (!ok) return;

    setErrorMsg(null);
    setStatusMsg(null);
    setBusySide(photo.side);
    try {
      await runDelete({ data: { photo_id: photo.id } });
      setStatusMsg(`Foto ${sideLabel} dihapus.`);
      await onUpdated();
      notifyPortalUpdated({ table: "inventory_item_photos", id: item.id });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Foto belum dapat dihapus.");
    } finally {
      setBusySide(null);
    }
  }

  const previewPhoto = previewSide ? photoMap.get(previewSide) : undefined;
  const previewLabel = previewSide
    ? (INVENTORY_PHOTO_SIDES.find((s) => s.side === previewSide)?.label ?? "")
    : "";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/35 px-4 py-3">
        <div className="flex items-center gap-2.5">
          <Camera aria-hidden="true" className="size-4 text-primary" />
          <div>
            <p className="text-sm font-semibold text-foreground">
              Kelengkapan Dokumentasi Enam Sisi:{" "}
              <span className="tabular-nums">{documentedCount}/6 sisi</span>
            </p>
            <p className="text-xs text-muted-foreground">
              {documentedCount === 6
                ? "Seluruh enam sisi barang telah terdokumentasi."
                : "Penyimpanan barang tetap diizinkan meskipun foto belum lengkap; lengkapi bertahap."}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="h-2 w-28 overflow-hidden rounded-full bg-muted">
            <div
              className={`h-full transition-all ${
                documentedCount === 6 ? "bg-emerald-600" : "bg-amber-500"
              }`}
              style={{ width: `${Math.round((documentedCount / 6) * 100)}%` }}
            />
          </div>
          {documentedCount === 6 && (
            <CheckCircle2 aria-hidden="true" className="size-4 text-emerald-600" />
          )}
        </div>
      </div>

      {errorMsg && (
        <p
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {errorMsg}
        </p>
      )}
      {statusMsg && (
        <p
          role="status"
          className="rounded-md border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-700 dark:text-emerald-300"
        >
          {statusMsg}
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {INVENTORY_PHOTO_SIDES.map((slot) => {
          const photo = photoMap.get(slot.side);
          const photoUrl = photo ? publicInventoryPhotoUrl(photo, item.public_token) : null;
          const displayUrl = pendingPreviews[slot.side] || photoUrl;
          const isBusy = busySide === slot.side;
          const captionValue = captions[slot.side] ?? photo?.caption ?? "";
          const dateValue = dates[slot.side] ?? photo?.documented_at ?? today;

          return (
            <article
              key={slot.side}
              className="flex flex-col justify-between overflow-hidden rounded-lg border bg-card"
            >
              <div>
                <div className="flex items-center justify-between gap-2 border-b px-3 py-2">
                  <span className="text-xs font-semibold text-foreground">{slot.label}</span>
                  <span className="text-[11px] text-muted-foreground">
                    {photo ? formatDateOnly(photo.documented_at) : "Kosong"}
                  </span>
                </div>

                {displayUrl ? (
                  <div className="group relative aspect-4/3 bg-muted">
                    <img
                      key={displayUrl}
                      src={displayUrl}
                      alt={`${slot.label} ${item.name}`}
                      loading="lazy"
                      decoding="async"
                      className="size-full object-cover"
                    />
                    {photo && (
                      <button
                        type="button"
                        onClick={() => setPreviewSide(slot.side)}
                        aria-label={`Pratinjau ${slot.label}`}
                        className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-md border bg-background/90 px-2 py-1 text-xs font-medium text-foreground shadow-sm hover:bg-background"
                      >
                        <Eye aria-hidden="true" className="size-3.5" />
                        Pratinjau
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="flex aspect-4/3 flex-col items-center justify-center bg-muted/35 px-4 text-center">
                    <Camera aria-hidden="true" className="mb-1.5 size-6 text-muted-foreground/60" />
                    <p className="text-xs text-muted-foreground">{slot.hint}</p>
                  </div>
                )}

                {canEdit ? (
                  <div className="space-y-2 border-t px-3 py-2.5">
                    <div>
                      <Label
                        htmlFor={`inv-photo-caption-${item.id}-${slot.side}`}
                        className="text-[11px] text-muted-foreground"
                      >
                        Keterangan foto
                      </Label>
                      <Input
                        id={`inv-photo-caption-${item.id}-${slot.side}`}
                        value={captionValue}
                        onChange={(e) =>
                          setCaptions((prev) => ({ ...prev, [slot.side]: e.target.value }))
                        }
                        placeholder="Contoh: Nomor seri terlihat jelas"
                        className="mt-1 h-8 text-xs"
                      />
                    </div>
                    <div>
                      <Label
                        htmlFor={`inv-photo-date-${item.id}-${slot.side}`}
                        className="text-[11px] text-muted-foreground"
                      >
                        Tanggal dokumentasi
                      </Label>
                      <Input
                        id={`inv-photo-date-${item.id}-${slot.side}`}
                        type="date"
                        value={dateValue}
                        onChange={(e) =>
                          setDates((prev) => ({ ...prev, [slot.side]: e.target.value }))
                        }
                        className="mt-1 h-8 text-xs"
                      />
                    </div>
                  </div>
                ) : photo?.caption ? (
                  <p className="border-t px-3 py-2 text-xs text-muted-foreground">
                    {photo.caption}
                  </p>
                ) : null}
              </div>

              {canEdit && (
                <div className="flex items-center gap-2 border-t bg-muted/20 px-3 py-2">
                  <input
                    ref={(el) => {
                      inputRefs.current[slot.side] = el;
                    }}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => void handleFileSelected(slot.side, e.target.files?.[0])}
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant={photo ? "outline" : "default"}
                    disabled={isBusy}
                    onClick={() => inputRefs.current[slot.side]?.click()}
                    className="h-8 flex-1 text-xs"
                  >
                    {photo ? (
                      <>
                        <RefreshCw aria-hidden="true" className="mr-1.5 size-3.5" />
                        {isBusy ? "Mengunggah…" : "Ganti Foto"}
                      </>
                    ) : (
                      <>
                        <Upload aria-hidden="true" className="mr-1.5 size-3.5" />
                        {isBusy ? "Mengunggah…" : "Unggah Foto"}
                      </>
                    )}
                  </Button>
                  {photo && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={isBusy}
                      aria-label={`Hapus ${slot.label}`}
                      onClick={() => void handleDelete(photo, slot.label)}
                      className="h-8 px-2 text-destructive hover:bg-destructive/10 hover:text-destructive"
                    >
                      <Trash2 aria-hidden="true" className="size-3.5" />
                    </Button>
                  )}
                </div>
              )}
            </article>
          );
        })}
      </div>

      <Dialog open={Boolean(previewSide)} onOpenChange={(open) => !open && setPreviewSide(null)}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>
              {previewLabel} — {item.name}
            </DialogTitle>
            <DialogDescription>
              {previewPhoto?.caption || "Dokumentasi visual aset"} · Tanggal:{" "}
              {formatDateOnly(previewPhoto?.documented_at)}
            </DialogDescription>
          </DialogHeader>
          {previewPhoto && (
            <div className="overflow-hidden rounded-lg border bg-muted">
              <img
                key={publicInventoryPhotoUrl(previewPhoto, item.public_token)}
                src={publicInventoryPhotoUrl(previewPhoto, item.public_token)}
                alt={`${previewLabel} ${item.name}`}
                decoding="async"
                className="max-h-[70dvh] w-full object-contain"
              />
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
