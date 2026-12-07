import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const student = "11111111-1111-4111-8111-111111111111";
const dean = "22222222-2222-4222-8222-222222222222";
const p1 = "33333333-3333-4333-8333-333333333333";
const p2 = "44444444-4444-4444-8444-444444444444";
const admin = "55555555-5555-4555-8555-555555555555";
const other = "66666666-6666-4666-8666-666666666666";
const project = "77777777-7777-4777-8777-777777777777";
const decision = "88888888-8888-4888-8888-888888888888";
let db: PGlite;
let certificate: string;
async function act(user: string) {
  await db.query("SELECT set_config('test.actor',$1,false)", [user]);
}
async function status() {
  return (
    await db.query<{ status: string }>("SELECT status FROM guidance_projects WHERE id=$1", [
      project,
    ])
  ).rows[0]?.status;
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA auth; GRANT USAGE ON SCHEMA auth TO authenticated; CREATE SCHEMA storage; CREATE PUBLICATION supabase_realtime;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.actor',true),'')::uuid $$;
    CREATE TABLE user_roles(user_id uuid,role text);
    CREATE FUNCTION public.has_role(_user uuid,_role text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$ SELECT EXISTS(SELECT 1 FROM user_roles WHERE user_id=_user AND role=_role) $$;
    CREATE TABLE profiles(user_id uuid PRIMARY KEY,display_name text,nim text,nidn text);
    CREATE TABLE study_programs(id uuid PRIMARY KEY,name text,degree text);
    CREATE TABLE portal_settings(key text PRIMARY KEY,value jsonb,is_public boolean,updated_by uuid);
    CREATE TABLE notifications(id uuid DEFAULT gen_random_uuid(),recipient_id uuid,notification_type text,title text,body text,href text);
    CREATE TABLE audit_logs(actor_id uuid,action text,entity text,entity_id text,summary text);
    CREATE FUNCTION write_audit_log() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NULL; END $$;
    CREATE TABLE inventory_permissions(unit_id uuid);
    CREATE TABLE storage.objects(id uuid DEFAULT gen_random_uuid(),bucket_id text,name text,created_at timestamptz DEFAULT now());
    CREATE TABLE storage.buckets(id text,public boolean);
    INSERT INTO storage.buckets VALUES('guidance-files',false);`);
  for (const file of [
    "0047_guidance_private_foundation.sql",
    "0048_guidance_atomic_workflows.sql",
    "0049_guidance_storage_and_controls.sql",
    "0050_guidance_checklist_and_history.sql",
    "0051_guidance_owner_insert_visibility.sql",
  ]) {
    await db.exec(readFileSync(`drizzle/migrations/${file}`, "utf8"));
  }
  await db.exec(`INSERT INTO profiles VALUES('${student}','Mahasiswa contoh uji','CONTOH-001',NULL),('${dean}','Dekan contoh uji',NULL,NULL),('${p1}','Pembimbing 1 contoh uji',NULL,'CONTOH-101'),('${p2}','Pembimbing 2 contoh uji',NULL,'CONTOH-102'),('${admin}','Admin contoh uji',NULL,NULL),('${other}','Mahasiswa lain contoh uji',NULL,NULL);
    INSERT INTO user_roles VALUES('${student}','student'),('${other}','student'),('${dean}','lecturer'),('${p1}','lecturer'),('${p2}','lecturer'),('${admin}','super_admin');
    UPDATE portal_settings SET value='{"enabled":true}' WHERE key='ebimbingan_activation';`);
  await act(admin);
  await db.exec(
    `INSERT INTO guidance_permissions(user_id,granted_by) VALUES('${dean}','${admin}');`,
  );
  await act(student);
  await db.exec(
    `INSERT INTO guidance_projects(id,student_id,title,document_type) VALUES('${project}','${student}','Judul contoh pengujian bimbingan','Skripsi');`,
  );
  await act(dean);
  await db.exec(
    `INSERT INTO dean_decisions(id,project_id,decision_kind,pembimbing_1_id,pembimbing_2_id,reason,decided_by) VALUES('${decision}','${project}','assign_both','${p1}','${p2}','Penetapan contoh pengujian','${dean}');`,
  );
}, 30000);
afterAll(async () => {
  await db?.close();
});

describe("Transaksi E-Bimbingan dan batas akses", () => {
  it("mahasiswa dapat mengajukan proyek dan membaca hasilnya langsung melalui RLS", async () => {
    await act(student);
    await db.exec("SET ROLE authenticated;");
    try {
      const created = await db.query<{ title: string }>(
        "INSERT INTO guidance_projects(student_id,title,document_type) VALUES($1,'Pengajuan contoh melalui RLS','Skripsi') RETURNING title",
        [student],
      );
      expect(created.rows).toEqual([{ title: "Pengajuan contoh melalui RLS" }]);
      await act(other);
      expect(
        (
          await db.query(
            "SELECT id FROM guidance_projects WHERE title='Pengajuan contoh melalui RLS'",
          )
        ).rows,
      ).toHaveLength(0);
    } finally {
      await db.exec("RESET ROLE;");
    }
  });
  it("mendeteksi 17 tabel, ruang berkas privat dan prosedur yang dibutuhkan", async () => {
    expect(
      (await db.query<{ ready: boolean }>("SELECT guidance_readiness() AS ready")).rows[0]?.ready,
    ).toBe(true);
  });
  it("menolak penetapan oleh mahasiswa lalu menjalankan keputusan Dekan satu kali", async () => {
    await act(student);
    await expect(db.query("SELECT execute_guidance_decision($1)", [decision])).rejects.toThrow(
      "Akses ditolak",
    );
    await act(admin);
    expect(
      (
        await db.query<{ done: boolean }>("SELECT execute_guidance_decision($1) AS done", [
          decision,
        ])
      ).rows[0]?.done,
    ).toBe(true);
    expect(
      (
        await db.query<{ done: boolean }>("SELECT execute_guidance_decision($1) AS done", [
          decision,
        ])
      ).rows[0]?.done,
    ).toBe(false);
    expect(await status()).toBe("stage_1");
    expect(
      (
        await db.query(
          "SELECT stage_number,status FROM guidance_stages WHERE project_id=$1 ORDER BY stage_number",
          [project],
        )
      ).rows,
    ).toEqual([
      { stage_number: 1, status: "in_progress" },
      { stage_number: 2, status: "locked" },
    ]);
  });
  it("mengunci Pembimbing 2 sebelum tahap pertama divalidasi", async () => {
    await act(p2);
    await expect(
      db.query("SELECT validate_guidance_stage($1,2,'Tahap kedua selesai')", [project]),
    ).rejects.toThrow("Tahap terkunci");
    expect(await status()).toBe("stage_1");
  });
  it("menolak surat sebelum kedua tahap selesai", async () => {
    await act(student);
    await expect(db.query("SELECT request_guidance_certificate($1)", [project])).rejects.toThrow(
      "Kedua tahap belum",
    );
  });
  it("tidak mengubah tahap bila penerbitan laporan gagal", async () => {
    await db.exec(
      "CREATE FUNCTION reject_test_report() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Laporan gagal uji'; END $$; CREATE TRIGGER reject_test_report BEFORE INSERT ON guidance_reports FOR EACH ROW EXECUTE FUNCTION reject_test_report();",
    );
    await act(p1);
    await expect(
      db.query("SELECT validate_guidance_stage($1,1,'Tahap pertama selesai')", [project]),
    ).rejects.toThrow("Laporan gagal uji");
    expect(await status()).toBe("stage_1");
    expect(
      (await db.query("SELECT id FROM guidance_validations WHERE project_id=$1", [project])).rows,
    ).toHaveLength(0);
    await db.exec("DROP TRIGGER reject_test_report ON guidance_reports;");
  });
  it("menerbitkan laporan Tahap 1 dan membuka tahap kedua secara bersamaan", async () => {
    await act(p1);
    await db.query("SELECT validate_guidance_stage($1,1,'Tahap pertama selesai')", [project]);
    expect(await status()).toBe("stage_2");
    expect(
      (
        await db.query(
          "SELECT report_type,status,snapshot->>'student_name' AS name FROM guidance_reports WHERE project_id=$1",
          [project],
        )
      ).rows,
    ).toEqual([{ report_type: "stage_1", status: "valid", name: "Mahasiswa contoh uji" }]);
  });
  it("menjaga tahap yang telah divalidasi sebagai riwayat tanpa menerima revisi baru", async () => {
    await act(student);
    expect(
      (
        await db.query<{ allowed: boolean }>("SELECT guidance_stage_writer($1,1) AS allowed", [
          project,
        ])
      ).rows[0]?.allowed,
    ).toBe(false);
    expect(
      (
        await db.query<{ allowed: boolean }>("SELECT guidance_stage_writer($1,2) AS allowed", [
          project,
        ])
      ).rows[0]?.allowed,
    ).toBe(true);
  });
  it("menerbitkan laporan Tahap 2 dan menolak surat mahasiswa lain", async () => {
    await act(p2);
    await db.query("SELECT validate_guidance_stage($1,2,'Tahap kedua selesai')", [project]);
    expect(await status()).toBe("completed");
    expect(
      (
        await db.query(
          "SELECT report_type FROM guidance_reports WHERE project_id=$1 ORDER BY report_type",
          [project],
        )
      ).rows,
    ).toEqual([{ report_type: "stage_1" }, { report_type: "stage_2" }]);
    await act(other);
    await expect(db.query("SELECT request_guidance_certificate($1)", [project])).rejects.toThrow(
      "Kedua tahap",
    );
  });
  it("membuat draf surat hanya untuk mahasiswa pemilik tanpa penerbitan ganda", async () => {
    await act(student);
    await db.query("SELECT request_guidance_certificate($1)", [project]);
    const row = (
      await db.query<{ id: string; status: string }>(
        "SELECT id,status FROM guidance_reports WHERE project_id=$1 AND report_type='completion_certificate'",
        [project],
      )
    ).rows[0];
    expect(row?.status).toBe("draft");
    if (!row) throw new Error("Draf tidak ditemukan");
    certificate = row.id;
    await expect(db.query("SELECT request_guidance_certificate($1)", [project])).rejects.toThrow(
      "Surat sudah diajukan",
    );
  });
  it("mengharuskan pemeriksaan administrasi dan tiga penandatangan", async () => {
    await act(admin);
    await expect(
      db.query("SELECT process_guidance_certificate($1,'prepare','{}')", [certificate]),
    ).rejects.toThrow("Kelengkapan administrasi");
    const checked_items = [
      "Tahap Pembimbing 1 telah tervalidasi dan laporan tahap 1 tersedia",
      "Tahap Pembimbing 2 telah tervalidasi dan laporan tahap 2 tersedia",
      "Seluruh catatan revisi dosen pada dokumen telah ditindaklanjuti",
      "Kelengkapan berkas administrasi program studi terpenuhi",
    ];
    await db.query("SELECT process_guidance_certificate($1,'prepare',$2::jsonb)", [
      certificate,
      JSON.stringify({ checked_items }),
    ]);
    expect(
      (
        await db.query(
          "SELECT party_role,confirmed FROM guidance_report_signatures WHERE report_id=$1 ORDER BY party_role",
          [certificate],
        )
      ).rows,
    ).toEqual([
      { party_role: "dekan", confirmed: false },
      { party_role: "pembimbing_1", confirmed: false },
      { party_role: "pembimbing_2", confirmed: false },
    ]);
  });
  it("tidak mengesahkan surat tanpa PDF final dan konfirmasi lengkap", async () => {
    await act(admin);
    await expect(
      db.query("SELECT process_guidance_certificate($1,'finalize','{}')", [certificate]),
    ).rejects.toThrow("Tiga tanda tangan");
    await act(student);
    await expect(
      db.query("SELECT confirm_guidance_signature($1,'pembimbing_1','')", [certificate]),
    ).rejects.toThrow("Bukan penandatangan");
    for (const [signer, party] of [
      [p1, "pembimbing_1"],
      [p2, "pembimbing_2"],
      [dean, "dekan"],
    ]) {
      if (!signer || !party) throw new Error("Penandatangan tidak ditemukan");
      await act(signer);
      await db.query("SELECT confirm_guidance_signature($1,$2,'Tanda tangan manual lengkap')", [
        certificate,
        party,
      ]);
    }
    await act(admin);
    await expect(
      db.query("SELECT process_guidance_certificate($1,'finalize','{}')", [certificate]),
    ).rejects.toThrow("Tiga tanda tangan");
    const file_path = `${project}/certificates/contoh.pdf`;
    await db.query("INSERT INTO storage.objects(bucket_id,name) VALUES('guidance-files',$1)", [
      file_path,
    ]);
    await db.query("SELECT process_guidance_certificate($1,'scan',$2::jsonb)", [
      certificate,
      JSON.stringify({ file_path }),
    ]);
    await db.query("SELECT process_guidance_certificate($1,'finalize','{}')", [certificate]);
    expect(await status()).toBe("certified");
  });
  it("QR hanya memuat status dokumen dan identitas terbatas, bukan arsip privat", async () => {
    const row = (
      await db.query<{ verification_code: string }>(
        "SELECT verification_code FROM guidance_reports WHERE id=$1",
        [certificate],
      )
    ).rows[0];
    if (!row) throw new Error("Surat tidak ditemukan");
    const verified = (
      await db.query<{ student_nim: string | null; status: string }>(
        "SELECT * FROM verify_guidance_report($1)",
        [row.verification_code],
      )
    ).rows[0];
    expect(verified?.status).toBe("valid");
    expect(verified?.student_nim).toBeNull();
    expect(Object.keys(verified ?? {})).not.toContain("signed_file_path");
    expect(Object.keys(verified ?? {})).not.toContain("snapshot");
  });
  it("menolak keputusan masa depan tanpa mengubah pembimbing atau tahap", async () => {
    await act(dean);
    const inserted = await db.query<{ id: string }>(
      "INSERT INTO dean_decisions(project_id,decision_kind,pembimbing_1_id,reason,effective_at,decided_by) VALUES($1,'replace_p1',$2,'Pergantian contoh terjadwal',now()+interval '1 day',$3) RETURNING id",
      [project, p1, dean],
    );
    const id = inserted.rows[0]?.id;
    if (!id) throw new Error("Keputusan uji tidak tersimpan");
    await act(admin);
    await expect(db.query("SELECT execute_guidance_decision($1)", [id])).rejects.toThrow(
      "Keputusan belum dapat dilaksanakan",
    );
    expect(await status()).toBe("certified");
    expect(
      (
        await db.query(
          "SELECT lecturer_id FROM supervisor_assignments WHERE project_id=$1 AND stage_number=1 AND is_active",
          [project],
        )
      ).rows,
    ).toEqual([{ lecturer_id: p1 }]);
  });
  it("mengganti pembimbing tanpa menghapus riwayat atau mengulang tahap secara otomatis", async () => {
    await db.query("INSERT INTO user_roles(user_id,role) VALUES($1,'lecturer')", [other]);
    await act(dean);
    const inserted = await db.query<{ id: string }>(
      "INSERT INTO dean_decisions(project_id,decision_kind,pembimbing_1_id,reason,effective_at,decided_by) VALUES($1,'replace_p1',$2,'Pergantian contoh berlaku',now()-interval '1 second',$3) RETURNING id",
      [project, other, dean],
    );
    const id = inserted.rows[0]?.id;
    if (!id) throw new Error("Keputusan uji tidak tersimpan");
    await act(admin);
    await db.query("SELECT execute_guidance_decision($1)", [id]);
    expect(
      (
        await db.query(
          "SELECT lecturer_id,is_active,effective_to IS NOT NULL AS ended FROM supervisor_assignments WHERE project_id=$1 AND stage_number=1 ORDER BY created_at",
          [project],
        )
      ).rows,
    ).toEqual([
      { lecturer_id: p1, is_active: false, ended: true },
      { lecturer_id: other, is_active: true, ended: false },
    ]);
    expect(await status()).toBe("certified");
    expect(
      (
        await db.query(
          "SELECT cycle,status FROM guidance_stages WHERE project_id=$1 AND stage_number=1",
          [project],
        )
      ).rows,
    ).toEqual([{ cycle: 1, status: "validated" }]);
  });
  it("mengulang tahap 1 dalam siklus baru dan mengunci kembali tahap 2 tanpa menimpa laporan lama", async () => {
    await act(dean);
    const inserted = await db.query<{ id: string }>(
      "INSERT INTO dean_decisions(project_id,decision_kind,pembimbing_1_id,reason,repeat_stage,decided_by) VALUES($1,'replace_p1',$2,'Pengulangan contoh eksplisit',1,$3) RETURNING id",
      [project, other, dean],
    );
    const id = inserted.rows[0]?.id;
    if (!id) throw new Error("Keputusan uji tidak tersimpan");
    await act(admin);
    await db.query("SELECT execute_guidance_decision($1)", [id]);
    expect(await status()).toBe("stage_1");
    expect(
      (
        await db.query(
          "SELECT stage_number,cycle,status FROM guidance_stages WHERE project_id=$1 ORDER BY cycle,stage_number",
          [project],
        )
      ).rows,
    ).toEqual([
      { stage_number: 1, cycle: 1, status: "validated" },
      { stage_number: 2, cycle: 1, status: "validated" },
      { stage_number: 1, cycle: 2, status: "in_progress" },
      { stage_number: 2, cycle: 2, status: "locked" },
    ]);
    expect(
      (
        await db.query(
          "SELECT id FROM guidance_reports WHERE project_id=$1 AND report_type IN ('stage_1','stage_2') AND cycle=1",
          [project],
        )
      ).rows,
    ).toHaveLength(2);
    await act(p2);
    await expect(
      db.query("SELECT validate_guidance_stage($1,2,'Validasi terlalu awal')", [project]),
    ).rejects.toThrow("Tahap terkunci");
  });
  it("validasi siklus ulang hanya membuka siklus terbaru dan menerbitkan laporan terpisah", async () => {
    await act(other);
    await db.query("SELECT validate_guidance_stage($1,1,'Siklus kedua selesai')", [project]);
    expect(await status()).toBe("stage_2");
    expect(
      (
        await db.query(
          "SELECT cycle,status FROM guidance_stages WHERE project_id=$1 AND stage_number=2 ORDER BY cycle",
          [project],
        )
      ).rows,
    ).toEqual([
      { cycle: 1, status: "validated" },
      { cycle: 2, status: "in_progress" },
    ]);
    expect(
      (
        await db.query(
          "SELECT cycle,snapshot->>'supervisor_name' AS name FROM guidance_reports WHERE project_id=$1 AND report_type='stage_1' ORDER BY cycle",
          [project],
        )
      ).rows,
    ).toEqual([
      { cycle: 1, name: "Pembimbing 1 contoh uji" },
      { cycle: 2, name: "Mahasiswa lain contoh uji" },
    ]);
  });
});
