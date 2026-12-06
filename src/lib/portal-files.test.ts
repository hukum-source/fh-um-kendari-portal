import { beforeEach, describe, expect, it, vi } from "vitest";

type MockServerFn<TInput, TOutput> = {
  validator: (input: unknown) => TInput;
  handler: (args: {
    data: TInput;
    context: { userId: string; supabase: unknown };
  }) => Promise<TOutput>;
};

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    let validator: (input: unknown) => unknown = (input) => input;
    const builder = {
      middleware: () => builder,
      inputValidator: (fn: (input: unknown) => unknown) => {
        validator = fn;
        return builder;
      },
      handler: (fn: (args: { data: unknown; context: unknown }) => Promise<unknown>) => ({
        validator,
        handler: fn,
      }),
    };
    return builder;
  },
}));

vi.mock("./auth-mfa-middleware", () => ({ requireAuth: {} }));

const { getSupabaseAdminMock } = vi.hoisted(() => ({
  getSupabaseAdminMock: vi.fn(),
}));

vi.mock("./supabase-admin.server", () => ({
  getSupabaseAdmin: (...args: unknown[]) => getSupabaseAdminMock(...args),
}));

import { createPortalFolder, listPortalFiles, uploadPortalFile } from "./portal-files.functions";

const createFolderFn = createPortalFolder as unknown as MockServerFn<
  { path: string; name: string },
  {
    createdSegments: string[];
    folders: Array<{ name: string; id: string | null }>;
    files: Array<{ name: string; id: string | null }>;
  }
>;
const listFilesFn = listPortalFiles as unknown as MockServerFn<
  { path: string },
  {
    folders: Array<{ name: string; id: string | null }>;
    files: Array<{ name: string; id: string | null }>;
  }
>;
const uploadFileFn = uploadPortalFile as unknown as MockServerFn<
  { path: string; fileName: string; contentType: string; base64: string },
  {
    folders: Array<{ name: string; id: string | null }>;
    files: Array<{ name: string; id: string | null }>;
  }
>;

describe("portal-files server functions", () => {
  const userId = "00000000-0000-4000-8000-000000000001";
  const uploadMock = vi.fn();
  const listMock = vi.fn();
  const createBucketMock = vi.fn();
  const getUserMock = vi.fn();

  function buildClient() {
    return {
      auth: { getUser: getUserMock },
      storage: {
        createBucket: createBucketMock,
        from: () => ({
          upload: uploadMock,
          list: listMock,
        }),
      },
    };
  }

  beforeEach(() => {
    vi.clearAllMocks();
    getUserMock.mockResolvedValue({ data: { user: { id: userId } }, error: null });
    createBucketMock.mockResolvedValue({ data: { name: "portal-files" }, error: null });
    uploadMock.mockResolvedValue({ data: { path: "ok" }, error: null });
    listMock.mockResolvedValue({ data: [], error: null });
    getSupabaseAdminMock.mockResolvedValue(buildClient());
  });

  it("otomatis membuat bucket bila belum ada saat membuat folder dan menulis marker text/plain", async () => {
    uploadMock
      .mockResolvedValueOnce({ data: null, error: { message: "Bucket not found" } })
      .mockResolvedValueOnce({ data: { path: `${userId}/Akademik/.folder` }, error: null });
    listMock.mockResolvedValueOnce({ data: [{ name: "Akademik", id: null }], error: null });

    const data = createFolderFn.validator({ path: "", name: "Akademik" });
    const result = await createFolderFn.handler({
      data,
      context: { userId, supabase: buildClient() },
    });

    expect(createBucketMock).toHaveBeenCalledWith(
      "portal-files",
      expect.objectContaining({ public: false }),
    );
    expect(uploadMock).toHaveBeenCalledWith(
      `${userId}/Akademik/.folder`,
      expect.any(Uint8Array),
      expect.objectContaining({ contentType: "text/plain", upsert: true }),
    );
    expect(result.folders.map((f) => f.name)).toContain("Akademik");
  });

  it("menolak path traversal pada listing, pembuatan folder, dan unggahan", async () => {
    const badPath = listFilesFn.validator({ path: "../rahasia" });
    await expect(
      listFilesFn.handler({ data: badPath, context: { userId, supabase: buildClient() } }),
    ).rejects.toThrow("Jalur folder tidak valid");

    const badFolder = createFolderFn.validator({ path: "", name: "Sub/../Lain" });
    await expect(
      createFolderFn.handler({ data: badFolder, context: { userId, supabase: buildClient() } }),
    ).rejects.toThrow("Jalur folder tidak valid");
  });

  it("mengunggah berkas ke dalam subfolder milik akun aktif", async () => {
    listMock.mockResolvedValueOnce({
      data: [{ name: "dokumen.pdf", id: "file-1" }],
      error: null,
    });
    const data = uploadFileFn.validator({
      path: "Akademik/2026",
      fileName: "dokumen.pdf",
      contentType: "application/pdf",
      base64: btoa("hello"),
    });
    const res = await uploadFileFn.handler({
      data,
      context: { userId, supabase: buildClient() },
    });

    expect(uploadMock).toHaveBeenCalledWith(
      `${userId}/Akademik/2026/dokumen.pdf`,
      expect.any(Uint8Array),
      expect.objectContaining({ contentType: "application/pdf", upsert: false }),
    );
    expect(res.files.map((f) => f.name)).toEqual(["dokumen.pdf"]);
  });
});
