import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  listMock,
  uploadMock,
  moveMock,
  removeMock,
  promptInputMock,
  confirmActionMock,
  downloadPrivateFileMock,
} = vi.hoisted(() => ({
  listMock: vi.fn(),
  uploadMock: vi.fn(),
  moveMock: vi.fn(),
  removeMock: vi.fn(),
  promptInputMock: vi.fn(),
  confirmActionMock: vi.fn(),
  downloadPrivateFileMock: vi.fn(),
}));

vi.mock("@tanstack/react-start", () => ({
  useServerFn: () => downloadPrivateFileMock,
}));

vi.mock("@/lib/private-files.functions", () => ({
  downloadPrivateFile: Symbol("downloadPrivateFile"),
}));

vi.mock("@/components/confirm-dialog", () => ({
  promptInput: (...args: unknown[]) => promptInputMock(...args),
  confirmAction: (...args: unknown[]) => confirmActionMock(...args),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    storage: {
      from: () => ({
        list: (...args: unknown[]) => listMock(...args),
        upload: (...args: unknown[]) => uploadMock(...args),
        move: (...args: unknown[]) => moveMock(...args),
        remove: (...args: unknown[]) => removeMock(...args),
      }),
    },
  },
}));

import { FileManager } from "./file-manager";

describe("FileManager untuk folder utama, subfolder, dan sub-subfolder di Berkas", () => {
  const storageTree = new Map<string, Array<{ name: string; id: string | null }>>();

  beforeEach(() => {
    storageTree.clear();
    listMock.mockReset().mockImplementation(async (prefix: string) => ({
      data: storageTree.get(prefix) ?? [],
      error: null,
    }));
    uploadMock.mockReset().mockImplementation(async (objectPath: string) => {
      const parts = objectPath.split("/");
      const markerName = parts.pop();
      const folderPath = parts.join("/");
      const folderName = parts.pop();
      const parentPath = parts.join("/");
      if (folderName && parentPath) {
        const existing = storageTree.get(parentPath) ?? [];
        if (!existing.some((item) => item.name === folderName)) {
          storageTree.set(parentPath, [...existing, { name: folderName, id: null }]);
        }
      }
      if (markerName && folderPath) {
        const children = storageTree.get(folderPath) ?? [];
        if (!children.some((item) => item.name === markerName)) {
          storageTree.set(folderPath, [...children, { name: markerName, id: `id-${objectPath}` }]);
        }
      }
      return { data: { path: objectPath }, error: null };
    });
    moveMock.mockReset().mockResolvedValue({ data: null, error: null });
    removeMock.mockReset().mockResolvedValue({ data: null, error: null });
    promptInputMock.mockReset();
    confirmActionMock.mockReset().mockResolvedValue(true);
    downloadPrivateFileMock.mockReset();
  });

  it("membuat folder utama dengan MIME text/plain dan otomatis menampilkannya meski pencarian aktif atau daftar tertinggal", async () => {
    // Simulate Supabase storage.list lagging right after upload
    listMock.mockResolvedValue({ data: [], error: null });
    promptInputMock.mockResolvedValueOnce("Dokumen Utama");

    render(<FileManager userId="user-1" />);
    await waitFor(() => expect(listMock).toHaveBeenCalledWith("user-1", expect.any(Object)));

    const searchInput = screen.getByPlaceholderText("Cari dalam folder ini");
    fireEvent.change(searchInput, { target: { value: "tidak-ada" } });

    fireEvent.click(screen.getByRole("button", { name: /Folder baru/i }));

    await waitFor(() =>
      expect(uploadMock).toHaveBeenCalledWith(
        "user-1/Dokumen Utama/.folder",
        expect.any(Blob),
        expect.objectContaining({ contentType: "text/plain", upsert: true }),
      ),
    );

    const uploadedBlob = uploadMock.mock.calls[0]?.[1] as Blob;
    expect(uploadedBlob.type).toBe("text/plain");

    expect(await screen.findByRole("button", { name: "Dokumen Utama" })).toBeTruthy();
    expect((searchInput as HTMLInputElement).value).toBe("");
  });

  it("menampilkan folder utama, subfolder, dan sub-subfolder bertingkat saat dibuat bertahap atau memakai path /", async () => {
    promptInputMock
      .mockResolvedValueOnce("Akademik")
      .mockResolvedValueOnce("2026")
      .mockResolvedValueOnce("SK Mengajar/Semester Ganjil");

    render(<FileManager userId="user-1" />);
    await waitFor(() => expect(listMock).toHaveBeenCalledWith("user-1", expect.any(Object)));

    // Create root folder "Akademik"
    fireEvent.click(screen.getByRole("button", { name: /Folder baru/i }));
    const rootFolderBtn = await screen.findByRole("button", { name: "Akademik" });

    // Open root folder and create subfolder "2026"
    fireEvent.click(rootFolderBtn);
    await waitFor(() =>
      expect(listMock).toHaveBeenCalledWith("user-1/Akademik", expect.any(Object)),
    );

    fireEvent.click(screen.getByRole("button", { name: /Folder baru/i }));
    const subFolderBtn = await screen.findByRole("button", { name: "2026" });

    // Open subfolder "2026" and create nested sub-subfolder "SK Mengajar/Semester Ganjil"
    fireEvent.click(subFolderBtn);
    await waitFor(() =>
      expect(listMock).toHaveBeenCalledWith("user-1/Akademik/2026", expect.any(Object)),
    );

    fireEvent.click(screen.getByRole("button", { name: /Folder baru/i }));
    const subSubFolderBtn = await screen.findByRole("button", { name: "SK Mengajar" });

    // Navigate into "SK Mengajar" and verify "Semester Ganjil" automatically appears
    fireEvent.click(subSubFolderBtn);
    expect(await screen.findByRole("button", { name: "Semester Ganjil" })).toBeTruthy();

    // Navigate back to "Penyimpanan saya" and verify "Akademik" remains visible
    fireEvent.click(screen.getByRole("button", { name: "Penyimpanan saya" }));
    expect(await screen.findByRole("button", { name: "Akademik" })).toBeTruthy();
  });
});
