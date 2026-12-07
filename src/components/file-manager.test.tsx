import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  listPortalFilesMock,
  createPortalFolderMock,
  uploadPortalFileMock,
  renamePortalEntryMock,
  movePortalEntryMock,
  deletePortalEntryMock,
  promptInputMock,
  confirmActionMock,
  downloadPrivateFileMock,
  serverFnTokens,
} = vi.hoisted(() => {
  const tokens = {
    downloadPrivateFile: Symbol("downloadPrivateFile"),
    listPortalFiles: Symbol("listPortalFiles"),
    createPortalFolder: Symbol("createPortalFolder"),
    uploadPortalFile: Symbol("uploadPortalFile"),
    renamePortalEntry: Symbol("renamePortalEntry"),
    movePortalEntry: Symbol("movePortalEntry"),
    deletePortalEntry: Symbol("deletePortalEntry"),
  };
  return {
    serverFnTokens: tokens,
    listPortalFilesMock: vi.fn(),
    createPortalFolderMock: vi.fn(),
    uploadPortalFileMock: vi.fn(),
    renamePortalEntryMock: vi.fn(),
    movePortalEntryMock: vi.fn(),
    deletePortalEntryMock: vi.fn(),
    promptInputMock: vi.fn(),
    confirmActionMock: vi.fn(),
    downloadPrivateFileMock: vi.fn(),
  };
});

vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) => {
    if (fn === serverFnTokens.listPortalFiles) return listPortalFilesMock;
    if (fn === serverFnTokens.createPortalFolder) return createPortalFolderMock;
    if (fn === serverFnTokens.uploadPortalFile) return uploadPortalFileMock;
    if (fn === serverFnTokens.renamePortalEntry) return renamePortalEntryMock;
    if (fn === serverFnTokens.movePortalEntry) return movePortalEntryMock;
    if (fn === serverFnTokens.deletePortalEntry) return deletePortalEntryMock;
    return downloadPrivateFileMock;
  },
}));

vi.mock("@/lib/private-files.functions", () => ({
  downloadPrivateFile: serverFnTokens.downloadPrivateFile,
}));

vi.mock("@/lib/portal-files.functions", () => ({
  listPortalFiles: serverFnTokens.listPortalFiles,
  createPortalFolder: serverFnTokens.createPortalFolder,
  uploadPortalFile: serverFnTokens.uploadPortalFile,
  renamePortalEntry: serverFnTokens.renamePortalEntry,
  movePortalEntry: serverFnTokens.movePortalEntry,
  deletePortalEntry: serverFnTokens.deletePortalEntry,
}));

vi.mock("@/components/confirm-dialog", () => ({
  promptInput: (...args: unknown[]) => promptInputMock(...args),
  confirmAction: (...args: unknown[]) => confirmActionMock(...args),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    storage: {
      from: () => ({
        upload: vi.fn(async () => ({ data: null, error: null })),
      }),
    },
  },
}));

import { FileManager } from "./file-manager";

type DirEntry = {
  name: string;
  id: string | null;
  updated_at?: string;
  metadata?: { size?: number } | null;
};

