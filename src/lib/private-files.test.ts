import { Blob as NodeBlob } from "node:buffer";
import { beforeEach, describe, expect, it, vi } from "vitest";

type MockPrivateFileHandler = (args: unknown) => Promise<{ base64: string }>;
const test = vi.hoisted(() => ({
  handler: undefined as undefined | MockPrivateFileHandler,
  validator: undefined as undefined | ((input: unknown) => unknown),
}));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder = {
      middleware: () => builder,
      inputValidator: (validator: (input: unknown) => unknown) => {
        test.validator = validator;
        return builder;
      },
      handler: (handler: MockPrivateFileHandler) => {
        test.handler = handler;
        return handler;
      },
    };
    return builder;
  },
}));
vi.mock("./auth-mfa-middleware", () => ({ requireAuth: {} }));
import "./private-files.functions";

let allowed = true;
const userId = "00000000-0000-4000-8000-000000000001";
const download = vi.fn(async () =>
  allowed
    ? { data: new NodeBlob(["document"]) as unknown as Blob, error: null }
    : { data: null, error: new Error("denied") },
);
const getUser = vi.fn(async () => ({ data: { user: { id: userId } }, error: null }));
const args = {
  data: { bucket: "service-files", path: `${userId}/doc.pdf` },
  context: { userId, supabase: { auth: { getUser }, storage: { from: () => ({ download }) } } },
};

beforeEach(() => {
  allowed = true;
  vi.clearAllMocks();
});
describe("Izin diperiksa kembali untuk setiap unduhan", () => {
  it("menolak permintaan berikutnya setelah kebijakan peran mencabut akses", async () => {
    const handler = test.handler;
    if (!handler) throw new Error("Missing handler");
    expect((await handler(args)).base64).toBe(btoa("document"));
    allowed = false;
    await expect(handler(args)).rejects.toThrow("akses ditolak");
    expect(download).toHaveBeenCalledTimes(2);
  });
  it("menolak akun yang telah dihapus sebelum membaca penyimpanan", async () => {
    const handler = test.handler;
    if (!handler) throw new Error("Missing handler");
    getUser.mockResolvedValueOnce({ data: { user: { id: "deleted" } }, error: null });
    await expect(handler(args)).rejects.toThrow("Akses ditolak");
    expect(download).not.toHaveBeenCalled();
  });
  it("menolak bucket tidak dikenal dan perpindahan folder", () => {
    const validate = test.validator;
    if (!validate) throw new Error("Missing validator");
    expect(() => validate({ bucket: "secrets", path: "file" })).toThrow();
    expect(() => validate({ bucket: "service-files", path: "../private" })).toThrow();
  });
});
