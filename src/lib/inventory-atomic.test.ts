import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const actor = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const unit = "11111111-1111-4111-8111-111111111111";
const item = "33333333-3333-4333-8333-333333333333";
let db: PGlite;
beforeAll(async () => {
  db = new PGlite();
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA auth; CREATE SCHEMA storage;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT '${actor}'::uuid $$;
    CREATE FUNCTION public.has_role(uuid,text) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT true $$;
    CREATE TABLE public.profiles(user_id uuid PRIMARY KEY,display_name text);
    INSERT INTO public.profiles VALUES('${actor}','Petugas contoh uji');
    CREATE TABLE storage.objects(id uuid,bucket_id text,name text);
    CREATE FUNCTION public.write_audit_log() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NULL; END $$;`);
  await db.exec(readFileSync("drizzle/migrations/0046_inventory_secure_foundation.sql", "utf8"));
  await db.exec(readFileSync("drizzle/migrations/0055_inventory_photo_storage_path.sql", "utf8"));
  await db.exec(
    "GRANT USAGE ON SCHEMA auth, storage TO authenticated; GRANT SELECT,INSERT,DELETE ON storage.objects TO authenticated; ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;",
  );
  await db.exec(`INSERT INTO public.inventory_units(id,code,name,unit_type) VALUES('${unit}','CONTOH','Unit contoh uji','unit');
    INSERT INTO public.inventory_items(id,inventory_code,name,category,purchase_year,condition,ownership_type,owner_unit_id,responsible_name,recorded_by)
    VALUES('${item}','CONTOH-001','Barang contoh uji','Peralatan',2026,'good','faculty_unit','${unit}','Petugas contoh uji','${actor}');`);
}, 30000);
afterAll(async () => {
  await db?.close();
});

describe("Riwayat inventaris satu transaksi", () => {
  it("membaca alamat berkas bukan nama barang untuk mengunggah, membaca dan menghapus foto milik barang", async () => {
    await db.exec("SET ROLE authenticated;");
    try {
      const key = `${item}/front-example.png`;
      await db.query(
        "INSERT INTO storage.objects(id,bucket_id,name) VALUES(gen_random_uuid(),'inventory-files',$1)",
        [key],
      );
      expect(
        (await db.query("SELECT name FROM storage.objects WHERE name=$1", [key])).rows,
      ).toEqual([{ name: key }]);
      await expect(
        db.query(
          "INSERT INTO storage.objects(id,bucket_id,name) VALUES(gen_random_uuid(),'inventory-files','unknown/front-example.png')",
        ),
      ).rejects.toThrow("row-level security");
      expect(
        (await db.query("DELETE FROM storage.objects WHERE name=$1 RETURNING name", [key])).rows,
      ).toEqual([{ name: key }]);
    } finally {
      await db.exec("RESET ROLE;");
    }
  });
  it("membuat riwayat awal bersama barang tanpa penyimpanan kedua", async () => {
    expect(
      (
        await db.query(
          "SELECT entry_kind,condition_after FROM public.inventory_item_histories WHERE item_id=$1",
          [item],
        )
      ).rows,
    ).toEqual([{ entry_kind: "initial", condition_after: "good" }]);
  });
  it("menolak perubahan langsung tanpa alasan dan mempertahankan kondisi awal", async () => {
    await expect(
      db.query("UPDATE public.inventory_items SET condition='lost' WHERE id=$1", [item]),
    ).rejects.toThrow("Mutasi harus menggunakan prosedur");
    expect(
      (await db.query("SELECT condition FROM public.inventory_items WHERE id=$1", [item])).rows,
    ).toEqual([{ condition: "good" }]);
  });
  it("menyimpan kondisi baru dan alasan dalam transaksi yang sama", async () => {
    await db.query("SELECT public.mutate_inventory_item($1,$2::jsonb,$3)", [
      item,
      JSON.stringify({ condition: "minor_damage", operational_status: "in_repair" }),
      "Dikirim servis proyektor",
    ]);
    expect(
      (
        await db.query(
          "SELECT condition,operational_status FROM public.inventory_items WHERE id=$1",
          [item],
        )
      ).rows,
    ).toEqual([{ condition: "minor_damage", operational_status: "in_repair" }]);
    expect(
      (
        await db.query(
          "SELECT reason,condition_before,condition_after FROM public.inventory_item_histories WHERE item_id=$1 AND entry_kind='condition_location_change'",
          [item],
        )
      ).rows,
    ).toEqual([
      {
        reason: "Dikirim servis proyektor",
        condition_before: "good",
        condition_after: "minor_damage",
      },
    ]);
  });
  it("membatalkan mutasi ketika riwayat gagal disimpan", async () => {
    await db.exec(
      "CREATE FUNCTION public.reject_test_history() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Riwayat gagal uji'; END $$; CREATE TRIGGER reject_test_history BEFORE INSERT ON public.inventory_item_histories FOR EACH ROW EXECUTE FUNCTION public.reject_test_history();",
    );
    await expect(
      db.query("SELECT public.mutate_inventory_item($1,$2::jsonb,$3)", [
        item,
        JSON.stringify({ condition: "lost" }),
        "Hilang pada pengujian",
      ]),
    ).rejects.toThrow("Riwayat gagal uji");
    expect(
      (await db.query("SELECT condition FROM public.inventory_items WHERE id=$1", [item])).rows,
    ).toEqual([{ condition: "minor_damage" }]);
  });
  it("riwayat lama tidak dapat diubah", async () => {
    await expect(
      db.query("UPDATE public.inventory_item_histories SET reason='Diubah' WHERE item_id=$1", [
        item,
      ]),
    ).rejects.toThrow("Riwayat tidak dapat diubah");
  });
});
