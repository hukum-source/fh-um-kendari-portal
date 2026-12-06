import { describe, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ rpc: vi.fn(), available: true }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder = {
      middleware: () => builder,
      inputValidator: () => builder,
      handler: (fn: unknown) => fn,
    };
    return builder;
  },
}));
vi.mock("./auth-mfa-middleware", () => ({ requireAuth: {} }));
vi.mock("./portal-data.server", () => ({
  createPublicPortalClient: () => (state.available ? { rpc: state.rpc } : null),
}));
import { verifyLetter } from "./letters.functions";
const verify = verifyLetter as unknown as (input: {
  data: { code: string };
}) => Promise<{ letter: unknown; error: string | null }>;
describe("Verifikasi surat dapat dibaca pengunjung publik", () => {
  it("membaca hasil melalui klien publik tanpa sesi pengguna", async () => {
    const letter = { letter_number: "001", status: "issued" };
    state.available = true;
    state.rpc.mockResolvedValue({ data: [letter], error: null });
    const code = "a".repeat(32);
    expect(await verify({ data: { code } })).toEqual({ letter, error: null });
    expect(state.rpc).toHaveBeenCalledWith("verify_letter", { _code: code });
  });
  it("tidak mengembalikan data ketika klien publik tidak tersedia", async () => {
    state.available = false;
    expect((await verify({ data: { code: "a".repeat(32) } })).letter).toBeNull();
    state.available = true;
  });
});
