import { useRef, useState } from "react";
import { ImagePlus, LoaderCircle, RefreshCw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { uploadContentImage } from "@/lib/content-media";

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

  async function pick(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      onChange(await uploadContentImage(file, folder));
    } catch (e) {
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
      {value ? (
        <div className="space-y-2">
          <img
            src={value}
            alt=""
            className={
              originalPreview
                ? "h-auto max-h-32 w-full max-w-md object-contain object-left"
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
                onClick={() => onChange("")}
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
          className="flex aspect-video w-full max-w-md flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed bg-muted/40 text-sm text-muted-foreground transition hover:border-primary/40 hover:text-primary"
        >
          {busy ? (
            <LoaderCircle className="size-6 animate-spin" />
          ) : (
            <ImagePlus className="size-6 text-campus-gold" />
          )}
          {busy ? "Mengunggah…" : "Pilih gambar (JPG, PNG, WebP, GIF · maks. 5 MB)"}
        </button>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
