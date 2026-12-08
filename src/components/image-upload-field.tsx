import { useEffect, useRef, useState } from "react";
import { ImagePlus, LoaderCircle, RefreshCw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { uploadContentImage } from "@/lib/content-media";
import { FULL_HD_LONG_EDGE, readImageDimensions } from "@/lib/image-hd";

/** Image picker that uploads to content-media and reports the served URL. Replaces raw image-URL inputs. */
export function ImageUploadField({
  id,
  label,
  value,
  folder,
  onChange,
  required = false,
  originalPreview = false,
}: {
  id: string;
  label: string;
  value: string;
  folder: "banners" | "home" | "news" | "pages";
  onChange: (url: string) => void;
  required?: boolean;
  originalPreview?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [qualityNote, setQualityNote] = useState<string | null>(null);
  const [pendingPreviewUrl, setPendingPreviewUrl] = useState<string | null>(null);
  const [localPreview, setLocalPreview] = useState<{ forUrl: string; objectUrl: string } | null>(
    null,
  );

  useEffect(() => {
    return () => {
      if (localPreview) URL.revokeObjectURL(localPreview.objectUrl);
    };
  }, [localPreview]);

  useEffect(() => {
    return () => {
      if (pendingPreviewUrl && typeof URL?.revokeObjectURL === "function") {
        URL.revokeObjectURL(pendingPreviewUrl);
      }
    };
  }, [pendingPreviewUrl]);

  const normalizedValuePath = (() => {
    if (!value) return "";
    try {
      return new URL(value, "http://localhost").pathname;
    } catch {
      return value;
    }
  })();

  const activeLocalPreview = (() => {
    if (!localPreview || !normalizedValuePath) return null;
    try {
      const targetPath = new URL(localPreview.forUrl, "http://localhost").pathname;
      return targetPath === normalizedValuePath ? localPreview.objectUrl : null;
    } catch {
      return localPreview.forUrl === value ? localPreview.objectUrl : null;
    }
  })();

  const previewSrc = pendingPreviewUrl || activeLocalPreview || value;

  async function pick(file: File | undefined) {
    if (!file) return;
    const objectUrl = typeof URL.createObjectURL === "function" ? URL.createObjectURL(file) : "";
    if (objectUrl) {
      setPendingPreviewUrl(objectUrl);
    }
    setBusy(true);
    setError(null);
    setQualityNote(null);
    try {
      const dims = await readImageDimensions(file);
      const url = await uploadContentImage(file, folder);
      if (objectUrl) {
        setLocalPreview({ forUrl: url, objectUrl });
        setPendingPreviewUrl(null);
      }
      onChange(url);
      if (dims) {
        const longEdge = Math.max(dims.width, dims.height);
        setQualityNote(
          longEdge >= FULL_HD_LONG_EDGE
            ? `Resolusi asli ${dims.width} × ${dims.height} px (Full HD+ jernih).`
            : `Resolusi ${dims.width} × ${dims.height} px — disarankan minimal lebar/tinggi ${FULL_HD_LONG_EDGE} px untuk hasil paling jernih.`,
        );
      }
    } catch (e) {
      setPendingPreviewUrl(null);
      setError(e instanceof Error ? e.message : "Gambar belum dapat diunggah.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  }

  return (
    <div className="grid gap-2">
      <Label htmlFor={id}>
        {label}
        {required ? " *" : ""}
      </Label>
      <input
        ref={input}
        id={id}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        className="sr-only"
        onChange={(e) => void pick(e.target.files?.[0])}
      />
      {value || pendingPreviewUrl ? (
        <div className="space-y-2">
          <img
            key={previewSrc}
            src={previewSrc}
            alt=""
            decoding="async"
            className={
              originalPreview
                ? "h-auto max-h-32 w-auto max-w-full rounded-lg border bg-card/60 p-2 object-contain object-left"
                : "aspect-video w-full max-w-md rounded-xl border bg-muted/40 object-contain"
            }
          />
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="rounded-full"
              disabled={busy}
              onClick={() => input.current?.click()}
            >
              {busy ? (
                <LoaderCircle className="animate-spin" />
              ) : (
                <RefreshCw className="text-campus-gold" />
              )}{" "}
              Ganti gambar
            </Button>
            {!required && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="rounded-full text-destructive"
                disabled={busy}
                onClick={() => {
                  setQualityNote(null);
                  setLocalPreview(null);
                  onChange("");
                }}
              >
                <Trash2 /> Hapus
              </Button>
            )}
          </div>
        </div>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={() => input.current?.click()}
          className="flex aspect-video w-full max-w-md flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed bg-muted/40 px-4 text-center text-sm text-muted-foreground transition hover:border-primary/40 hover:text-primary"
        >
          {busy ? (
            <LoaderCircle className="size-6 animate-spin" />
          ) : (
            <ImagePlus className="size-6 text-campus-gold" />
          )}
          {busy
            ? "Memproses & mengunggah kualitas Full HD…"
            : "Pilih gambar Full HD (JPG, PNG, WebP, GIF · otomatis dioptimalkan jika > 5 MB)"}
        </button>
      )}
      {qualityNote && <p className="text-xs text-muted-foreground">{qualityNote}</p>}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
