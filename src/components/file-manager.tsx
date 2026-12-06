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
  ArrowRight,
  ArrowUp,
  ChevronRight,
  Download,
  File,
  Folder,
  FolderOpen,
  FolderPlus,
  LayoutGrid,
  List,
  Pencil,
  Rows3,
  Search,
  TableProperties,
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
export type FileViewMode = "medium" | "grid" | "list" | "tiles" | "detail";

const VIEW_MODES: Array<{
  id: FileViewMode;
  label: string;
  icon: typeof Folder;
}> = [
  { id: "medium", label: "Folder Sedang", icon: Folder },
  { id: "grid", label: "Grid", icon: LayoutGrid },
  { id: "list", label: "List", icon: List },
  { id: "tiles", label: "Tiles", icon: Rows3 },
  { id: "detail", label: "Detail", icon: TableProperties },
];

const VIEW_STORAGE_KEY = "fh-file-manager-view";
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

function formatFileSize(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1048576) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / 1048576).toFixed(2)} MB`;
}

function getFileTypeLabel(name: string): string {
  const ext = name.includes(".") ? (name.split(".").pop()?.toUpperCase() ?? "") : "";
  if (!ext) return "Berkas";
  if (ext === "PDF") return "Dokumen PDF";
  if (ext === "DOC" || ext === "DOCX") return `Dokumen Word (${ext})`;
  if (ext === "XLS" || ext === "XLSX") return `Spreadsheet (${ext})`;
  if (ext === "PPT" || ext === "PPTX") return `Presentasi (${ext})`;
  if (ext === "PNG" || ext === "JPG" || ext === "JPEG" || ext === "WEBP") {
    return `Gambar ${ext}`;
  }
  return `Berkas ${ext}`;
}

function formatEntryDate(raw?: string | null): string {
  if (!raw) return "—";
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return "—";
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Makassar",
  }).format(parsed);
}

export function FileManager({ userId }: { userId: string }) {
  const getFile = useServerFn(downloadPrivateFile);
  const listFilesFn = useServerFn(listPortalFiles);
  const createFolderFn = useServerFn(createPortalFolder);
  const uploadFileFn = useServerFn(uploadPortalFile);
  const renameEntryFn = useServerFn(renamePortalEntry);
  const moveEntryFn = useServerFn(movePortalEntry);
  const deleteEntryFn = useServerFn(deletePortalEntry);

  const [history, setHistory] = useState<string[]>([""]);
  const [historyIndex, setHistoryIndex] = useState(0);
  const path = history[historyIndex] ?? "";

  const [viewMode, setViewMode] = useState<FileViewMode>("medium");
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

  useEffect(() => {
    try {
      const saved = localStorage.getItem(VIEW_STORAGE_KEY);
      if (
        saved === "medium" ||
        saved === "grid" ||
        saved === "list" ||
        saved === "tiles" ||
        saved === "detail"
      ) {
        setViewMode(saved);
      }
    } catch {
      /* optional */
    }
  }, []);

  function changeViewMode(nextMode: FileViewMode) {
    setViewMode(nextMode);
    try {
      localStorage.setItem(VIEW_STORAGE_KEY, nextMode);
    } catch {
      /* optional */
    }
  }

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
    if (nextPath === path) return;
    setSearch("");
    setNotice("");
    setErrorMessage("");
    setFolders([]);
    setFiles([]);
    const trimmed = history.slice(0, historyIndex + 1);
    setHistory([...trimmed, nextPath]);
    setHistoryIndex(trimmed.length);
  }

  function goBack() {
    if (historyIndex <= 0) return;
    setSearch("");
    setNotice("");
    setErrorMessage("");
    setFolders([]);
    setFiles([]);
    setHistoryIndex((idx) => Math.max(0, idx - 1));
  }

  function goForward() {
    if (historyIndex >= history.length - 1) return;
    setSearch("");
    setNotice("");
    setErrorMessage("");
    setFolders([]);
    setFiles([]);
    setHistoryIndex((idx) => Math.min(history.length - 1, idx + 1));
  }

  function goUp() {
    if (!path) return;
    const parent = path.split("/").slice(0, -1).join("/");
    openFolder(parent);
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
        const trimmed = history.slice(0, historyIndex + 1);
        setHistory([...trimmed, folderDialogBasePath]);
        setHistoryIndex(trimmed.length);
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

  function folderActionItems(entry: Entry) {
    return [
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
    ];
  }

  function fileActionItems(entry: Entry) {
    return [
      { label: "Unduh", icon: Download, onSelect: () => void download(entry) },
      { label: "Rename", icon: Pencil, onSelect: () => void rename(entry, false) },
      { label: "Pindahkan", icon: ArrowLeft, onSelect: () => void move(entry, false) },
      {
        label: "Hapus",
        icon: Trash2,
        destructive: true,
        onSelect: () => void remove(entry, false),
      },
    ];
  }

  const foldersShown = folders.filter((item) =>
    item.name.toLowerCase().includes(search.toLowerCase()),
  );
  const filesShown = files.filter((item) => item.name.toLowerCase().includes(search.toLowerCase()));
  const crumbs = path ? path.split("/") : [];
  const currentFolderName = crumbs[crumbs.length - 1] ?? "";
  const dialogCrumbs = folderDialogBasePath ? folderDialogBasePath.split("/") : [];
  const canGoBack = historyIndex > 0;
  const canGoForward = historyIndex < history.length - 1;
  const isEmpty = !busy && foldersShown.length === 0 && filesShown.length === 0;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">Penyimpanan Berkas</h2>
          <p className="text-sm text-muted-foreground">
            Klik folder untuk membukanya, gunakan tombol kembali ke tempat sebelumnya, dan pilih
            tampilan sesuai kebutuhan.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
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

      {/* Navigation bar: Back / Forward / Up + Breadcrumb */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-muted/30 px-3 py-2 text-sm">
        <div className="flex items-center gap-1 border-r pr-2">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={!canGoBack}
            onClick={goBack}
            aria-label="Kembali ke lokasi sebelumnya"
            title="Kembali ke folder/tempat sebelumnya"
            className="h-7 gap-1 px-2 text-xs"
          >
            <ArrowLeft className="size-3.5" /> Kembali
          </Button>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            disabled={!canGoForward}
            onClick={goForward}
            aria-label="Maju ke lokasi berikutnya"
            title="Maju ke lokasi berikutnya"
            className="size-7"
          >
            <ArrowRight className="size-3.5" />
          </Button>
          {path && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={goUp}
              aria-label="Naik ke folder induk"
              title="Naik satu tingkat ke folder induk"
              className="h-7 gap-1 px-2 text-xs"
            >
              <ArrowUp className="size-3.5" /> Folder induk
            </Button>
          )}
        </div>

        <nav
          aria-label="Lokasi folder"
          className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5"
        >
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
        </nav>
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

      {/* Search + 5 View Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative min-w-52 flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari dalam folder ini"
            className="pl-9"
          />
        </div>
        <div
          role="group"
          aria-label="Mode tampilan"
          className="flex flex-wrap items-center gap-1 rounded-xl border bg-muted/30 p-1"
        >
          {VIEW_MODES.map(({ id, label, icon: Icon }) => {
            const activeMode = viewMode === id;
            return (
              <button
                key={id}
                type="button"
                aria-pressed={activeMode}
                onClick={() => changeViewMode(id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  activeMode
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground hover:bg-background hover:text-foreground"
                }`}
              >
                <Icon className="size-3.5 shrink-0" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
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

      <div data-view-mode={viewMode} className="overflow-hidden rounded-2xl border bg-card">
        {busy && <p className="border-b p-3 text-sm text-muted-foreground">Memproses…</p>}

        {isEmpty && (
          <p className="p-8 text-center text-sm text-muted-foreground">
            {path ? `Folder "${currentFolderName}" masih kosong.` : "Folder ini masih kosong."}
          </p>
        )}

        {!isEmpty && viewMode === "medium" && (
          <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {foldersShown.map((entry) => (
              <div
                key={entry.name}
                className="group relative flex flex-col rounded-xl border bg-background p-3 transition-colors hover:border-primary/40 hover:bg-muted/30"
              >
                <div className="absolute right-1.5 top-1.5 z-10">
                  <ActionMenu label={entry.name} items={folderActionItems(entry)} />
                </div>
                <button
                  type="button"
                  onClick={() => openFolder(join(path, entry.name))}
                  className="flex flex-1 flex-col items-center pt-3 text-center"
                >
                  <Folder className="size-11 text-campus-gold transition-transform group-hover:scale-105" />
                  <span className="mt-2.5 line-clamp-2 w-full break-words text-sm font-medium">
                    {entry.name}
                  </span>
                  <span className="mt-1 text-[11px] text-muted-foreground">
                    Folder<span className="sr-only"> • Klik untuk masuk</span>
                  </span>
                </button>
              </div>
            ))}
            {filesShown.map((entry) => (
              <div
                key={entry.name}
                className="relative flex flex-col items-center rounded-xl border bg-background p-3 text-center"
              >
                <div className="absolute right-1.5 top-1.5">
                  <ActionMenu label={entry.name} items={fileActionItems(entry)} />
                </div>
                <div className="flex flex-1 flex-col items-center pt-3">
                  <File className="size-10 text-muted-foreground" />
                  <span className="mt-2.5 line-clamp-2 w-full break-words text-sm font-medium">
                    {entry.name}
                  </span>
                  <span className="mt-1 text-[11px] text-muted-foreground">
                    {formatFileSize(entry.metadata?.size)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}

        {!isEmpty && viewMode === "grid" && (
          <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            {foldersShown.map((entry) => (
              <div
                key={entry.name}
                className="group relative flex flex-col overflow-hidden rounded-2xl border bg-background transition-all hover:border-primary/40 hover:shadow-sm"
              >
                <div className="absolute right-2 top-2 z-10">
                  <ActionMenu label={entry.name} items={folderActionItems(entry)} />
                </div>
                <button
                  type="button"
                  onClick={() => openFolder(join(path, entry.name))}
                  className="flex flex-1 flex-col text-left"
                >
                  <div className="flex h-28 w-full items-center justify-center bg-campus-gold/10">
                    <Folder className="size-14 text-campus-gold transition-transform group-hover:scale-105" />
                  </div>
                  <div className="space-y-1 p-3.5">
                    <span className="block truncate text-sm font-semibold">{entry.name}</span>
                    <span className="block text-xs text-muted-foreground">
                      Folder • Klik untuk masuk
                    </span>
                  </div>
                </button>
              </div>
            ))}
            {filesShown.map((entry) => (
              <div
                key={entry.name}
                className="relative flex flex-col overflow-hidden rounded-2xl border bg-background"
              >
                <div className="absolute right-2 top-2 z-10">
                  <ActionMenu label={entry.name} items={fileActionItems(entry)} />
                </div>
                <div className="flex h-28 w-full items-center justify-center bg-muted/40">
                  <File className="size-12 text-muted-foreground" />
                </div>
                <div className="space-y-1 p-3.5">
                  <span className="block truncate text-sm font-semibold">{entry.name}</span>
                  <span className="block text-xs text-muted-foreground">
                    {getFileTypeLabel(entry.name)} · {formatFileSize(entry.metadata?.size)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}

        {!isEmpty && viewMode === "list" && (
          <div className="divide-y">
            {foldersShown.map((entry) => (
              <div
                key={entry.name}
                className="flex items-center gap-3 px-3 py-2 transition-colors hover:bg-muted/30"
              >
                <button
                  type="button"
                  className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                  onClick={() => openFolder(join(path, entry.name))}
                >
                  <Folder className="size-4 shrink-0 text-campus-gold" />
                  <span className="min-w-0 flex-1 truncate text-sm font-medium">{entry.name}</span>
                  <span className="hidden text-xs text-muted-foreground sm:inline">
                    Folder<span className="sr-only"> • Klik untuk masuk</span>
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                </button>
                <ActionMenu label={entry.name} items={folderActionItems(entry)} />
              </div>
            ))}
            {filesShown.map((entry) => (
              <div key={entry.name} className="flex items-center gap-3 px-3 py-2">
                <File className="size-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1 truncate text-sm">{entry.name}</span>
                <span className="hidden text-xs text-muted-foreground sm:block">
                  {formatFileSize(entry.metadata?.size)}
                </span>
                <ActionMenu label={entry.name} items={fileActionItems(entry)} />
              </div>
            ))}
          </div>
        )}

        {!isEmpty && viewMode === "tiles" && (
          <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 xl:grid-cols-3">
            {foldersShown.map((entry) => (
              <div
                key={entry.name}
                className="flex items-center gap-3 rounded-xl border bg-background p-3 transition-colors hover:border-primary/40 hover:bg-muted/30"
              >
                <button
                  type="button"
                  onClick={() => openFolder(join(path, entry.name))}
                  className="flex min-w-0 flex-1 items-center gap-3 text-left"
                >
                  <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-campus-gold/15">
                    <Folder className="size-7 text-campus-gold" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">{entry.name}</span>
                    <span className="block text-xs text-muted-foreground">
                      Folder • Klik untuk masuk
                    </span>
                  </span>
                </button>
                <ActionMenu label={entry.name} items={folderActionItems(entry)} />
              </div>
            ))}
            {filesShown.map((entry) => (
              <div
                key={entry.name}
                className="flex items-center gap-3 rounded-xl border bg-background p-3"
              >
                <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-muted">
                  <File className="size-6 text-muted-foreground" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{entry.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {getFileTypeLabel(entry.name)}
                  </span>
                  <span className="block text-[11px] text-muted-foreground">
                    {formatFileSize(entry.metadata?.size)}
                  </span>
                </span>
                <ActionMenu label={entry.name} items={fileActionItems(entry)} />
              </div>
            ))}
          </div>
        )}

        {!isEmpty && viewMode === "detail" && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-muted/40 text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Nama</th>
                  <th className="px-4 py-2.5 font-medium">Jenis</th>
                  <th className="px-4 py-2.5 font-medium">Ukuran</th>
                  <th className="hidden px-4 py-2.5 font-medium md:table-cell">Diubah</th>
                  <th className="px-4 py-2.5 text-right font-medium">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {foldersShown.map((entry) => (
                  <tr key={entry.name} className="transition-colors hover:bg-muted/30">
                    <td className="px-4 py-2.5">
                      <button
                        type="button"
                        onClick={() => openFolder(join(path, entry.name))}
                        className="flex w-full items-center gap-2.5 text-left font-medium hover:text-primary"
                      >
                        <Folder className="size-4 shrink-0 text-campus-gold" />
                        <span className="truncate">{entry.name}</span>
                        <span className="sr-only"> Folder • Klik untuk masuk</span>
                      </button>
                    </td>
                    <td className="px-4 py-2.5 text-xs text-muted-foreground">Folder</td>
                    <td className="px-4 py-2.5 text-xs text-muted-foreground">—</td>
                    <td className="hidden px-4 py-2.5 text-xs text-muted-foreground md:table-cell">
                      {formatEntryDate(entry.updated_at ?? entry.created_at)}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <ActionMenu label={entry.name} items={folderActionItems(entry)} />
                    </td>
                  </tr>
                ))}
                {filesShown.map((entry) => (
                  <tr key={entry.name} className="hover:bg-muted/20">
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2.5">
                        <File className="size-4 shrink-0 text-muted-foreground" />
                        <span className="truncate">{entry.name}</span>
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-xs text-muted-foreground">
                      {getFileTypeLabel(entry.name)}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-muted-foreground">
                      {formatFileSize(entry.metadata?.size)}
                    </td>
                    <td className="hidden px-4 py-2.5 text-xs text-muted-foreground md:table-cell">
                      {formatEntryDate(entry.updated_at ?? entry.created_at)}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <ActionMenu label={entry.name} items={fileActionItems(entry)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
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
