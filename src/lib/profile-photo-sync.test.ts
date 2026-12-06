import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
const uid = "00000000-0000-4000-8000-000000000001";
const other = "00000000-0000-4000-8000-000000000003";
const photo = `https://example.com/${uid}/avatar.png`;
let db: PGlite;
beforeAll(async () => {
  db = new PGlite();
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated;
    CREATE TABLE public.profiles(user_id uuid PRIMARY KEY, photo_url text, updated_at timestamptz DEFAULT now());
    CREATE TABLE public.lecturer_profiles(user_id uuid UNIQUE, photo_url text, status text DEFAULT 'draft', reviewed_by uuid, updated_at timestamptz DEFAULT now());
    CREATE TABLE public.tendik_profiles(user_id uuid UNIQUE, photo_url text, is_published boolean DEFAULT false, updated_at timestamptz DEFAULT now());`);
  await db.exec(readFileSync("drizzle/migrations/0045_sync_linked_profile_photos.sql", "utf8"));
}, 30000);
beforeEach(async () => {
  await db.exec("TRUNCATE public.profiles, public.lecturer_profiles, public.tendik_profiles;");
  await db.query("INSERT INTO public.profiles(user_id) VALUES ($1),($2)", [uid, other]);
  await db.query("INSERT INTO public.lecturer_profiles(user_id) VALUES ($1),($2)", [uid, other]);
  await db.query("INSERT INTO public.tendik_profiles(user_id) VALUES ($1),($2)", [uid, other]);
});
afterAll(async () => {
  await db?.close();
});
describe("satu foto per akun termasuk mahasiswa, dosen, dan tendik", () => {
  it("foto direktori lama mengisi akun dan lokasi lain yang kosong", async () => {
    await db.exec("ALTER TABLE public.tendik_profiles DISABLE TRIGGER tendik_sync_photo;");
    await db.query("UPDATE public.tendik_profiles SET photo_url=$1 WHERE user_id=$2", [photo, uid]);
    await db.exec("ALTER TABLE public.tendik_profiles ENABLE TRIGGER tendik_sync_photo;");
    const migration = readFileSync(
      "drizzle/migrations/0045_sync_linked_profile_photos.sql",
      "utf8",
    );
    const start = migration.indexOf("WITH existing AS");
    if (start < 0) throw new Error("Backfill foto tidak ditemukan");
    await db.exec(migration.slice(start));
    expect(
      (await db.query("SELECT photo_url FROM public.profiles WHERE user_id=$1", [uid])).rows,
    ).toEqual([{ photo_url: photo }]);
    expect(
      (await db.query("SELECT photo_url FROM public.lecturer_profiles WHERE user_id=$1", [uid]))
        .rows,
    ).toEqual([{ photo_url: photo }]);
  });
  it.each(["profiles", "lecturer_profiles", "tendik_profiles"])(
    "perubahan melalui %s tersimpan pada semua profil akun yang sama",
    async (table) => {
      await db.query(`UPDATE public.${table} SET photo_url=$1 WHERE user_id=$2`, [photo, uid]);
      for (const target of ["profiles", "lecturer_profiles", "tendik_profiles"]) {
        expect(
          (await db.query(`SELECT photo_url FROM public.${target} WHERE user_id=$1`, [uid])).rows,
        ).toEqual([{ photo_url: photo }]);
        expect(
          (await db.query(`SELECT photo_url FROM public.${target} WHERE user_id=$1`, [other])).rows,
        ).toEqual([{ photo_url: null }]);
      }
    },
  );
  it.each(["profiles", "lecturer_profiles", "tendik_profiles"])(
    "penghapusan foto melalui %s berlaku bersama",
    async (table) => {
      await db.query("UPDATE public.profiles SET photo_url=$1 WHERE user_id=$2", [photo, uid]);
      await db.query(`UPDATE public.${table} SET photo_url=NULL WHERE user_id=$1`, [uid]);
      for (const target of ["profiles", "lecturer_profiles", "tendik_profiles"])
        expect(
          (await db.query(`SELECT photo_url FROM public.${target} WHERE user_id=$1`, [uid])).rows,
        ).toEqual([{ photo_url: null }]);
    },
  );
  it("profil direktori baru mewarisi foto akun tanpa menerbitkan profil dosen", async () => {
    await db.query("DELETE FROM public.lecturer_profiles WHERE user_id=$1", [uid]);
    await db.query("UPDATE public.profiles SET photo_url=$1 WHERE user_id=$2", [photo, uid]);
    await db.query("INSERT INTO public.lecturer_profiles(user_id) VALUES ($1)", [uid]);
    expect(
      (
        await db.query(
          "SELECT photo_url,status,reviewed_by FROM public.lecturer_profiles WHERE user_id=$1",
          [uid],
        )
      ).rows,
    ).toEqual([{ photo_url: photo, status: "draft", reviewed_by: null }]);
    expect(
      (await db.query("SELECT is_published FROM public.tendik_profiles WHERE user_id=$1", [uid]))
        .rows,
    ).toEqual([{ is_published: false }]);
  });
  it("foto privat akun lain ditolak dan seluruh transaksi dibatalkan", async () => {
    await expect(
      db.query("UPDATE public.profiles SET photo_url=$1 WHERE user_id=$2", [
        `${other}/00000000-0000-4000-8000-000000000002.png`,
        uid,
      ]),
    ).rejects.toThrow("Foto privat tidak sesuai");
    expect(
      (await db.query("SELECT photo_url FROM public.profiles WHERE user_id=$1", [uid])).rows,
    ).toEqual([{ photo_url: null }]);
  });
  it("pengunjung dan pengguna tidak dapat memanggil sinkronisasi tanpa penulisan yang diizinkan", async () => {
    expect(
      (
        await db.query(
          "SELECT has_function_privilege('anon', 'public.sync_linked_profile_photo()', 'EXECUTE') AS anon, has_function_privilege('authenticated', 'public.sync_linked_profile_photo()', 'EXECUTE') AS account",
        )
      ).rows,
    ).toEqual([{ anon: false, account: false }]);
  });
});
