import { createClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import type { Database } from "@/integrations/supabase/types";
import {
  accountIdentityFields,
  createAccountSchema,
  importAccountRowSchema,
  isInternalPlaceholderEmail,
} from "./account-create-schema";
import {
  provisionAccount,
  provisionAccountsBatch,
  resetAccountPasswordWithAutoConfirm,
} from "./account-provision.server";

const uid = "00000000-0000-4000-8000-000000000001";
const data = {
  displayName: "[CONTOH] Akun Uji",
  email: "uji@example.invalid",
  nim: "2026001",
  nidn: "00112233",
  username: null,
  password: "Awal-uji-123",
  roles: ["admin"] as const,
};
function client(failRoles = false, emailConfirmedAt: string | null = null) {
  const requests: Array<{ path: string; method: string; body: unknown }> = [];
  const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = new URL(String(input)).pathname;
    const method = init?.method ?? "GET";
    const body = typeof init?.body === "string" ? (JSON.parse(init.body) as unknown) : null;
    requests.push({ path, method, body });
    if (path === "/auth/v1/admin/users" && method === "POST")
      return new Response(
        JSON.stringify({
          id: uid,
          aud: "authenticated",
          created_at: "2026-01-01T00:00:00Z",
          email: data.email,
          email_confirmed_at: emailConfirmedAt,
          app_metadata: {},
          user_metadata: {},
        }),
        { status: 200 },
      );
    if (path === `/auth/v1/admin/users/${uid}` && (method === "GET" || method === "PUT"))
      return new Response(
        JSON.stringify({
          id: uid,
          aud: "authenticated",
          created_at: "2026-01-01T00:00:00Z",
          email: data.email,
          email_confirmed_at: method === "PUT" ? "2026-01-01T00:00:00Z" : emailConfirmedAt,
          app_metadata: {},
          user_metadata: {},
        }),
        { status: 200 },
      );
    if (path === "/rest/v1/user_roles" && method === "POST" && failRoles)
      return new Response(JSON.stringify({ message: "Peran gagal" }), { status: 400 });
    if (method === "DELETE") return new Response(null, { status: 204 });
    return new Response("{}", { status: 200 });
  });
  return {
    admin: createClient<Database>("https://unit-test.example.invalid", "unit-test-key", {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: fetcher },
    }),
    requests,
  };
}
describe("pembuatan akun manual", () => {
  it("peran Dosen hanya memakai NIDN", () => {
    expect(accountIdentityFields(["lecturer"])).toEqual({
      nim: false,
      nidn: true,
      username: false,
    });
    expect(
      createAccountSchema.parse({ ...data, roles: ["lecturer"], username: "admin.uji" }),
    ).toMatchObject({ nim: null, nidn: "00112233", username: null });
  });
  it("peran Mahasiswa hanya memakai NIM", () => {
    expect(accountIdentityFields(["student"])).toEqual({ nim: true, nidn: false, username: false });
    expect(
      createAccountSchema.parse({ ...data, roles: ["student"], username: "admin.uji" }),
    ).toMatchObject({ nim: "2026001", nidn: null, username: null });
  });
  it.each(["admin", "super_admin", "tendik"] as const)(
    "peran %s memakai username dan menyimpannya ke profil",
    async (role) => {
      expect(accountIdentityFields([role])).toEqual({ nim: false, nidn: false, username: true });
      const parsed = createAccountSchema.parse({ ...data, roles: [role], username: " Admin.Uji " });
      expect(parsed).toMatchObject({ nim: null, nidn: null, username: "admin.uji" });
      expect(createAccountSchema.parse(parsed)).toEqual(parsed);
      const { admin, requests } = client();
      await provisionAccount(admin, parsed);
      expect(
        requests.find((r) => r.path === "/rest/v1/profiles" && r.method === "PATCH")?.body,
      ).toEqual({ nim: null, nidn: null, username: "admin.uji" });
    },
  );
  it("menggunakan peran pilihan dan kata sandi awal dengan konfirmasi email otomatis", async () => {
    const { admin, requests } = client();
    const result = await provisionAccount(admin, { ...data, roles: [...data.roles] });
    expect(requests.find((r) => r.path === "/auth/v1/admin/users")?.body).toEqual({
      email: data.email,
      password: data.password,
      email_confirm: true,
      user_metadata: { display_name: data.displayName, nim: data.nim },
    });
    expect(
      requests.find((r) => r.path === `/auth/v1/admin/users/${uid}` && r.method === "PUT")?.body,
    ).toEqual({ email_confirm: true });
    expect(
      requests.find((r) => r.path === "/rest/v1/profiles" && r.method === "PATCH")?.body,
    ).toEqual({ nim: "2026001", nidn: "00112233" });
    expect(result.account.nim).toBe("2026001");
    expect(result.account.nidn).toBe("00112233");
    expect(result.account.roles).toEqual(["admin"]);
    expect(
      requests.find((r) => r.path === "/rest/v1/user_roles" && r.method === "POST")?.body,
    ).toEqual([{ user_id: uid, role: "admin" }]);
    expect(requests.some((r) => r.path === "/rest/v1/user_roles" && r.method === "DELETE")).toBe(
      true,
    );
    expect(result).not.toHaveProperty("password");
    expect(result.account.emailConfirmed).toBe(true);
    expect(requests.some((r) => r.path === "/auth/v1/resend")).toBe(false);
  });
  it("membatalkan akun baru jika penetapan peran gagal", async () => {
    const { admin, requests } = client(true);
    await expect(provisionAccount(admin, { ...data, roles: [...data.roles] })).rejects.toThrow(
      "dibatalkan",
    );
    expect(
      requests.some((r) => r.path === `/auth/v1/admin/users/${uid}` && r.method === "DELETE"),
    ).toBe(true);
    expect(requests.some((r) => r.path === "/auth/v1/resend")).toBe(false);
  });
  it("menolak pembuatan akun tanpa peran", () => {
    expect(createAccountSchema.safeParse({ ...data, username: "", roles: [] }).success).toBe(false);
  });
  it.each(["123456", "12345678", "abcdefgh", "Campur123"])(
    "menerima kata sandi %s (angka penuh, huruf penuh, atau campuran)",
    (password) => {
      const parsed = createAccountSchema.safeParse({ ...data, password });
      expect(parsed.success).toBe(true);
      if (parsed.success) expect(parsed.data.password).toBe(password);
    },
  );
  it("tetap berhasil membuat akun dengan password_hash jika auth menolak kompleksitas kata sandi angka/huruf penuh", async () => {
    const bcrypt = await import("bcryptjs");
    const requests: Array<{ path: string; method: string; body: Record<string, unknown> | null }> =
      [];
    let userCreateAttempts = 0;
    const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = new URL(String(input)).pathname;
      const method = init?.method ?? "GET";
      const body =
        typeof init?.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : null;
      requests.push({ path, method, body });
      if (path === "/auth/v1/admin/users" && method === "POST") {
        userCreateAttempts += 1;
        if (userCreateAttempts === 1) {
          return new Response(
            JSON.stringify({ code: "weak_password", message: "Password should contain letters" }),
            { status: 422 },
          );
        }
        return new Response(
          JSON.stringify({
            id: uid,
            aud: "authenticated",
            created_at: "2026-01-01T00:00:00Z",
            email: data.email,
            email_confirmed_at: "2026-01-01T00:00:00Z",
            app_metadata: {},
            user_metadata: {},
          }),
          { status: 200 },
        );
      }
      if (method === "DELETE") return new Response(null, { status: 204 });
      return new Response("{}", { status: 200 });
    });
    const admin = createClient<Database>("https://unit-test.example.invalid", "unit-test-key", {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: fetcher },
    });

    const parsed = createAccountSchema.parse({ ...data, password: "12345678", roles: ["student"] });
    const result = await provisionAccount(admin, parsed);
    expect(result.account.emailConfirmed).toBe(true);

    const createCalls = requests.filter((r) => r.path === "/auth/v1/admin/users");
    expect(createCalls).toHaveLength(2);
    expect(createCalls[0]?.body).toMatchObject({ password: "12345678" });
    expect(createCalls[1]?.body).not.toHaveProperty("password");
    const hash = createCalls[1]?.body?.["password_hash"];
    expect(typeof hash).toBe("string");
    expect(String(hash).startsWith("$2a$")).toBe(true);
    expect(await bcrypt.compare("12345678", String(hash))).toBe(true);
  });

  it("memproses impor massal akun dan melaporkan akun yang gagal tanpa menggagalkan sisanya", async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = new URL(String(input)).pathname;
      const method = init?.method ?? "GET";
      const body =
        typeof init?.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : null;
      if (path === "/auth/v1/admin/users" && method === "POST") {
        if (body?.["email"] === "dup@example.invalid") {
          return new Response(
            JSON.stringify({ code: "email_exists", message: "User already registered" }),
            { status: 422 },
          );
        }
        return new Response(
          JSON.stringify({
            id: uid,
            aud: "authenticated",
            created_at: "2026-01-01T00:00:00Z",
            email: body?.["email"],
            email_confirmed_at: "2026-01-01T00:00:00Z",
            app_metadata: {},
            user_metadata: {},
          }),
          { status: 200 },
        );
      }
      if (method === "DELETE") return new Response(null, { status: 204 });
      return new Response("{}", { status: 200 });
    });
    const admin = createClient<Database>("https://unit-test.example.invalid", "unit-test-key", {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: fetcher },
    });

    const result = await provisionAccountsBatch(admin, [
      createAccountSchema.parse({ ...data, email: "baru1@example.invalid", roles: ["student"] }),
      createAccountSchema.parse({ ...data, email: "dup@example.invalid", roles: ["student"] }),
    ]);

    expect(result.created).toHaveLength(1);
    expect(result.created[0]?.email).toBe("baru1@example.invalid");
    expect(result.failed).toHaveLength(1);
    expect(result.failed[0]).toMatchObject({
      index: 1,
      email: "dup@example.invalid",
    });
    expect(result.failed[0]?.reason).toContain("Email sudah terdaftar");
  });

  it("mengisi email internal otomatis saat impor akun hanya menyediakan NIM", () => {
    const parsed = importAccountRowSchema.parse({
      displayName: "[CONTOH] Mahasiswa NIM",
      email: "",
      nim: "2026888",
      roles: ["student"],
      password: "Password123",
    });
    expect(parsed.nim).toBe("2026888");
    expect(isInternalPlaceholderEmail(parsed.email)).toBe(true);
    expect(parsed.email).toBe("nim.2026888@noemail.fhumk.local");

    expect(
      importAccountRowSchema.safeParse({
        displayName: "[CONTOH] Tanpa Identitas",
        email: "",
        nim: "",
        roles: ["student"],
        password: "Password123",
      }).success,
    ).toBe(false);
  });
});

