import { describe, expect, it, vi } from "vitest";

type MockHandlerArgs = { context: unknown };
type MockHandlerResult = { letterhead: Record<string, unknown> };
const collected = vi.hoisted(() => ({
  handlers: [] as Array<(args: MockHandlerArgs) => Promise<MockHandlerResult>>,
}));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder = {
      middleware: () => builder,
      inputValidator: () => builder,
      handler: (fn: (args: MockHandlerArgs) => Promise<MockHandlerResult>) => {
        collected.handlers.push(fn);
        return fn;
      },
    };
    return builder;
  },
}));
vi.mock("./auth-mfa-middleware", () => ({ requireAuth: {} }));
import "./letterhead.functions";

const value = {
  logo_url: "/media/home/00000000-0000-4000-8000-000000000001.png",
  line1: "Universitas",
  line2: "Fakultas",
  line3: "",
  address: "",
  contact: "",
  template_path: "00000000-0000-4000-8000-000000000001.docx",
  template_name: "private.docx",
};
function context(staff: boolean) {
  const query = {
    select: () => query,
    eq: () => query,
    maybeSingle: async () => ({ data: { value }, error: null }),
  };
  return {
    userId: "00000000-0000-4000-8000-000000000002",
    supabase: { rpc: async () => ({ data: staff, error: null }), from: () => query },
  };
}
describe("Kop privat dan salinan cetak", () => {
  it("menolak non-pengelola membaca pengaturan template privat", async () => {
    const handler = collected.handlers[0];
    if (!handler) throw new Error("Missing handler");
    await expect(handler({ context: context(false) })).rejects.toThrow("Akses ditolak");
    expect((await handler({ context: context(true) })).letterhead["template_name"]).toBe(
      "private.docx",
    );
  });
  it("salinan cetak mempertahankan kop tanpa metadata template privat", async () => {
    const handler = collected.handlers[1];
    if (!handler) throw new Error("Missing handler");
    const result = await handler({ context: context(false) });
    expect(result.letterhead["line1"]).toBe("Universitas");
    expect(result.letterhead["logo_url"]).toBe(
      "/api/public/media/home/00000000-0000-4000-8000-000000000001.png",
    );
    expect(result.letterhead).not.toHaveProperty("template_path");
    expect(result.letterhead).not.toHaveProperty("template_name");
  });
  it("tetap mengembalikan kop dan footer meski ada field opsional bernilai null", async () => {
    const handler = collected.handlers[1];
    if (!handler) throw new Error("Missing handler");
    const query = {
      select: () => query,
      eq: () => query,
      maybeSingle: async () => ({
        data: {
          value: {
            logo_url: "/media/home/logo.png",
            line1: "UM Kendari",
            line2: "Fakultas Hukum",
            line3: null,
            address: "Jl. KH. Ahmad Dahlan",
            contact: null,
            template_html: null,
            footer_html: "<p>Footer Resmi</p>",
          },
        },
        error: null,
      }),
    };
    const result = await handler({
      context: {
        userId: "00000000-0000-4000-8000-000000000002",
        supabase: { rpc: async () => ({ data: false, error: null }), from: () => query },
      },
    });
    expect(result.letterhead["line1"]).toBe("UM Kendari");
    expect(result.letterhead["line2"]).toBe("Fakultas Hukum");
    expect(result.letterhead["address"]).toBe("Jl. KH. Ahmad Dahlan");
    expect(result.letterhead["footer_html"]).toContain("Footer Resmi");
  });

  it("mempertahankan kop/footer landscape serta status aktif bersamaan tanpa membocorkan path template landscape privat", async () => {
    const getPrivate = collected.handlers[0];
    const getPublic = collected.handlers[1];
    if (!getPrivate || !getPublic) throw new Error("Missing handlers");
    const dualValue = {
      ...value,
      portrait_enabled: true,
      landscape_enabled: true,
      landscape_logo_url: "/media/home/00000000-0000-4000-8000-000000000009.png",
      landscape_line1: "UNIVERSITAS MUHAMMADIYAH KENDARI",
      landscape_line2: "FAKULTAS HUKUM LANDSCAPE",
      landscape_template_html: "<p>Kop Landscape Word</p>",
      landscape_footer_html: "<p>Footer Landscape Word</p>",
      landscape_template_path: "00000000-0000-4000-8000-000000000099.docx",
      landscape_template_name: "kop-landscape-private.docx",
    };
    const query = {
      select: () => query,
      eq: () => query,
      maybeSingle: async () => ({ data: { value: dualValue }, error: null }),
    };

    const staffRes = await getPrivate({
      context: {
        userId: "00000000-0000-4000-8000-000000000002",
        supabase: { rpc: async () => ({ data: true, error: null }), from: () => query },
      },
    });
    expect(staffRes.letterhead["landscape_template_name"]).toBe("kop-landscape-private.docx");

    const publicRes = await getPublic({
      context: {
        userId: "00000000-0000-4000-8000-000000000002",
        supabase: { rpc: async () => ({ data: false, error: null }), from: () => query },
      },
    });
    expect(publicRes.letterhead["portrait_enabled"]).toBe(true);
    expect(publicRes.letterhead["landscape_enabled"]).toBe(true);
    expect(publicRes.letterhead["landscape_template_html"]).toContain("Kop Landscape Word");
    expect(publicRes.letterhead["landscape_footer_html"]).toContain("Footer Landscape Word");
    expect(publicRes.letterhead["landscape_logo_url"]).toBe(
      "/api/public/media/home/00000000-0000-4000-8000-000000000009.png",
    );
    expect(publicRes.letterhead).not.toHaveProperty("landscape_template_path");
    expect(publicRes.letterhead).not.toHaveProperty("landscape_template_name");
  });
});
