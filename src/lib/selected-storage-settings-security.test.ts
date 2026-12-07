import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const caller = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const ownedUnit = "11111111-1111-4111-8111-111111111111";
const otherUnit = "22222222-2222-4222-8222-222222222222";
let db: PGlite;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE ROLE authenticated; CREATE ROLE anon;
    CREATE SCHEMA auth; CREATE SCHEMA storage;
    GRANT USAGE ON SCHEMA auth, storage TO authenticated, anon;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
      SELECT nullif(current_setting('test.actor', true),'')::uuid
    $$;
    CREATE TABLE user_roles(user_id uuid, role text);
    CREATE FUNCTION has_role(uid uuid, wanted text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
      SELECT EXISTS(SELECT 1 FROM user_roles WHERE user_id=uid AND role=wanted)
    $$;
    CREATE TABLE guidance_permissions(user_id uuid, is_active boolean, valid_until timestamptz);
    CREATE FUNCTION is_guidance_dean(uid uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
      SELECT EXISTS(SELECT 1 FROM guidance_permissions WHERE user_id=uid AND is_active AND (valid_until IS NULL OR valid_until>=now()))
    $$;
    CREATE TABLE supervisor_assignments(lecturer_id uuid, effective_from timestamptz);
    CREATE TABLE guidance_settings(id integer);
    GRANT SELECT ON guidance_settings, supervisor_assignments TO authenticated, anon;
    ALTER TABLE guidance_settings ENABLE ROW LEVEL SECURITY;
    CREATE POLICY guidance_settings_read ON guidance_settings FOR SELECT TO authenticated USING(true);
    INSERT INTO guidance_settings VALUES(1);
    CREATE TABLE inventory_permissions(user_id uuid, unit_id uuid, role text, is_active boolean);
    CREATE FUNCTION inventory_can_read_unit(wanted uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
      SELECT has_role(auth.uid(),'super_admin') OR EXISTS(
        SELECT 1 FROM inventory_permissions WHERE user_id=auth.uid() AND is_active
        AND (role IN ('reader','inventory_admin') OR (role='unit_officer' AND unit_id=wanted)))
    $$;
    CREATE TABLE inventory_items(id uuid,owner_unit_id uuid);
    GRANT SELECT ON inventory_items TO authenticated;
    ALTER TABLE inventory_items ENABLE ROW LEVEL SECURITY;
    CREATE POLICY inventory_items_read ON inventory_items TO authenticated USING(inventory_can_read_unit(owner_unit_id));
    INSERT INTO inventory_items VALUES('${ownedUnit}','${ownedUnit}'),('${otherUnit}','${otherUnit}');
    CREATE TABLE storage.objects(name text,bucket_id text);
    GRANT SELECT ON storage.objects TO authenticated, anon;
    ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
    CREATE POLICY inventory_files_read ON storage.objects FOR SELECT TO authenticated USING(bucket_id='inventory-files');
    INSERT INTO storage.objects VALUES('${ownedUnit}/front.png','inventory-files'),('${otherUnit}/front.png','inventory-files'),('unknown/front.png','inventory-files'),('${ownedUnit}/private.pdf','other-bucket');
  `);
  await db.exec(
    readFileSync("drizzle/migrations/0057_scope_guidance_settings_inventory_reads.sql", "utf8"),
  );
}, 30000);
afterAll(async () => {
  await db?.close();
});

async function readAs(role: "authenticated" | "anon", query: string) {
  await db.query("SELECT set_config('test.actor',$1,false)", [role === "anon" ? "" : caller]);
  await db.exec(`SET ROLE ${role}`);
  try {
    return (await db.query(query)).rows;
  } finally {
    await db.exec("RESET ROLE");
  }
}

describe("Selected settings and inventory read policies", () => {
  it("denies anonymous and unrelated signed-in users settings and files", async () => {
    for (const role of ["anon", "authenticated"] as const) {
      expect(await readAs(role, "SELECT * FROM guidance_settings")).toEqual([]);
      expect(await readAs(role, "SELECT * FROM storage.objects")).toEqual([]);
    }
  });
  it.each(["student", "lecturer", "super_admin"])("preserves settings for %s", async (role) => {
    await db.query("INSERT INTO user_roles VALUES($1,$2)", [caller, role]);
    try {
      expect(await readAs("authenticated", "SELECT * FROM guidance_settings")).toEqual([{ id: 1 }]);
    } finally {
      await db.exec("DELETE FROM user_roles");
    }
  });
  it("allows current dean permissions but denies expired permissions", async () => {
    await db.query("INSERT INTO guidance_permissions VALUES($1,true,now()+interval '1 day')", [
      caller,
    ]);
    expect(await readAs("authenticated", "SELECT * FROM guidance_settings")).toEqual([{ id: 1 }]);
    await db.exec("UPDATE guidance_permissions SET valid_until=now()-interval '1 day'");
    expect(await readAs("authenticated", "SELECT * FROM guidance_settings")).toEqual([]);
  });
  it("restricts unit officers to their unit and revokes inactive access", async () => {
    await db.query("INSERT INTO inventory_permissions VALUES($1,$2,'unit_officer',true)", [
      caller,
      ownedUnit,
    ]);
    expect(await readAs("authenticated", "SELECT name FROM storage.objects")).toEqual([
      { name: `${ownedUnit}/front.png` },
    ]);
    await db.exec("UPDATE inventory_permissions SET is_active=false");
    expect(await readAs("authenticated", "SELECT name FROM storage.objects")).toEqual([]);
  });
  it("preserves authorized cross-unit readers while denying orphan and other-bucket files", async () => {
    await db.query("INSERT INTO inventory_permissions VALUES($1,NULL,'reader',true)", [caller]);
    expect(await readAs("authenticated", "SELECT name FROM storage.objects ORDER BY name")).toEqual(
      [{ name: `${ownedUnit}/front.png` }, { name: `${otherUnit}/front.png` }],
    );
  });
});
