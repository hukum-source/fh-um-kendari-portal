import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

let db: PGlite;
const studentId = "11111111-1111-4111-8111-111111111111";
const otherStudentId = "12121212-1212-4121-8121-121212121212";
const adminId = "22222222-2222-4222-8222-222222222222";
const tendikId = "33333333-3333-4333-8333-333333333333";
const superAdminId = "99999999-9999-4999-8999-999999999999";

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    DO $$ BEGIN
      CREATE ROLE authenticated;
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    DO $$ BEGIN
      CREATE ROLE service_role;
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;
    DO $$ BEGIN
      CREATE ROLE anon;
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;

    CREATE SCHEMA IF NOT EXISTS auth;
    CREATE SCHEMA IF NOT EXISTS storage;

    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$
      SELECT nullif(current_setting('test.uid', true), '')::uuid
    $$;

    CREATE TABLE storage.objects (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      bucket_id text NOT NULL,
      name text NOT NULL
    );

    CREATE TABLE public.user_roles (
      user_id uuid NOT NULL,
      role text NOT NULL
    );

    CREATE FUNCTION public.has_role(_user_id uuid, _role text) RETURNS boolean
    LANGUAGE sql STABLE AS $$
      SELECT EXISTS (
        SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role
      )
    $$;

    CREATE FUNCTION public.write_audit_log() RETURNS trigger
    LANGUAGE plpgsql AS $$
    BEGIN
      RETURN COALESCE(NEW, OLD);
    END $$;

    CREATE TABLE public.portal_settings (
      key text PRIMARY KEY,
      value jsonb NOT NULL DEFAULT '{}'::jsonb,
      is_public boolean NOT NULL DEFAULT false,
      updated_by uuid,
      updated_at timestamptz NOT NULL DEFAULT now()
    );

    CREATE TABLE public.letter_templates (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      name text NOT NULL,
      file_path text NOT NULL,
      fields jsonb NOT NULL DEFAULT '[]'::jsonb,
      created_by uuid,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    );
    ALTER TABLE public.letter_templates ENABLE ROW LEVEL SECURITY;

    CREATE TABLE public.student_letters (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id uuid NOT NULL,
      template_id uuid REFERENCES public.letter_templates(id),
      template_name text NOT NULL DEFAULT '',
      letter_number text NOT NULL,
      answers jsonb NOT NULL DEFAULT '{}'::jsonb,
      file_path text NOT NULL DEFAULT '',
      status text NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted', 'in_review', 'approved', 'rejected')),
      admin_note text NOT NULL DEFAULT '',
      created_at timestamptz NOT NULL DEFAULT now()
    );
    ALTER TABLE public.student_letters ENABLE ROW LEVEL SECURITY;

    CREATE TABLE public.letters (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      code text NOT NULL DEFAULT '',
      direction text NOT NULL DEFAULT 'outgoing',
      letter_number text NOT NULL DEFAULT '',
      letter_type text NOT NULL DEFAULT '',
      subject text NOT NULL DEFAULT '',
      recipient_name text NOT NULL DEFAULT '',
      signer_name text NOT NULL DEFAULT '',
      signer_title text NOT NULL DEFAULT '',
      issued_at timestamptz,
      status text NOT NULL DEFAULT 'issued'
    );

    CREATE TABLE public.service_requests (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      student_id uuid NOT NULL,
      result_file_path text
    );

    CREATE TABLE public.service_catalog_submissions (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      student_id uuid NOT NULL,
      result_file_path text
    );

    INSERT INTO public.user_roles (user_id, role) VALUES
      ('${studentId}', 'student'),
      ('${otherStudentId}', 'student'),
      ('${adminId}', 'admin'),
      ('${tendikId}', 'tendik'),
      ('${superAdminId}', 'super_admin');

    GRANT USAGE ON SCHEMA public TO authenticated, service_role, anon;
    GRANT SELECT, INSERT, UPDATE, DELETE ON
      public.user_roles,
      public.portal_settings,
      public.letter_templates,
      public.student_letters,
      public.letters,
      public.service_requests,
      public.service_catalog_submissions
    TO authenticated, service_role;
  `);

  await db.exec(readFileSync("drizzle/migrations/0058_suket_aktif_overhaul.sql", "utf8"));
  await db.exec(`
    DROP POLICY IF EXISTS "Users read own or staff read all student letters" ON public.student_letters;
    CREATE POLICY "Users read own or staff read all student letters" ON public.student_letters
      FOR ALL TO authenticated
      USING (
        user_id = auth.uid()
        OR public.has_role(auth.uid(), 'admin')
        OR public.has_role(auth.uid(), 'super_admin')
      )
      WITH CHECK (
        user_id = auth.uid()
        OR public.has_role(auth.uid(), 'admin')
        OR public.has_role(auth.uid(), 'super_admin')
      );
    DROP TRIGGER IF EXISTS student_letters_prevent_self_review ON public.student_letters;
    CREATE TRIGGER student_letters_prevent_self_review
      BEFORE UPDATE ON public.student_letters
      FOR EACH ROW EXECUTE FUNCTION public.prevent_self_review();
  `);
}, 30000);

afterEach(async () => {
  await db?.exec("RESET ROLE; RESET test.uid;");
});

afterAll(async () => {
  await db?.close();
});

describe("keamanan database & RPC penomoran migrasi 0058_suket_aktif_overhaul", () => {
  it("hanya mengizinkan super_admin mengelola template suket_aktif lewat RLS", async () => {
    await db.exec(`SET ROLE authenticated; SET test.uid = '${adminId}';`);
    await expect(
      db.query(
        "INSERT INTO public.letter_templates (name, file_path, letter_category) VALUES ('Admin Suket', 'suket-aktif/a.docx', 'suket_aktif')",
      ),
    ).rejects.toThrow(/row-level security/i);

    await db.exec(`SET test.uid = '${tendikId}';`);
    await expect(
      db.query(
        "INSERT INTO public.letter_templates (name, file_path, letter_category) VALUES ('Tendik Suket', 'suket-aktif/t.docx', 'suket_aktif')",
      ),
    ).rejects.toThrow(/row-level security/i);

    // Admin tetap boleh menambah template persuratan umum
    const genRes = await db.query(
      "INSERT INTO public.letter_templates (name, file_path, letter_category) VALUES ('Template Umum', 'general/u.docx', 'general') RETURNING id",
    );
    expect(genRes.rows).toHaveLength(1);

    // Super Admin dapat menambah template suket_aktif dan hanya satu yang boleh aktif
    await db.exec(`SET test.uid = '${superAdminId}';`);
    const suketRes = await db.query(
      "INSERT INTO public.letter_templates (name, file_path, letter_category, version_number, is_active) VALUES ('Suket Resmi v1', 'suket-aktif/v1.docx', 'suket_aktif', 1, true) RETURNING id",
    );
    expect(suketRes.rows).toHaveLength(1);

    await expect(
      db.query(
        "INSERT INTO public.letter_templates (name, file_path, letter_category, version_number, is_active) VALUES ('Suket Resmi v2', 'suket-aktif/v2.docx', 'suket_aktif', 2, true)",
      ),
    ).rejects.toThrow(/unique/i);

    await db.exec("RESET ROLE;");
  });

  it("mendukung status 'revision', memblokir self-review, mengisolasi event per pemilik, dan memverifikasi surat lewat verify_letter", async () => {
    const letterId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const verifyCode = "verifycode1234567890";

    await db.query(
      `INSERT INTO public.student_letters (id, user_id, letter_number, status, verification_code, student_snapshot, signer_snapshot)
       VALUES ($1, $2, 'PENGAJUAN/2026/001', 'submitted', $3, '{"nama":"Andi"}'::jsonb, '{"name":"Dr. Dekan","title":"Dekan FH"}'::jsonb)`,
      [letterId, studentId, verifyCode],
    );

    await db.query(
      `INSERT INTO public.student_letter_events (letter_id, actor_id, actor_name, status, note)
       VALUES ($1, $2, 'Andi', 'submitted', 'Dikirim mahasiswa')`,
      [letterId, studentId],
    );

    // Sebelum disetujui, verify_letter tidak boleh memunculkan pengajuan draft/submitted
    const beforeVerify = await db.query("SELECT * FROM public.verify_letter($1)", [verifyCode]);
    expect(beforeVerify.rows).toHaveLength(0);

    // Self-review / self-revision ditolak oleh trigger prevent_self_review
    await db.exec(`SET test.uid = '${studentId}';`);
    await expect(
      db.query("UPDATE public.student_letters SET status = 'revision' WHERE id = $1", [letterId]),
    ).rejects.toThrow("petugas lain");

    // Petugas lain dapat memberi status revision lalu approved
    await db.exec(`SET test.uid = '${adminId}';`);
    await db.query("UPDATE public.student_letters SET status = 'revision' WHERE id = $1", [
      letterId,
    ]);
    await db.query(
      "UPDATE public.student_letters SET status = 'approved', letter_number = '001/KET/FH/2026' WHERE id = $1",
      [letterId],
    );

    // Setelah approved, verify_letter menampilkan keabsahan surat
    const afterVerify = await db.query("SELECT * FROM public.verify_letter($1)", [verifyCode]);
    expect(afterVerify.rows).toEqual([
      expect.objectContaining({
        letter_number: "001/KET/FH/2026",
        recipient_name: "Andi",
        signer_name: "Dr. Dekan",
        status: "issued",
      }),
    ]);

    // RLS student_letter_events: mahasiswa lain tidak dapat membaca event milik Andi
    await db.exec(`SET ROLE authenticated; SET test.uid = '${otherStudentId}';`);
    const otherEvents = await db.query(
      "SELECT * FROM public.student_letter_events WHERE letter_id = $1",
      [letterId],
    );
    expect(otherEvents.rows).toHaveLength(0);

    await db.exec(`SET test.uid = '${studentId}';`);
    const ownEvents = await db.query(
      "SELECT * FROM public.student_letter_events WHERE letter_id = $1",
      [letterId],
    );
    expect(ownEvents.rows).toHaveLength(1);

    await db.exec("RESET ROLE;");
  });

  it("mengalokasikan nomor surat keluar secara atomik dan melewati nomor yang sudah terpakai di letters maupun student_letters", async () => {
    await db.query(
      `INSERT INTO public.portal_settings (key, value) VALUES (
        'outgoing_letter_numbering',
        '[{"id":"suket","name":"Surat Aktif","letter_type":"Surat Keterangan Aktif Kuliah","code":"KET","unit_code":"II.3.AU-{ESELON}/FH","echelon_code":"1","problem_code":"A","pattern":"{NO:3}/{KODE}/{UNIT}/{MASALAH}/{TAHUN}","reset_period":"yearly","next_number":1,"last_period_key":"2026","is_active":true}]'::jsonb
      ) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
    );

    // Simulasikan nomor 001 sudah dipakai di tabel letters dan 002 di tabel student_letters
    await db.query(
      "INSERT INTO public.letters (direction, letter_number, status) VALUES ('outgoing', '001/KET/II.3.AU-1/FH/A/2026', 'issued')",
    );
    await db.query(
      "INSERT INTO public.student_letters (user_id, letter_number, status) VALUES ($1, '002/KET/II.3.AU-1/FH/A/2026', 'approved')",
      [studentId],
    );

    const alloc = await db.query<{ res: { letter_number: string; sequence_number: number } }>(
      "SELECT public.allocate_outgoing_letter_number('suket', $1, NULL, NULL, '2026-12-07T08:00:00Z') AS res",
      [superAdminId],
    );
    expect(alloc.rows[0]?.res.letter_number).toBe("003/KET/II.3.AU-1/FH/A/2026");
    expect(alloc.rows[0]?.res.sequence_number).toBe(3);

    const nextAlloc = await db.query<{ res: { letter_number: string; sequence_number: number } }>(
      "SELECT public.allocate_outgoing_letter_number('suket', $1, NULL, NULL, '2026-12-07T08:05:00Z') AS res",
      [superAdminId],
    );
    expect(nextAlloc.rows[0]?.res.letter_number).toBe("004/KET/II.3.AU-1/FH/A/2026");
  });
});
