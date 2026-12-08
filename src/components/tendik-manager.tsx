import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import {
  Plus,
  Save,
  Pencil,
  Trash2,
  ImagePlus,
  UserRound,
  ExternalLink,
  Search,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { confirmAction } from "./confirm-dialog";
import { PaginationBar, usePagination } from "./paged-list";
import { useSavingServerFn } from "@/hooks/use-saving-server-fn";
import { saveTendik, deleteTendik } from "@/lib/tendik.functions";
import { uploadContentImage } from "@/lib/content-media";
import { readTendikRecords, type TendikDraft, type TendikProfile } from "@/lib/tendik-schema";
import { TendikRecordTabs } from "./tendik-record-tabs";
import { ProfilePhoto } from "./profile-photo";
const blank = (): TendikDraft => ({
  slug: "",
  full_name: "",
  position: "",
  unit: "",
  education: "",
  bio: "",
  photo_url: null,
  is_published: false,
  career_records: [],
});
const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 120);
export function TendikManager({ profiles }: { profiles: TendikProfile[] }) {
  const save = useSavingServerFn(saveTendik),
    remove = useSavingServerFn(deleteTendik);
  const [draft, setDraft] = useState<TendikDraft | null>(null),
    [search, setSearch] = useState(""),
    [busy, setBusy] = useState(false),
    [uploading, setUploading] = useState(false),
    [pendingPreviewUrl, setPendingPreviewUrl] = useState<string | null>(null),
    [error, setError] = useState("");
  const photoInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      if (pendingPreviewUrl && typeof URL?.revokeObjectURL === "function") {
        URL.revokeObjectURL(pendingPreviewUrl);
      }
    };
  }, [pendingPreviewUrl]);
  const pager = usePagination(
    profiles.filter((p) =>
      `${p.full_name} ${p.position} ${p.unit}`.toLowerCase().includes(search.toLowerCase()),
    ),
    10,
  );
  function patch(fields: Partial<TendikDraft>) {
    setDraft((d) => (d ? { ...d, ...fields } : d));
  }
  async function persist() {
    if (!draft) return;
    setBusy(true);
    setError("");
    try {
      await save({ data: draft });
      setDraft(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Profil belum dapat disimpan.");
    } finally {
      setBusy(false);
    }
  }
  async function erase(person: TendikProfile) {
    if (
      !(await confirmAction(`Hapus profil ${person.full_name}?`, {
        description: "Profil publik dihapus. Akun login tidak dihapus.",
      }))
    )
      return;
    setBusy(true);
    setError("");
    try {
      await remove({ data: { id: person.id } });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Profil belum dapat dihapus.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold">Tenaga Kependidikan</h2>
        {!draft && (
          <Button
            onClick={() => {
              setDraft(blank());
              setError("");
            }}
          >
            <Plus />
            Tambah tendik
          </Button>
        )}
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {draft ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void persist();
          }}
          className="space-y-5"
        >
          <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_240px]">
            <div className="grid content-start gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="tendik-name">Nama lengkap</Label>
                <Input
                  id="tendik-name"
                  required
                  maxLength={200}
                  value={draft.full_name}
                  onChange={(e) =>
                    patch({
                      full_name: e.target.value,
                      ...(!draft.id ? { slug: slugify(e.target.value) } : {}),
                    })
                  }
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="tendik-slug">Alamat laman</Label>
                <Input
                  id="tendik-slug"
                  required
                  pattern="[a-z0-9]+(-[a-z0-9]+)*"
                  value={draft.slug}
                  onChange={(e) => patch({ slug: e.target.value })}
                />
              </div>
              {(["position", "unit", "education"] as const).map((key) => (
                <div key={key} className="space-y-2">
                  <Label htmlFor={`tendik-${key}`}>
                    {{ position: "Jabatan", unit: "Unit kerja", education: "Pendidikan" }[key]}
                  </Label>
                  <Input
                    id={`tendik-${key}`}
                    value={draft[key]}
                    onChange={(e) => patch({ [key]: e.target.value })}
                  />
                </div>
              ))}
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="tendik-bio">Biodata</Label>
                <Textarea
                  id="tendik-bio"
                  rows={6}
                  maxLength={10000}
                  value={draft.bio}
                  onChange={(e) => patch({ bio: e.target.value })}
                />
              </div>
            </div>
            <div className="space-y-3">
              <Label>Foto tendik</Label>
              <ProfilePhoto
                src={pendingPreviewUrl || draft.photo_url}
                alt="Foto tendik"
                className="block aspect-[4/5] max-h-64 w-full rounded-lg bg-muted object-contain"
              />
              <Label
                htmlFor="tendik-photo"
                className="flex cursor-pointer items-center gap-2 text-sm text-primary"
              >
                <ImagePlus className="size-4" />
                {uploading ? "Mengunggah…" : "Unggah foto"}
              </Label>
              <Input
                ref={photoInputRef}
                id="tendik-photo"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={uploading || busy}
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  if (typeof URL !== "undefined" && typeof URL.createObjectURL === "function") {
                    setPendingPreviewUrl(URL.createObjectURL(file));
                  }
                  setUploading(true);
                  setError("");
                  try {
                    patch({ photo_url: await uploadContentImage(file, "home") });
                  } catch (err) {
                    setError(err instanceof Error ? err.message : "Foto belum dapat diunggah.");
                  } finally {
                    setPendingPreviewUrl(null);
                    setUploading(false);
                    if (photoInputRef.current) photoInputRef.current.value = "";
                  }
                }}
              />
              {draft.photo_url && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={uploading}
                  onClick={() => patch({ photo_url: null })}
                >
                  <Trash2 />
                  Hapus foto
                </Button>
              )}
            </div>
          </div>
          <TendikRecordTabs
            records={draft.career_records}
            onChange={(career_records) => patch({ career_records })}
            disabled={busy || uploading}
          />
          <div className="flex items-center gap-2">
            <Checkbox
              id="tendik-published"
              checked={draft.is_published}
              onCheckedChange={(v) => patch({ is_published: v === true })}
            />
            <Label htmlFor="tendik-published">Tampilkan di direktori publik</Label>
          </div>
          <div className="flex gap-3">
            <Button type="submit" disabled={busy || uploading}>
              <Save />
              {busy ? "Menyimpan…" : "Simpan profil"}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={busy || uploading}
              onClick={() => setDraft(null)}
            >
              Batal
            </Button>
          </div>
        </form>
      ) : (
        <>
          <div className="relative max-w-md">
            <Search className="absolute left-3 top-3 size-4 text-muted-foreground" />
            <Input
              aria-label="Cari tendik"
              placeholder="Cari nama, jabatan, unit kerja"
              className="pl-9"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                pager.setPage(1);
              }}
            />
          </div>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nama</TableHead>
                  <TableHead>Jabatan / Unit</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Aksi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pager.pageItems.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell className="font-semibold">{p.full_name}</TableCell>
                    <TableCell>
                      <p>{p.position || "—"}</p>
                      <p className="text-xs text-muted-foreground">{p.unit || "—"}</p>
                    </TableCell>
                    <TableCell>{p.is_published ? "Terbit" : "Draf"}</TableCell>
                    <TableCell>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="outline" size="sm" disabled={busy}>
                            Aksi
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem
                            onSelect={() => {
                              setDraft({
                                id: p.id,
                                slug: p.slug,
                                full_name: p.full_name,
                                position: p.position,
                                unit: p.unit,
                                education: p.education,
                                bio: p.bio,
                                photo_url: p.photo_url,
                                is_published: p.is_published,
                                career_records: readTendikRecords(p.career_records),
                              });
                              setError("");
                            }}
                          >
                            <Pencil />
                            Edit
                          </DropdownMenuItem>
                          {p.is_published && (
                            <DropdownMenuItem asChild>
                              <Link to="/tendik/$slug" params={{ slug: p.slug }}>
                                <ExternalLink />
                                Lihat profil
                              </Link>
                            </DropdownMenuItem>
                          )}
                          <DropdownMenuItem
                            onSelect={() => void erase(p)}
                            className="text-destructive"
                          >
                            <Trash2 />
                            Hapus profil
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))}
                {!pager.total && (
                  <TableRow>
                    <TableCell colSpan={4} className="py-10 text-center text-muted-foreground">
                      Belum ada data tendik yang sesuai.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
          <PaginationBar {...pager} onPage={pager.setPage} label="tendik" />
        </>
      )}
    </section>
  );
}
