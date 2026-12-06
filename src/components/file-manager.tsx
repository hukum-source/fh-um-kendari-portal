import { useServerFn } from "@tanstack/react-start";
import { downloadPrivateFile } from "@/lib/private-files.functions";
import {
  createPortalFolder,
  deletePortalEntry,
  listPortalFiles,
  movePortalEntry,
  renamePortalEntry,
  uploadPortalFile,
  type PortalStorageEntry,
} from "@/lib/portal-files.functions";
import { payloadBlob } from "@/lib/file-payload";
import { deliverFile } from "@/lib/file-download";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowLeft,
  ChevronRight,
  Download,
  File,
  Folder,
  FolderOpen,
  FolderPlus,
  Pencil,
  Search,
  Trash2,
  Upload,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ActionMenu } from "@/components/action-menu";
import { confirmAction, promptInput } from "@/components/confirm-dialog";
import { supabase } from "@/integrations/supabase/client";

type Entry = PortalStorageEntry;
const bucket = "portal-files";
const join = (...parts: string[]) => parts.filter(Boolean).join("/");
const safeName = (value: string) =>
  value
    .trim()
    .replace(/[\\/]+/g, "-")
    .replace(/^\.+|\.+$/g, "")
    .slice(0, 100);

function fileToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(binary);
}

