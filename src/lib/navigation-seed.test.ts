import { createClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import type { Database, Tables } from "@/integrations/supabase/types";
import { ensureInventoryNavigationInDatabase } from "./navigation-seed.server";

type NavRow = Tables<"navigation_items">;

function makeRow(overrides: Partial<NavRow>): NavRow {
  return {
    id: "00000000-0000-4000-8000-000000000001",
    parent_id: null,
    label: "Menu",
    target_type: "internal",
    target_url: "/",
    page_slug: null,
    is_visible: true,
    is_active: true,
    sort_order: 0,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

describe("penyemaian menu Inventaris ke navigation_items", () => {
  it("menyemai menu Inventaris sekali ke database saat belum ada dan belum pernah disemai", async () => {
    const layananRow = makeRow({
      id: "10000000-0000-4000-8000-000000000007",
      label: "Layanan",
      target_type: "submenu",
      target_url: null,
      sort_order: 6,
    });
    const insertedInventory = makeRow({
      id: "10000000-0000-4000-8000-000000000099",
      label: "Inventaris",
      target_type: "module",
      target_url: "/inventaris",
      page_slug: "inventaris",
      sort_order: 6,
    });

    const requests: Array<{ path: string; method: string; body: unknown }> = [];
    const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = new URL(String(input)).pathname;
      const method = init?.method ?? "GET";
      const body = typeof init?.body === "string" ? (JSON.parse(init.body) as unknown) : null;
      requests.push({ path, method, body });

      if (path === "/rest/v1/portal_settings" && method === "GET") {
        return new Response("null", { status: 200 });
      }
      if (path === "/rest/v1/navigation_items" && method === "PATCH") {
        return new Response("{}", { status: 200 });
      }
      if (path === "/rest/v1/navigation_items" && method === "POST") {
        return new Response(JSON.stringify(insertedInventory), { status: 201 });
      }
      if (path === "/rest/v1/portal_settings" && method === "POST") {
        return new Response("{}", { status: 201 });
      }
      if (path === "/rest/v1/navigation_items" && method === "GET") {
        return new Response(JSON.stringify([insertedInventory, { ...layananRow, sort_order: 7 }]), {
          status: 200,
        });
      }
      return new Response("{}", { status: 200 });
    });

    const db = createClient<Database>("https://unit-test.example.invalid", "unit-test-key", {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: fetcher },
    });

    const result = await ensureInventoryNavigationInDatabase(db, [layananRow]);
    expect(result.seeded).toBe(true);
    expect(result.navigation.some((item) => item.target_url === "/inventaris")).toBe(true);
    expect(
      requests.find((r) => r.path === "/rest/v1/navigation_items" && r.method === "POST")?.body,
    ).toMatchObject({
      label: "Inventaris",
      target_type: "module",
      target_url: "/inventaris",
      page_slug: "inventaris",
      sort_order: 6,
    });
  });

  it("tidak menyemai ulang Inventaris bila admin sudah menghapusnya setelah penyemaian", async () => {
    const layananRow = makeRow({
      id: "10000000-0000-4000-8000-000000000007",
      label: "Layanan",
      target_type: "submenu",
      target_url: null,
      sort_order: 6,
    });

    const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = new URL(String(input)).pathname;
      const method = init?.method ?? "GET";
      if (path === "/rest/v1/portal_settings" && method === "GET") {
        return new Response(JSON.stringify({ value: { seeded: true } }), { status: 200 });
      }
      return new Response("{}", { status: 200 });
    });

    const db = createClient<Database>("https://unit-test.example.invalid", "unit-test-key", {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: fetcher },
    });

    const result = await ensureInventoryNavigationInDatabase(db, [layananRow]);
    expect(result.seeded).toBe(true);
    expect(result.navigation).toEqual([layananRow]);
  });
});
