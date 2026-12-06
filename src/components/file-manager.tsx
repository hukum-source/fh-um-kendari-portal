import { useServerFn } from "@tanstack/react-start";
import { downloadPrivateFile } from "@/lib/private-files.functions";
import { payloadBlob } from "@/lib/file-payload";
import { deliverFile } from "@/lib/file-download";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Download,
  File,
  Folder,
  FolderPlus,
  Pencil,
  Search,
  Trash2,
  Upload,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ActionMenu } from "@/components/action-menu";
import { confirmAction, promptInput } from "@/components/confirm-dialog";
import { supabase } from "@/integrations/supabase/client";

type Entry = { name: string; id: string | null; metadata?: { size?: number } | null };
const bucket = "portal-files";
const marker = ".folder";
const join = (...parts: string[]) => parts.filter(Boolean).join("/");
const safeName = (value: string) =>
  value
    .trim()
    .replace(/[\\/]+/g, "-")
    .replace(/^\.+|\.+$/g, "")
    .slice(0, 100);

export function FileManager({ userId }: { userId: string }) {
  const getFile = useServerFn(downloadPrivateFile);
  const [path, setPath] = useState("");
  const [folders, setFolders] = useState<Entry[]>([]);
  const [files, setFiles] = useState<Entry[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const current = join(userId, path);
  const createdFoldersRef = useRef<Map<string, Set<string>>>(new Map());

  const recordCreatedFolders = useCallback((baseDir: string, segments: string[]) => {
    let accumulated = baseDir;
    for (const seg of segments) {
      const existing = createdFoldersRef.current.get(accumulated) ?? new Set<string>();
      existing.add(seg);
      createdFoldersRef.current.set(accumulated, existing);
      accumulated = join(accumulated, seg);
    }
  }, []);

  const refresh = useCallback(
    async (ensureFolderName?: string) => {
      setBusy(true);
      const { data, error } = await supabase.storage
        .from(bucket)
        .list(current, { limit: 1000, sortBy: { column: "name", order: "asc" } });
      if (error) {
        if (!ensureFolderName) {
          setNotice("Penyimpanan belum tersedia. Pastikan migrasi 0024 telah diterapkan.");
        }
      } else {
        const rows = (data ?? []).filter(
          (item) => item.name !== marker && item.name !== ".emptyFolderPlaceholder",
        ) as Entry[];
        const nextFolders = rows.filter((item) => !item.id);
        const recorded = createdFoldersRef.current.get(current);
        if (recorded) {
          for (const folderName of recorded) {
            if (!nextFolders.some((f) => f.name.toLowerCase() === folderName.toLowerCase())) {
              nextFolders.push({ name: folderName, id: null });
            }
          }
        }
        if (
          ensureFolderName &&
          !nextFolders.some((f) => f.name.toLowerCase() === ensureFolderName.toLowerCase())
        ) {
          nextFolders.push({ name: ensureFolderName, id: null });
        }
        nextFolders.sort((a, b) => a.name.localeCompare(b.name, "id-ID"));
        setFolders(nextFolders);
        setFiles(rows.filter((item) => Boolean(item.id)));
      }
      setBusy(false);
    },
    [current],
  );

  useEffect(() => {
    void refresh();
  }, [refresh]);

  function openFolder(nextPath: string) {
    setSearch("");
    setNotice("");
    setPath(nextPath);
  }

  async function uploadFolderPath(baseDir: string, segments: string[]) {
    let accumulated = baseDir;
    for (const seg of segments) {
      accumulated = join(accumulated, seg);
      const markerFile = new Blob(["folder"], { type: "text/plain" });
      const { error } = await supabase.storage
        .from(bucket)
        .upload(join(accumulated, marker), markerFile, {
          contentType: "text/plain",
          upsert: true,
        });
      if (error) return error;
    }
    return null;
  }

  async function createFolder() {
    const input = await promptInput("Buat folder baru", {
      description:
        "Masukkan nama folder pada lokasi saat ini. Gunakan tanda / jika ingin sekaligus membuat sub-folder (mis. Akademik/2026/SK).",
      placeholder: "Contoh: Dokumen Akademik",
    });
    if (input === null) return;
    const segments = input
      .split(/[\\/]+/)
      .map(safeName)
      .filter(Boolean);
    if (segments.length === 0) {
      setNotice("Nama folder tidak boleh kosong.");
      return;
    }
    const topName = segments[0]!;
    if (
      segments.length === 1 &&
      folders.some((folder) => folder.name.toLowerCase() === topName.toLowerCase())
    ) {
      setNotice("Folder dengan nama tersebut sudah ada di lokasi ini.");
      return;
    }
    setBusy(true);
    const error = await uploadFolderPath(current, segments);
    if (error) {
      setNotice("Folder belum dapat dibuat. Periksa nama folder atau izin penyimpanan.");
      setBusy(false);
      return;
    }
    recordCreatedFolders(current, segments);
    setSearch("");
    setFolders((prev) => {
      if (prev.some((folder) => folder.name.toLowerCase() === topName.toLowerCase())) return prev;
      return [...prev, { name: topName, id: null }].sort((a, b) =>
        a.name.localeCompare(b.name, "id-ID"),
      );
    });
    setNotice(`Folder "${segments.join("/")}" berhasil dibuat.`);
    await refresh(topName);
  }

  async function createSubfolder(parentEntry: Entry) {
    const input = await promptInput(`Buat subfolder di "${parentEntry.name}"`, {
      description: `Masukkan nama subfolder yang akan dibuat di dalam "${parentEntry.name}".`,
      placeholder: "Contoh: Subfolder Baru",
    });
    if (input === null) return;
    const segments = input
      .split(/[\\/]+/)
      .map(safeName)
      .filter(Boolean);
    if (segments.length === 0) {
      setNotice("Nama subfolder tidak boleh kosong.");
      return;
    }
    setBusy(true);
    const parentStoragePath = join(current, parentEntry.name);
    const error = await uploadFolderPath(parentStoragePath, segments);
    if (error) {
      setNotice("Subfolder belum dapat dibuat. Periksa nama folder atau izin penyimpanan.");
      setBusy(false);
      return;
    }
    recordCreatedFolders(parentStoragePath, segments);
    setSearch("");
    setNotice(`Subfolder "${segments.join("/")}" berhasil dibuat di dalam "${parentEntry.name}".`);
    setBusy(false);
    setPath(join(path, parentEntry.name));
  }

  async function moveTree(from: string, to: string) {
    const { data, error } = await supabase.storage.from(bucket).list(from, { limit: 1000 });
    if (error) throw error;
    for (const entry of data ?? []) {
      const source = join(from, entry.name);
      const target = join(to, entry.name);
      if (!entry.id) await moveTree(source, target);
      else {
        const { error: moveError } = await supabase.storage.from(bucket).move(source, target);
        if (moveError) throw moveError;
      }
    }
  }

  async function removeTree(prefix: string) {
    const { data, error } = await supabase.storage.from(bucket).list(prefix, { limit: 1000 });
    if (error) throw error;
    for (const entry of data ?? []) {
      const target = join(prefix, entry.name);
      if (!entry.id) await removeTree(target);
      else {
        const { error: removeError } = await supabase.storage.from(bucket).remove([target]);
        if (removeError) throw removeError;
      }
    }
    await supabase.storage.from(bucket).remove([join(prefix, marker)]);
  }

  function removeRecordedFolder(parentDir: string, folderName: string) {
    const existing = createdFoldersRef.current.get(parentDir);
    if (existing) existing.delete(folderName);
    const prefix = join(parentDir, folderName);
    for (const key of Array.from(createdFoldersRef.current.keys())) {
      if (key === prefix || key.startsWith(`${prefix}/`)) {
        createdFoldersRef.current.delete(key);
      }
    }
  }

  async function rename(entry: Entry, folder: boolean) {
    const input = await promptInput(`Ubah nama ${folder ? "folder" : "berkas"}`, {
      description: "Masukkan nama baru untuk item ini.",
      defaultValue: entry.name,
      placeholder: "Nama baru",
    });
    if (input === null) return;
    const name = safeName(input);
    if (!name || name === entry.name) return;
    try {
      const from = join(current, entry.name);
      const to = join(current, name);
      if (folder) {
        await moveTree(from, to);
        removeRecordedFolder(current, entry.name);
        recordCreatedFolders(current, [name]);
      } else {
        const { error } = await supabase.storage.from(bucket).move(from, to);
        if (error) throw error;
      }
      setNotice("Nama berhasil diubah.");
      await refresh(folder ? name : undefined);
    } catch {
      setNotice("Nama belum dapat diubah.");
    }
  }

  async function move(entry: Entry, folder: boolean) {
    const destination = await promptInput("Pindahkan item", {
      description:
        "Masukkan path folder tujuan relatif dari penyimpanan Anda. Kosongkan untuk memindahkan ke folder utama.",
      defaultValue: path,
      placeholder: "Contoh: Dokumen/Kuliah",
    });
    if (destination === null) return;
    const parts = destination.split("/").map(safeName).filter(Boolean);
    const targetFolder = join(userId, ...parts);
    const from = join(current, entry.name);
    const to = join(targetFolder, entry.name);
    if (to === from || to.startsWith(from + "/")) {
      setNotice("Folder tidak dapat dipindahkan ke dalam dirinya sendiri.");
      return;
    }
    try {
      if (folder) {
        await moveTree(from, to);
        removeRecordedFolder(current, entry.name);
        recordCreatedFolders(targetFolder, [entry.name]);
      } else {
        const { error } = await supabase.storage.from(bucket).move(from, to);
        if (error) throw error;
      }
      setNotice("Item berhasil dipindahkan.");
      await refresh();
    } catch {
      setNotice("Pemindahan gagal. Pastikan folder tujuan sudah tersedia.");
    }
  }

  async function remove(entry: Entry, folder: boolean) {
    if (
      !(await confirmAction(
        `Hapus ${folder ? "folder beserta seluruh isinya" : "berkas"} "${entry.name}"?`,
        { description: "Penghapusan bersifat permanen." },
      ))
    )
      return;
    try {
      const target = join(current, entry.name);
      if (folder) {
        await removeTree(target);
        removeRecordedFolder(current, entry.name);
      } else {
        const { error } = await supabase.storage.from(bucket).remove([target]);
        if (error) throw error;
      }
      setNotice("Item berhasil dihapus.");
      await refresh();
    } catch {
      setNotice("Item belum dapat dihapus.");
    }
  }

  async function upload(list: FileList | null) {
    if (!list?.length) return;
    setBusy(true);
    for (const file of Array.from(list)) {
      if (file.size > 50 * 1024 * 1024) {
        setNotice("Ukuran maksimal setiap berkas adalah 50 MB.");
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
      const { error } = await supabase.storage
        .from(bucket)
        .upload(join(current, safeName(file.name)), file, {
          contentType: inferredType,
        });
      if (error) {
        setNotice(`Gagal mengunggah ${file.name}. Periksa nama berkas atau kapasitas penyimpanan.`);
        setBusy(false);
        return;
      }
    }
    setNotice("Berkas berhasil diunggah.");
    await refresh();
    setBusy(false);
  }

  async function download(entry: Entry) {
    try {
      const data = await getFile({ data: { bucket, path: join(current, entry.name) } });
      await deliverFile(payloadBlob(data), entry.name);
    } catch {
      setNotice("Berkas tidak tersedia atau akses ditolak.");
    }
  }

  const foldersShown = folders.filter((item) =>
    item.name.toLowerCase().includes(search.toLowerCase()),
  );
  const filesShown = files.filter((item) => item.name.toLowerCase().includes(search.toLowerCase()));
  const crumbs = path ? path.split("/") : [];

  return (
    <section className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">Penyimpanan Berkas</h2>
          <p className="text-sm text-muted-foreground">
            Folder bertingkat dan pengelolaan berkas pribadi. Maksimal 50 MB per berkas.
          </p>
        </div>
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={() => void createFolder()}>
            <FolderPlus /> Folder baru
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
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <button type="button" className="font-semibold text-primary" onClick={() => openFolder("")}>
          Penyimpanan saya
        </button>
        {crumbs.map((crumb, index) => (
          <span key={index} className="text-muted-foreground">
            /{" "}
            <button
              type="button"
              className="text-primary"
              onClick={() => openFolder(crumbs.slice(0, index + 1).join("/"))}
            >
              {crumb}
            </button>
          </span>
        ))}
      </div>
      <div className="relative max-w-sm">
        <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari dalam folder ini"
          className="pl-9"
        />
      </div>
      {notice && (
        <p role="status" className="text-sm text-muted-foreground">
          {notice}
        </p>
      )}
      <div className="overflow-hidden rounded-2xl border bg-card divide-y">
        {busy && <p className="p-3 text-sm text-muted-foreground">Memproses…</p>}
        {foldersShown.map((entry) => (
          <div key={entry.name} className="flex items-center gap-3 p-3">
            <Folder className="size-5 text-campus-gold" />
            <button
              type="button"
              className="min-w-0 flex-1 truncate text-left text-sm font-medium"
              onClick={() => openFolder(join(path, entry.name))}
            >
              {entry.name}
            </button>
            <ActionMenu
              label={entry.name}
              items={[
                {
                  label: "Buka",
                  icon: Folder,
                  onSelect: () => openFolder(join(path, entry.name)),
                },
                {
                  label: "Buat subfolder",
                  icon: FolderPlus,
                  onSelect: () => void createSubfolder(entry),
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
            <File className="size-5 text-muted-foreground" />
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
          <p className="p-8 text-center text-sm text-muted-foreground">Folder ini masih kosong.</p>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        Folder dan berkas hanya dapat diakses oleh akun pemilik. Folder dapat dipindahkan atau
        dihapus bersama seluruh subfolder dan isinya.
      </p>
    </section>
  );
}
