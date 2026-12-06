import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

let db: PGlite;
const uid = "00000000-0000-4000-8000-000000000001";
beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('test.uid',true),'')::uuid $$;
    CREATE TABLE public.profiles(user_id uuid, display_name text, nim text, nidn text);
    CREATE TABLE public.user_roles(user_id uuid, role text);
    CREATE FUNCTION public.has_role(u uuid,r text) RETURNS boolean LANGUAGE sql AS $$ SELECT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=u AND role=r) $$;
    CREATE TABLE public.letters(id uuid DEFAULT gen_random_uuid(),status text,recipient_name text DEFAULT '',recipient_identifier text DEFAULT '',signer_name text DEFAULT '',note text DEFAULT '');
    INSERT INTO public.profiles VALUES('${uid}','Petugas Uji','NIM-UJI',null);
    INSERT INTO public.user_roles VALUES('${uid}','admin');
  `);
  await db.exec(
    readFileSync("drizzle/migrations/0043_enforce_existing_letter_self_issuance_rule.sql", "utf8"),
  );
  await db.exec(
    `CREATE TRIGGER enforce_letter_issuer BEFORE INSERT OR UPDATE ON public.letters FOR EACH ROW EXECUTE FUNCTION public.enforce_letter_issuer(); SET test.uid='${uid}';`,
  );
}, 30000);
afterAll(async () => {
  await db?.close();
});
describe("Aturan persuratan juga berlaku untuk penulisan langsung", () => {
  it("menolak penerbitan untuk nama sendiri maupun NIM sendiri", async () => {
    await expect(
      db.query(
        "INSERT INTO public.letters(status,recipient_name) VALUES('issued',' petugas uji ')",
      ),
    ).rejects.toThrow("diri sendiri");
    await expect(
      db.query(
        "INSERT INTO public.letters(status,recipient_identifier) VALUES('issued','nim-uji')",
      ),
    ).rejects.toThrow("diri sendiri");
  });
  it("tetap mengizinkan surat untuk penerima lain", async () => {
    const result = await db.query(
      "INSERT INTO public.letters(status,recipient_name) VALUES('issued','Penerima lain') RETURNING status",
    );
    expect(result.rows).toEqual([{ status: "issued" }]);
  });
  it("menolak penggantian penerima menjadi diri sendiri", async () => {
    await expect(
      db.query(
        "UPDATE public.letters SET recipient_name='Petugas Uji' WHERE recipient_name='Penerima lain'",
      ),
    ).rejects.toThrow("diri sendiri");
  });
});
