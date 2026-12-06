import { createClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Database } from "@/integrations/supabase/types";

type MockServerFn<TOutput> = {
  handler: () => Promise<TOutput>;
};

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder = {
      inputValidator: () => builder,
      handler: (fn: () => Promise<unknown>) => ({
        handler: fn,
      }),
    };
    return builder;
  },
}));

const { getSupabaseAdminMock, createPublicPortalClientMock } = vi.hoisted(() => ({
  getSupabaseAdminMock: vi.fn(),
  createPublicPortalClientMock: vi.fn(),
}));

vi.mock("./supabase-admin.server", () => ({
  getSupabaseAdmin: (...args: unknown[]) => getSupabaseAdminMock(...args),
}));

vi.mock("./portal-data.server", () => ({
  createPublicPortalClient: (...args: unknown[]) => createPublicPortalClientMock(...args),
}));

import { getPublicPortal } from "./portal.functions";

const getPublicPortalFn = getPublicPortal as unknown as MockServerFn<
  Awaited<ReturnType<typeof getPublicPortal>>
>;

describe("getPublicPortal", () => {
  beforeEach(() => {
    getSupabaseAdminMock.mockReset();
    createPublicPortalClientMock.mockReset();
  });

  it("memuat navigasi publik yang sudah ada tanpa ReferenceError saat memeriksa menu Inventaris", async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const path = new URL(String(input)).pathname;
      if (path === "/rest/v1/portal_settings") {
        return new Response("null", { status: 200 });
      }
      if (path === "/rest/v1/navigation_items") {
        return new Response(
          JSON.stringify([
            {
              id: "10000000-0000-4000-8000-000000000001",
              parent_id: null,
              label: "Beranda",
              target_type: "internal",
              target_url: "/",
              page_slug: null,
              sort_order: 0,
            },
          ]),
          { status: 200 },
        );
      }
      if (path === "/rest/v1/announcements") {
        return new Response("[]", { status: 200 });
      }
      return new Response("{}", { status: 200 });
    });

    const client = createClient<Database>("https://unit-test.example.invalid", "unit-test-key", {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: fetcher },
    });

    createPublicPortalClientMock.mockReturnValue(client);
    getSupabaseAdminMock.mockResolvedValue(null);

    const result = await getPublicPortalFn.handler();
    expect(result.error).toBeNull();
    expect(result.navigation.some((item) => item.target_url === "/inventaris")).toBe(true);
  });
});