describe("reset kata sandi dengan konfirmasi otomatis", () => {
  it("mengonfirmasi akun otomatis saat mengatur kata sandi baru secara langsung", async () => {
    const { admin, requests } = client();
    const result = await resetAccountPasswordWithAutoConfirm(admin, {
      mode: "set",
      userId: uid,
      password: "SandiBaru-123",
    });
    expect(result).toEqual({ done: "set", emailConfirmed: true });
    expect(
      requests.find((r) => r.path === `/auth/v1/admin/users/${uid}` && r.method === "PUT")?.body,
    ).toEqual({ password: "SandiBaru-123", email_confirm: true });
  });

  it("menggunakan password_hash saat reset kata sandi langsung ditolak karena kompleksitas", async () => {
    const bcrypt = await import("bcryptjs");
    const requests: Array<{ path: string; method: string; body: Record<string, unknown> | null }> =
      [];
    let putAttempts = 0;
    const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = new URL(String(input)).pathname;
      const method = init?.method ?? "GET";
      const body =
        typeof init?.body === "string" ? (JSON.parse(init.body) as Record<string, unknown>) : null;
      requests.push({ path, method, body });
      if (path === `/auth/v1/admin/users/${uid}` && method === "PUT") {
        putAttempts += 1;
        if (putAttempts === 1) {
          return new Response(
            JSON.stringify({ code: "weak_password", message: "Password is too weak" }),
            { status: 422 },
          );
        }
        return new Response(
          JSON.stringify({
            id: uid,
            aud: "authenticated",
            created_at: "2026-01-01T00:00:00Z",
            email: data.email,
            email_confirmed_at: "2026-01-01T00:00:00Z",
            app_metadata: {},
            user_metadata: {},
          }),
          { status: 200 },
        );
      }
      return new Response("{}", { status: 200 });
    });
    const admin = createClient<Database>("https://unit-test.example.invalid", "unit-test-key", {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: fetcher },
    });

    const result = await resetAccountPasswordWithAutoConfirm(admin, {
      mode: "set",
      userId: uid,
      password: "abcdefgh",
    });
    expect(result).toEqual({ done: "set", emailConfirmed: true });
    const putCalls = requests.filter(
      (r) => r.path === `/auth/v1/admin/users/${uid}` && r.method === "PUT",
    );
    expect(putCalls).toHaveLength(2);
    expect(putCalls[1]?.body).not.toHaveProperty("password");
    expect(await bcrypt.compare("abcdefgh", String(putCalls[1]?.body?.["password_hash"]))).toBe(
      true,
    );
  });

  it("mengonfirmasi akun yang belum terkonfirmasi sebelum mengirim tautan reset", async () => {
    const { admin, requests } = client(false, null);
    const result = await resetAccountPasswordWithAutoConfirm(admin, {
      mode: "email",
      userId: uid,
      redirectTo: "https://portal.example.invalid/reset-password",
    });
    expect(result).toEqual({ done: "email", emailConfirmed: true });
    expect(
      requests.find((r) => r.path === `/auth/v1/admin/users/${uid}` && r.method === "PUT")?.body,
    ).toEqual({ email_confirm: true });
    expect(requests.some((r) => r.path === "/auth/v1/recover" && r.method === "POST")).toBe(true);
  });
});