describe("FileManager untuk folder utama, subfolder, dan sub-subfolder di Berkas", () => {
  const folderTree = new Map<string, DirEntry[]>();
  const fileTree = new Map<string, DirEntry[]>();

  function getDir(dirPath: string) {
    return {
      folders: [...(folderTree.get(dirPath) ?? [])],
      files: [...(fileTree.get(dirPath) ?? [])],
    };
  }

  beforeEach(() => {
    localStorage.clear();
    folderTree.clear();
    fileTree.clear();

    listPortalFilesMock
      .mockReset()
      .mockImplementation(async ({ data }: { data: { path: string } }) => {
        return getDir(data.path);
      });

    createPortalFolderMock
      .mockReset()
      .mockImplementation(async ({ data }: { data: { path: string; name: string } }) => {
        const segments = data.name
          .split(/[\\/]+/)
          .map((s) => s.trim())
          .filter(Boolean);
        let parent = data.path;
        for (const seg of segments) {
          const existing = folderTree.get(parent) ?? [];
          if (!existing.some((item) => item.name === seg)) {
            folderTree.set(parent, [...existing, { name: seg, id: null }]);
          }
          parent = parent ? `${parent}/${seg}` : seg;
        }
        return {
          createdSegments: segments,
          ...getDir(data.path),
        };
      });

    uploadPortalFileMock
      .mockReset()
      .mockImplementation(
        async ({ data }: { data: { path: string; fileName: string; base64: string } }) => {
          const existing = fileTree.get(data.path) ?? [];
          fileTree.set(data.path, [
            ...existing,
            {
              name: data.fileName,
              id: `file-${data.path}-${data.fileName}`,
              metadata: { size: data.base64.length },
            },
          ]);
          return getDir(data.path);
        },
      );

    renamePortalEntryMock.mockReset().mockResolvedValue({ folders: [], files: [] });
    movePortalEntryMock.mockReset().mockResolvedValue({ folders: [], files: [] });
    deletePortalEntryMock.mockReset().mockResolvedValue({ folders: [], files: [] });
    promptInputMock.mockReset();
    confirmActionMock.mockReset().mockResolvedValue(true);
    downloadPrivateFileMock.mockReset();
  });

  async function submitNewFolder(name: string) {
    const input = await screen.findByLabelText("Nama folder");
    fireEvent.change(input, { target: { value: name } });
    fireEvent.click(screen.getByRole("button", { name: "Buat folder" }));
  }

  function findFolderButton(name: string) {
    return screen.findByRole("button", {
      name: new RegExp(`^${name}\\s*Folder • Klik untuk masuk$`, "i"),
    });
  }

  it("membuat beberapa folder utama berturut-turut dan otomatis menampilkannya meski pencarian aktif atau listing tertinggal", async () => {
    listPortalFilesMock.mockResolvedValue({ folders: [], files: [] });

    render(<FileManager userId="user-1" />);
    await waitFor(() => expect(listPortalFilesMock).toHaveBeenCalledWith({ data: { path: "" } }));

    const searchInput = screen.getByPlaceholderText("Cari dalam folder ini");
    fireEvent.change(searchInput, { target: { value: "tidak-ada" } });

    fireEvent.click(screen.getByRole("button", { name: /Folder baru/i }));
    await submitNewFolder("Folder 1");

    await waitFor(() =>
      expect(createPortalFolderMock).toHaveBeenCalledWith({
        data: { path: "", name: "Folder 1" },
      }),
    );

    expect(await findFolderButton("Folder 1")).toBeTruthy();
    expect((searchInput as HTMLInputElement).value).toBe("");

    fireEvent.click(screen.getByRole("button", { name: /Folder baru/i }));
    await submitNewFolder("Folder 2");

    expect(await findFolderButton("Folder 1")).toBeTruthy();
    expect(await findFolderButton("Folder 2")).toBeTruthy();
  });

  it("memasuki folder saat diklik lalu membuat subfolder, sub-subfolder, dan kembali ke folder induk", async () => {
    render(<FileManager userId="user-1" />);
    await waitFor(() => expect(listPortalFilesMock).toHaveBeenCalledWith({ data: { path: "" } }));

    // Buat folder utama "Akademik"
    fireEvent.click(screen.getByRole("button", { name: /Folder baru/i }));
    await submitNewFolder("Akademik");
    const rootFolderBtn = await findFolderButton("Akademik");

    // Klik folder untuk masuk ke dalam "Akademik"
    fireEvent.click(rootFolderBtn);
    await waitFor(() =>
      expect(listPortalFilesMock).toHaveBeenCalledWith({ data: { path: "Akademik" } }),
    );
    expect(await screen.findByText(/Anda sedang berada di dalam folder/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Subfolder baru/i })).toBeTruthy();

    // Buat subfolder "2026" di dalam "Akademik"
    fireEvent.click(screen.getByRole("button", { name: /Subfolder baru/i }));
    await submitNewFolder("2026");
    const subFolderBtn = await findFolderButton("2026");

    // Klik "2026" untuk masuk ke dalamnya dan buat sub-subfolder bertingkat
    fireEvent.click(subFolderBtn);
    await waitFor(() =>
      expect(listPortalFilesMock).toHaveBeenCalledWith({ data: { path: "Akademik/2026" } }),
    );

    fireEvent.click(screen.getByRole("button", { name: /Subfolder baru/i }));
    await submitNewFolder("SK Mengajar/Semester Ganjil");
    const subSubFolderBtn = await findFolderButton("SK Mengajar");

    // Masuk ke "SK Mengajar" dan pastikan "Semester Ganjil" langsung terlihat
    fireEvent.click(subSubFolderBtn);
    expect(await findFolderButton("Semester Ganjil")).toBeTruthy();

    // Kembali satu tingkat dengan tombol "Kembali"
    fireEvent.click(screen.getByRole("button", { name: /Kembali/i }));
    expect(await findFolderButton("SK Mengajar")).toBeTruthy();

    // Kembali ke root via breadcrumb "Penyimpanan saya"
    fireEvent.click(screen.getByRole("button", { name: "Penyimpanan saya" }));
    expect(await findFolderButton("Akademik")).toBeTruthy();
  });

  it("dapat mengunggah berkas di dalam subfolder yang sedang dibuka", async () => {
    render(<FileManager userId="user-1" />);
    await waitFor(() => expect(listPortalFilesMock).toHaveBeenCalledWith({ data: { path: "" } }));

    fireEvent.click(screen.getByRole("button", { name: /Folder baru/i }));
    await submitNewFolder("Arsip");
    fireEvent.click(await findFolderButton("Arsip"));

    await waitFor(() =>
      expect(listPortalFilesMock).toHaveBeenCalledWith({ data: { path: "Arsip" } }),
    );

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    const sampleFile = new File(["isi dokumen"], "surat-tugas.pdf", {
      type: "application/pdf",
    });
    Object.defineProperty(sampleFile, "arrayBuffer", {
      value: async () => new TextEncoder().encode("isi dokumen").buffer,
    });

    fireEvent.change(fileInput, { target: { files: [sampleFile] } });

    await waitFor(() =>
      expect(uploadPortalFileMock).toHaveBeenCalledWith({
        data: expect.objectContaining({
          path: "Arsip",
          fileName: "surat-tugas.pdf",
          contentType: "application/pdf",
        }),
      }),
    );

    expect(await screen.findByText("surat-tugas.pdf")).toBeTruthy();
  });

  it("menyediakan navigasi kembali ke folder atau tempat sebelumnya serta maju dan naik ke folder induk", async () => {
    render(<FileManager userId="user-1" />);
    await waitFor(() => expect(listPortalFilesMock).toHaveBeenCalledWith({ data: { path: "" } }));

    const backButton = screen.getByRole("button", { name: /Kembali ke lokasi sebelumnya/i });
    expect((backButton as HTMLButtonElement).disabled).toBe(true);

    // Buat dan masuk ke folder Akademik -> 2026
    fireEvent.click(screen.getByRole("button", { name: /Folder baru/i }));
    await submitNewFolder("Akademik");
    fireEvent.click(await findFolderButton("Akademik"));
    await waitFor(() =>
      expect(listPortalFilesMock).toHaveBeenCalledWith({ data: { path: "Akademik" } }),
    );

    fireEvent.click(screen.getByRole("button", { name: /Subfolder baru/i }));
    await submitNewFolder("2026");
    fireEvent.click(await findFolderButton("2026"));
    await waitFor(() =>
      expect(listPortalFilesMock).toHaveBeenCalledWith({ data: { path: "Akademik/2026" } }),
    );

    // Lompat ke root lewat breadcrumb, lalu klik Kembali harus balik ke tempat sebelumnya (Akademik/2026)
    fireEvent.click(screen.getByRole("button", { name: "Penyimpanan saya" }));
    await waitFor(() =>
      expect(listPortalFilesMock).toHaveBeenLastCalledWith({ data: { path: "" } }),
    );
    expect((backButton as HTMLButtonElement).disabled).toBe(false);

    fireEvent.click(backButton);
    await waitFor(() =>
      expect(listPortalFilesMock).toHaveBeenLastCalledWith({ data: { path: "Akademik/2026" } }),
    );

    // Klik Maju kembali ke Penyimpanan saya, lalu Kembali ke Akademik/2026, lalu naik ke Folder induk
    fireEvent.click(screen.getByRole("button", { name: /Maju ke lokasi berikutnya/i }));
    await waitFor(() =>
      expect(listPortalFilesMock).toHaveBeenLastCalledWith({ data: { path: "" } }),
    );

    fireEvent.click(backButton);
    await waitFor(() =>
      expect(listPortalFilesMock).toHaveBeenLastCalledWith({ data: { path: "Akademik/2026" } }),
    );

    fireEvent.click(screen.getByRole("button", { name: /Naik ke folder induk/i }));
    await waitFor(() =>
      expect(listPortalFilesMock).toHaveBeenLastCalledWith({ data: { path: "Akademik" } }),
    );
  });

  it("mendukung 5 mode tampilan: Folder Sedang, Grid, List, Tiles, dan Detail serta tetap bisa membuka folder", async () => {
    folderTree.set("", [{ name: "Dokumen", id: null }]);
    fileTree.set("", [
      {
        name: "pedoman.pdf",
        id: "file-1",
        updated_at: "2026-12-06T09:00:00Z",
        metadata: { size: 2097152 },
      },
    ]);

    render(<FileManager userId="user-1" />);
    await waitFor(() => expect(listPortalFilesMock).toHaveBeenCalledWith({ data: { path: "" } }));

    const viewContainer = () => document.querySelector("[data-view-mode]") as HTMLElement;
    expect(viewContainer().getAttribute("data-view-mode")).toBe("medium");

    const modeChecks: Array<{ label: string; id: string }> = [
      { label: "Folder Sedang", id: "medium" },
      { label: "Grid", id: "grid" },
      { label: "List", id: "list" },
      { label: "Tiles", id: "tiles" },
      { label: "Detail", id: "detail" },
    ];

    for (const mode of modeChecks) {
      const btn = screen.getByRole("button", { name: mode.label });
      fireEvent.click(btn);
      expect(btn.getAttribute("aria-pressed")).toBe("true");
      expect(viewContainer().getAttribute("data-view-mode")).toBe(mode.id);
      expect(screen.getByText("Dokumen")).toBeTruthy();
      expect(screen.getByText("pedoman.pdf")).toBeTruthy();
    }

    // Di mode Detail, header kolom tabel tampil dan klik folder langsung membuka folder tersebut
    expect(screen.getByRole("columnheader", { name: "Nama" })).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "Jenis" })).toBeTruthy();
    expect(screen.getByRole("columnheader", { name: "Ukuran" })).toBeTruthy();

    fireEvent.click(await findFolderButton("Dokumen"));
    await waitFor(() =>
      expect(listPortalFilesMock).toHaveBeenLastCalledWith({ data: { path: "Dokumen" } }),
    );
    expect(await screen.findByText(/Anda sedang berada di dalam folder/i)).toBeTruthy();
  });
});
