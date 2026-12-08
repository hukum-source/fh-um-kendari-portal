import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Database } from "@/integrations/supabase/types";

const mocks = vi.hoisted(() => ({ settings: vi.fn(), admin: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder = { middleware: () => builder, inputValidator: () => builder, handler: (handler: unknown) => ({ handler }) };
    return builder;
  },
}));
vi.mock("./auth-mfa-middleware", () => ({ requireAuth: {} }));
vi.mock("./service-result.server", () => ({ readResultSettings: mocks.settings }));
vi.mock("@/integrations/supabase/client.server", () => ({ get supabaseAdmin() { return mocks.admin(); } }));
import { getServiceProcessingMode } from "./service-processing.functions";

const handler = (getServiceProcessingMode as unknown as { handler: (input: {
  data: string; context: { userId: string; supabase: SupabaseClient<Database> };
}) => Promise<{ automatic: boolean }> }).handler;
function client(role: string, templateExists = true) {
  return createClient<Database>("https://mode.example.invalid", "test-key", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: async (input, init) => {
      if (String(input).includes("/rpc/has_role")) {
        const args = JSON.parse(String(init?.body)) as { _role: string };
        return new Response(JSON.stringify(args._role === role));
      }
      return new Response(JSON.stringify(templateExists ? { id: "template-1" } : null));
    } },
  });
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.admin.mockReturnValue(client("student"));
  mocks.settings.mockResolvedValue({ template_id: "template-1", numbering_scheme_id: "scheme-1" });
});
function read(service = "validasi_jurnal", role = "student") {
  return handler({ data: service, context: { userId: "student-1", supabase: client(role) } });
}
describe("Informasi proses mengikuti penerbitan layanan", () => {
  it("template terpasang dan penomoran tersedia berarti hasil otomatis", async () => {
    expect(await read()).toEqual({ automatic: true });
  });
  it("tanpa template pengajuan diproses Admin", async () => {
    mocks.settings.mockResolvedValue({ template_id: null, numbering_scheme_id: "scheme-1" });
    expect(await read()).toEqual({ automatic: false });
  });
  it("template yang sudah dihapus tidak menjanjikan hasil otomatis", async () => {
    mocks.admin.mockReturnValue(client("student", false));
    expect(await read()).toEqual({ automatic: false });
  });
  it("tanpa penomoran mengikuti jalur Admin", async () => {
    mocks.settings.mockResolvedValue({ template_id: "template-1", numbering_scheme_id: null });
    expect(await read()).toEqual({ automatic: false });
  });
  it("layanan tambahan membaca pengaturan berdasarkan id, bukan slug", async () => {
    const key = "custom_cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    expect(await read(key)).toEqual({ automatic: true });
    expect(mocks.settings).toHaveBeenCalledWith(expect.anything(), key);
  });
  it("akun tanpa kewenangan tidak dapat membaca pengaturan privat", async () => {
    await expect(read("validasi_jurnal", "lecturer")).rejects.toThrow("Akses ditolak");
    expect(mocks.admin).not.toHaveBeenCalled();
  });
});