export function FileManager({ userId }: { userId: string }) {
  const getFile = useServerFn(downloadPrivateFile);
  const listFilesFn = useServerFn(listPortalFiles);
  const createFolderFn = useServerFn(createPortalFolder);
  const uploadFileFn = useServerFn(uploadPortalFile);
  const renameEntryFn = useServerFn(renamePortalEntry);
  const moveEntryFn = useServerFn(movePortalEntry);
  const deleteEntryFn = useServerFn(deletePortalEntry);

  const [path, setPath] = useState("");
  const [folders, setFolders] = useState<Entry[]>([]);
  const [files, setFiles] = useState<Entry[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [search, setSearch] = useState("");

  const [folderDialogOpen, setFolderDialogOpen] = useState(false);
  const [folderDialogBasePath, setFolderDialogBasePath] = useState("");
  const [folderNameInput, setFolderNameInput] = useState("");

  const createdFoldersRef = useRef<Map<string, Set<string>>>(new Map());

  const recordCreatedFolders = useCallback((basePath: string, segments: string[]) => {
    let accumulated = basePath;
    for (const seg of segments) {
      const existing = createdFoldersRef.current.get(accumulated) ?? new Set<string>();
      existing.add(seg);
      createdFoldersRef.current.set(accumulated, existing);
      accumulated = join(accumulated, seg);
    }
  }, []);

  const removeRecordedFolder = useCallback((parentPath: string, folderName: string) => {
    const existing = createdFoldersRef.current.get(parentPath);
    if (existing) existing.delete(folderName);
    const prefix = join(parentPath, folderName);
    for (const key of Array.from(createdFoldersRef.current.keys())) {
      if (key === prefix || key.startsWith(`${prefix}/`)) {
        createdFoldersRef.current.delete(key);
      }
    }
  }, []);

  const mergeWithRecordedFolders = useCallback((targetPath: string, serverFolders: Entry[]) => {
    const next = [...serverFolders];
    const recorded = createdFoldersRef.current.get(targetPath);
    if (recorded) {
      for (const folderName of recorded) {
        if (!next.some((f) => f.name.toLowerCase() === folderName.toLowerCase())) {
          next.push({ name: folderName, id: null });
        }
      }
    }
    return next.sort((a, b) => a.name.localeCompare(b.name, "id-ID"));
  }, []);

  const refresh = useCallback(async () => {
    setBusy(true);
    setErrorMessage("");
    try {
      const res = await listFilesFn({ data: { path } });
      setFolders(mergeWithRecordedFolders(path, res.folders));
      setFiles(res.files);
    } catch (err) {
      setFolders(mergeWithRecordedFolders(path, []));
      setFiles([]);
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Penyimpanan belum tersedia. Pastikan migrasi 0024 telah diterapkan.",
      );
    } finally {
      setBusy(false);
    }
  }, [listFilesFn, mergeWithRecordedFolders, path]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  function openFolder(nextPath: string) {
    setSearch("");
    setNotice("");
    setErrorMessage("");
    setFolders([]);
    setFiles([]);
    setPath(nextPath);
  }

  function openCreateFolderDialog(basePath: string) {
    setFolderDialogBasePath(basePath);
    setFolderNameInput("");
    setErrorMessage("");
    setFolderDialogOpen(true);
  }

  async function submitCreateFolder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const raw = folderNameInput.trim();
    const segments = raw
      .split(/[\\/]+/)
      .map(safeName)
      .filter(Boolean);
    if (segments.length === 0) {
      setErrorMessage("Nama folder tidak boleh kosong.");
      return;
    }

    const topName = segments[0]!;
    if (
      segments.length === 1 &&
      folderDialogBasePath === path &&
      folders.some((folder) => folder.name.toLowerCase() === topName.toLowerCase())
    ) {
      setErrorMessage("Folder dengan nama tersebut sudah ada di lokasi ini.");
      return;
    }

    setBusy(true);
    setErrorMessage("");
    try {
      const res = await createFolderFn({
        data: { path: folderDialogBasePath, name: segments.join("/") },
      });
      recordCreatedFolders(folderDialogBasePath, res.createdSegments);
      setFolderDialogOpen(false);
      setFolderNameInput("");
      setSearch("");

      if (folderDialogBasePath !== path) {
        setFolders(mergeWithRecordedFolders(folderDialogBasePath, res.folders));
        setFiles(res.files);
        setPath(folderDialogBasePath);
      } else {
        setFolders(mergeWithRecordedFolders(path, res.folders));
        setFiles(res.files);
      }

      setNotice(
        folderDialogBasePath
          ? `Subfolder "${segments.join("/")}" berhasil dibuat.`
          : `Folder "${segments.join("/")}" berhasil dibuat.`,
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Folder belum dapat dibuat. Periksa nama folder atau izin penyimpanan.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function rename(entry: Entry, isFolder: boolean) {
    const input = await promptInput(`Ubah nama ${isFolder ? "folder" : "berkas"}`, {
      description: "Masukkan nama baru untuk item ini.",
      defaultValue: entry.name,
      placeholder: "Nama baru",
    });
    if (input === null) return;
    const nextName = safeName(input);
    if (!nextName || nextName === entry.name) return;

    setBusy(true);
    setErrorMessage("");
    try {
      const res = await renameEntryFn({
        data: { path, oldName: entry.name, newName: nextName, isFolder },
      });
      if (isFolder) {
        removeRecordedFolder(path, entry.name);
        recordCreatedFolders(path, [nextName]);
      }
      setFolders(mergeWithRecordedFolders(path, res.folders));
      setFiles(res.files);
      setNotice("Nama berhasil diubah.");
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Nama belum dapat diubah.");
    } finally {
      setBusy(false);
    }
  }

  async function move(entry: Entry, isFolder: boolean) {
    const destination = await promptInput("Pindahkan item", {
      description:
        "Masukkan jalur folder tujuan relatif dari penyimpanan Anda. Kosongkan untuk memindahkan ke folder utama.",
      defaultValue: path,
      placeholder: "Contoh: Dokumen/Kuliah",
    });
    if (destination === null) return;
    const parts = destination
      .split(/[\\/]+/)
      .map(safeName)
      .filter(Boolean);
    const toPath = parts.join("/");
    const fromFull = join(path, entry.name);
    const toFull = join(toPath, entry.name);
    if (toFull === fromFull || toFull.startsWith(`${fromFull}/`)) {
      setErrorMessage("Folder tidak dapat dipindahkan ke dalam dirinya sendiri.");
      return;
    }

    setBusy(true);
    setErrorMessage("");
    try {
      const res = await moveEntryFn({
        data: { fromPath: path, toPath, name: entry.name, isFolder },
      });
      if (isFolder) {
        removeRecordedFolder(path, entry.name);
        recordCreatedFolders(toPath, [entry.name]);
      }
      setFolders(mergeWithRecordedFolders(path, res.folders));
      setFiles(res.files);
      setNotice("Item berhasil dipindahkan.");
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Pemindahan gagal. Pastikan folder tujuan sudah tersedia.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function remove(entry: Entry, isFolder: boolean) {
    if (
      !(await confirmAction(
        `Hapus ${isFolder ? "folder beserta seluruh isinya" : "berkas"} "${entry.name}"?`,
        { description: "Penghapusan bersifat permanen." },
      ))
    ) {
      return;
    }

    setBusy(true);
    setErrorMessage("");
    try {
      const res = await deleteEntryFn({
        data: { path, name: entry.name, isFolder },
      });
      if (isFolder) {
        removeRecordedFolder(path, entry.name);
      }
      setFolders(mergeWithRecordedFolders(path, res.folders));
      setFiles(res.files);
      setNotice("Item berhasil dihapus.");
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Item belum dapat dihapus.");
    } finally {
      setBusy(false);
    }
  }

  async function upload(list: FileList | null) {
    if (!list?.length) return;
    setBusy(true);
    setErrorMessage("");
    setNotice("");
    try {
      let latestFolders = folders;
      let latestFiles = files;

      for (const file of Array.from(list)) {
        if (file.size > 50 * 1024 * 1024) {
          setErrorMessage("Ukuran maksimal setiap berkas adalah 50 MB.");
          setBusy(false);
          return;
        }
        const lower = file.name.toLowerCase();
        const inferredType =
          file.type ||
          (lower.endsWith(".txt")
            ? "text/plain"
            : lower.endsWith(".csv")
              ? "text/csv"
              : "application/octet-stream");

        if (file.size <= 15 * 1024 * 1024) {
          const base64 = fileToBase64(await file.arrayBuffer());
          const res = await uploadFileFn({
            data: {
              path,
              fileName: safeName(file.name),
              contentType: inferredType,
              base64,
            },
          });
          latestFolders = mergeWithRecordedFolders(path, res.folders);
          latestFiles = res.files;
        } else {
          const { error } = await supabase.storage
            .from(bucket)
            .upload(join(userId, path, safeName(file.name)), file, {
              contentType: inferredType,
            });
          if (error) {
            throw new Error(
              `Gagal mengunggah ${file.name}. Periksa nama berkas atau kapasitas penyimpanan.`,
            );
          }
          const refreshed = await listFilesFn({ data: { path } });
          latestFolders = mergeWithRecordedFolders(path, refreshed.folders);
          latestFiles = refreshed.files;
        }
      }

      setFolders(latestFolders);
      setFiles(latestFiles);
      setNotice("Berkas berhasil diunggah.");
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Gagal mengunggah berkas. Periksa jenis berkas atau kapasitas penyimpanan.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function download(entry: Entry) {
    try {
      const data = await getFile({ data: { bucket, path: join(userId, path, entry.name) } });
      await deliverFile(payloadBlob(data), entry.name);
    } catch {
      setErrorMessage("Berkas tidak tersedia atau akses ditolak.");
    }
  }

  const foldersShown = folders.filter((item) =>
    item.name.toLowerCase().includes(search.toLowerCase()),
  );
  const filesShown = files.filter((item) => item.name.toLowerCase().includes(search.toLowerCase()));
  const crumbs = path ? path.split("/") : [];
  const currentFolderName = crumbs[crumbs.length - 1] ?? "";
  const dialogCrumbs = folderDialogBasePath ? folderDialogBasePath.split("/") : [];

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">Penyimpanan Berkas</h2>
          <p className="text-sm text-muted-foreground">
            Folder bertingkat dan pengelolaan berkas pribadi. Klik folder untuk masuk, membuat
            subfolder, atau mengunggah berkas.
          </p>
        </div>
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={() => openCreateFolderDialog(path)}>
            <FolderPlus /> {path ? "Subfolder baru" : "Folder baru"}
          </Button>
          <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground">
            <Upload className="size-4" /> Unggah
            <input
              type="file"
              multiple
              className="sr-only"
              onChange={(e) => {
                void upload(e.target.files);
                e.currentTarget.value = "";
              }}
            />
          </label>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-muted/30 px-3 py-2 text-sm">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            className={`font-semibold ${path ? "text-primary hover:underline" : "text-foreground"}`}
            onClick={() => openFolder("")}
          >
            Penyimpanan saya
          </button>
          {crumbs.map((crumb, index) => {
            const isLast = index === crumbs.length - 1;
            return (
              <span key={`${crumb}-${index}`} className="flex items-center gap-1.5">
                <ChevronRight className="size-3.5 text-muted-foreground" />
                <button
                  type="button"
                  className={
                    isLast
                      ? "font-semibold text-foreground"
                      : "font-medium text-primary hover:underline"
                  }
                  onClick={() => openFolder(crumbs.slice(0, index + 1).join("/"))}
                >
                  {crumb}
                </button>
              </span>
            );
          })}
        </div>
        {path && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-7 gap-1 px-2 text-xs"
            onClick={() => openFolder(crumbs.slice(0, -1).join("/"))}
          >
            <ArrowLeft className="size-3.5" /> Kembali
          </Button>
        )}
      </div>

      {path && (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <FolderOpen className="size-4 text-campus-gold" />
          <span>
            Anda sedang berada di dalam folder{" "}
            <strong className="text-foreground">{currentFolderName}</strong>. Folder atau berkas
            yang dibuat/diunggah akan tersimpan di dalam folder ini.
          </span>
        </div>
      )}

      <div className="relative max-w-sm">
        <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari dalam folder ini"
          className="pl-9"
        />
      </div>

      {errorMessage && (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {errorMessage}
        </p>
      )}
      {notice && !errorMessage && (
        <p role="status" className="text-sm text-muted-foreground">
          {notice}
        </p>
      )}

      <div className="overflow-hidden rounded-2xl border bg-card divide-y">
        {busy && <p className="p-3 text-sm text-muted-foreground">Memproses…</p>}
        {foldersShown.map((entry) => (
          <div
            key={entry.name}
            className="flex items-center gap-3 p-3 transition-colors hover:bg-muted/30"
          >
            <button
              type="button"
              className="flex min-w-0 flex-1 items-center gap-3 text-left"
              onClick={() => openFolder(join(path, entry.name))}
            >
              <Folder className="size-5 shrink-0 text-campus-gold" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{entry.name}</span>
                <span className="block text-xs text-muted-foreground">
                  Folder • Klik untuk masuk
                </span>
              </span>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
            </button>
            <ActionMenu
              label={entry.name}
              items={[
                {
                  label: "Buka",
                  icon: FolderOpen,
                  onSelect: () => openFolder(join(path, entry.name)),
                },
                {
                  label: "Buat subfolder",
                  icon: FolderPlus,
                  onSelect: () => openCreateFolderDialog(join(path, entry.name)),
                },
                { label: "Rename", icon: Pencil, onSelect: () => void rename(entry, true) },
                { label: "Pindahkan", icon: ArrowLeft, onSelect: () => void move(entry, true) },
                {
                  label: "Hapus folder & isi",
                  icon: Trash2,
                  destructive: true,
                  onSelect: () => void remove(entry, true),
                },
              ]}
            />
          </div>
        ))}
        {filesShown.map((entry) => (
          <div key={entry.name} className="flex items-center gap-3 p-3">
            <File className="size-5 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1 truncate text-sm">{entry.name}</span>
            <span className="hidden text-xs text-muted-foreground sm:block">
              {entry.metadata?.size ? `${(entry.metadata.size / 1048576).toFixed(2)} MB` : ""}
            </span>
            <ActionMenu
              label={entry.name}
              items={[
                { label: "Unduh", icon: Download, onSelect: () => void download(entry) },
                { label: "Rename", icon: Pencil, onSelect: () => void rename(entry, false) },
                { label: "Pindahkan", icon: ArrowLeft, onSelect: () => void move(entry, false) },
                {
                  label: "Hapus",
                  icon: Trash2,
                  destructive: true,
                  onSelect: () => void remove(entry, false),
                },
              ]}
            />
          </div>
        ))}
        {!busy && foldersShown.length === 0 && filesShown.length === 0 && (
          <p className="p-8 text-center text-sm text-muted-foreground">
            {path ? `Folder "${currentFolderName}" masih kosong.` : "Folder ini masih kosong."}
          </p>
        )}
      </div>

      <p className="text-xs text-muted-foreground">
        Folder dan berkas hanya dapat diakses oleh akun pemilik. Maksimal 50 MB per berkas. Folder
        dapat dipindahkan atau dihapus bersama seluruh subfolder dan isinya.
      </p>

      <Dialog open={folderDialogOpen} onOpenChange={setFolderDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <form onSubmit={(e) => void submitCreateFolder(e)} className="space-y-4">
            <DialogHeader>
              <DialogTitle>
                {folderDialogBasePath
                  ? `Buat subfolder di "${dialogCrumbs[dialogCrumbs.length - 1]}"`
                  : "Buat folder baru"}
              </DialogTitle>
              <DialogDescription>
                Lokasi: Penyimpanan saya
                {dialogCrumbs.length > 0 ? ` / ${dialogCrumbs.join(" / ")}` : ""}. Gunakan tanda /
                jika ingin sekaligus membuat subfolder bertingkat.
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-1.5">
              <label htmlFor="new-folder-name-input" className="text-sm font-medium">
                Nama folder
              </label>
              <Input
                id="new-folder-name-input"
                autoFocus
                value={folderNameInput}
                onChange={(e) => setFolderNameInput(e.target.value)}
                placeholder="Contoh: Dokumen Akademik"
                maxLength={200}
              />
            </div>
            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => setFolderDialogOpen(false)}
              >
                Batal
              </Button>
              <Button type="submit" disabled={busy || !folderNameInput.trim()}>
                {busy ? "Menyimpan…" : "Buat folder"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  );
}
