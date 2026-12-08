import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Database } from "@/integrations/supabase/types";

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder = {
      middleware: () => builder,
      inputValidator: () => builder,
      handler: (handler: unknown) => ({ handler }),
    };
    return builder;
  },
}));
const { privileged, metadata } = vi.hoisted(() => ({
  privileged: vi.fn(),
  metadata: vi.fn(),
}));
vi.mock("./auth-mfa-middleware", () => ({ requireAuth: {} }));
vi.mock("./supabase-admin.server", () => ({ getSupabaseAdmin: privileged }));
vi.mock("./letter-numbering.server", () => ({ readTemplateMetaMap: metadata }));
vi.mock("./student-letter-document.server", () => ({ renderStudentLetter: vi.fn() }));
vi.mock("./portal-data.server", () => ({ createPublicPortalClient: vi.fn() }));
vi.mock("./notifications.server", () => ({ notifyRecipients: vi.fn() }));
import { listRegisteredLetterNumbers } from "./letters.functions";

const handler = (listRegisteredLetterNumbers as unknown as {
  handler: (args: { context: { supabase: SupabaseClient<Database>; userId: string } }) => Promise<{
    entries: Array<{ id: string; source: string }>;
  }>;
}).handler;

function caller(role: string, visibleStudentIds: string[]) {
  const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/rpc/has_role")) {
      const args = JSON.parse(String(init?.body)) as { _role: string };
      return new Response(JSON.stringify(args._role === role));
    }
    if (url.pathname.endsWith("/student_letters")) {
      return new Response(JSON.stringify(visibleStudentIds.map((id) => ({
        id, user_id: "student-owner", created_at: "2026-12-08T00:00:00Z",
        answers: { nama_mahasiswa: "Contoh pengujian" }, template_name: "Surat Uji",
      }))));
    }
    return new Response("[]");
  });
  return { fetcher, client: createClient<Database>("https://caller.example.invalid", "test-key", {
    auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: fetcher },
  }) };
}

beforeEach(() => {
  vi.clearAllMocks();
  metadata.mockResolvedValue({});
  privileged.mockResolvedValue(createClient<Database>("https://privileged.example.invalid", "test-key", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: async (input) => {
      if (String(input).includes("student_letters")) throw new Error("Privileged student read forbidden");
      return new Response("[]");
    } },
  }));
});

describe("Registered student letters retain caller permissions", () => {
  it("Tendik cannot receive another student's applications through the privileged reader", async () => {
    const { client, fetcher } = caller("tendik", []);
    const result = await handler({ context: { supabase: client, userId: "tendik-caller" } });
    expect(result.entries).toEqual([]);
    expect(fetcher.mock.calls.some(([url]) => String(url).includes("student_letters"))).toBe(true);
  });
  it.each(["admin", "super_admin"])("%s still receives applications visible under its own permissions", async (role) => {
    const { client } = caller(role, ["application-1", "application-2"]);
    const result = await handler({ context: { supabase: client, userId: "staff-caller" } });
    expect(result.entries.map((row) => row.id)).toEqual(["application-1", "application-2"]);
  });
  it("a student cannot enter the staff registry", async () => {
    const { client } = caller("student", ["own-application"]);
    await expect(handler({ context: { supabase: client, userId: "student-caller" } })).rejects.toThrow("Akses ditolak");
    expect(privileged).not.toHaveBeenCalled();
  });
});