import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const migration = readFileSync(
  "drizzle/migrations/0042_auto_publish_tendik_role_profiles.sql",
  "utf8",
);
const userId = "00000000-0000-4000-8000-000000000001";
let db: PGlite;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE TYPE public.app_role AS ENUM ('student', 'tendik', 'admin', 'super_admin', 'lecturer');
    CREATE TABLE public.profiles (user_id uuid PRIMARY KEY, display_name text NOT NULL);
    CREATE TABLE public.user_roles (user_id uuid NOT NULL, role public.app_role NOT NULL, UNIQUE(user_id, role));
    CREATE TABLE public.tendik_profiles (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id uuid REFERENCES public.profiles(user_id),
      slug text UNIQUE NOT NULL, full_name text NOT NULL,
      is_published boolean NOT NULL DEFAULT false,
      position text NOT NULL DEFAULT '', unit text NOT NULL DEFAULT '',
      education text NOT NULL DEFAULT '', bio text NOT NULL DEFAULT '',
      photo_url text, career_records jsonb NOT NULL DEFAULT '[]'
    );
  `);
  await db.exec(migration);
}, 30000);
beforeEach(async () => {
  await db.exec("TRUNCATE public.tendik_profiles, public.profiles, public.user_roles;");
});
afterAll(async () => {
  await db?.close();
});

async function addAccount() {
  await db.query("INSERT INTO public.profiles VALUES ($1, $2)", [userId, "[CONTOH] Uji Tendik"]);
}
async function addRole(role = "tendik") {
  await db.query("INSERT INTO public.user_roles VALUES ($1, $2) ON CONFLICT DO NOTHING", [
    userId,
    role,
  ]);
}

describe("profil otomatis dari peran Tendik", () => {
  it("penetapan peran Tendik membuat profil terbit dengan nama akun tanpa data karangan", async () => {
    await addAccount();
    await addRole();
    const { rows } = await db.query(
      "SELECT full_name, is_published, position, unit, education, bio, photo_url, career_records FROM public.tendik_profiles",
    );
    expect(rows).toEqual([
      {
        full_name: "[CONTOH] Uji Tendik",
        is_published: true,
        position: "",
        unit: "",
        education: "",
        bio: "",
        photo_url: null,
        career_records: [],
      },
    ]);
  });
  it("peran selain Tendik tidak membuat profil Tenaga Kependidikan", async () => {
    await addAccount();
    await addRole("student");
    await addRole("lecturer");
    expect((await db.query("SELECT * FROM public.tendik_profiles")).rows).toHaveLength(0);
  });
  it("perubahan peran menjadi Tendik juga membuat profil", async () => {
    await addAccount();
    await addRole("student");
    await db.query("UPDATE public.user_roles SET role = 'tendik' WHERE user_id = $1", [userId]);
    expect((await db.query("SELECT is_published FROM public.tendik_profiles")).rows).toEqual([
      { is_published: true },
    ]);
  });
  it("penetapan berulang dan pencabutan lalu penetapan ulang tidak menduplikasi profil", async () => {
    await addAccount();
    await addRole();
    await addRole();
    await db.query("DELETE FROM public.user_roles WHERE user_id = $1", [userId]);
    await addRole();
    expect((await db.query("SELECT * FROM public.tendik_profiles")).rows).toHaveLength(1);
  });
  it("tidak menimpa isi atau status publikasi profil yang sudah dikelola Admin", async () => {
    await addAccount();
    await db.query(
      "INSERT INTO public.tendik_profiles (user_id, slug, full_name, position, is_published) VALUES ($1, 'profil-lama', '[CONTOH] Nama CMS', '[CONTOH] Jabatan', false)",
      [userId],
    );
    await addRole();
    expect(
      (await db.query("SELECT slug, full_name, position, is_published FROM public.tendik_profiles"))
        .rows,
    ).toEqual([
      {
        slug: "profil-lama",
        full_name: "[CONTOH] Nama CMS",
        position: "[CONTOH] Jabatan",
        is_published: false,
      },
    ]);
  });
  it("tetap membuat profil ketika peran tersimpan sebelum profil akun", async () => {
    await addRole();
    await addAccount();
    expect((await db.query("SELECT is_published FROM public.tendik_profiles")).rows).toEqual([
      { is_published: true },
    ]);
  });
  it("melengkapi akun Tendik lama yang belum memiliki profil", async () => {
    await db.exec(
      "ALTER TABLE public.user_roles DISABLE TRIGGER user_roles_create_tendik_profile;",
    );
    try {
      await addAccount();
      await addRole();
    } finally {
      await db.exec(
        "ALTER TABLE public.user_roles ENABLE TRIGGER user_roles_create_tendik_profile;",
      );
    }
    expect((await db.query("SELECT * FROM public.tendik_profiles")).rows).toHaveLength(0);
    await db.exec(
      "SELECT public.ensure_tendik_role_profile(user_id) FROM public.user_roles WHERE role = 'tendik';",
    );
    expect((await db.query("SELECT is_published FROM public.tendik_profiles")).rows).toEqual([
      { is_published: true },
    ]);
  });
  it("pengunjung dan akun biasa tidak dapat memanggil fungsi pembuat profil secara langsung", async () => {
    const { rows } = await db.query(`SELECT
      has_function_privilege('anon', 'public.ensure_tendik_role_profile(uuid)', 'EXECUTE') AS anon,
      has_function_privilege('authenticated', 'public.ensure_tendik_role_profile(uuid)', 'EXECUTE') AS authenticated`);
    expect(rows).toEqual([{ anon: false, authenticated: false }]);
  });
  it("pembuatan profil CMS tidak memberikan peran Tendik pada akun", async () => {
    await addAccount();
    await db.query(
      "INSERT INTO public.tendik_profiles (user_id, slug, full_name) VALUES ($1, 'profil-manual', '[CONTOH] Profil Manual')",
      [userId],
    );
    expect((await db.query("SELECT * FROM public.user_roles")).rows).toHaveLength(0);
  });
});
