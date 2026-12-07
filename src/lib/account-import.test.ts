import { describe, expect, it } from "vitest";
import {
  buildAccountTemplateCsv,
  buildAccountTemplateXlsx,
  evaluateAccountMatrix,
  parseAccountImportFile,
  toCreateAccountInput,
} from "./account-import";
import { workbook } from "./report-workbook";

describe("impor akun pengguna Excel dan CSV", () => {
  it("membuat template Excel (.xlsx) dan CSV yang dapat dibaca ulang", async () => {
    const csv = buildAccountTemplateCsv();
    expect(csv).toContain("Nama Lengkap");
    expect(csv).toContain("Email");
    expect(csv).toContain("Peran");
    expect(csv).toContain("Kata Sandi");

    const xlsxBytes = buildAccountTemplateXlsx();
    const copy = new Uint8Array(xlsxBytes.byteLength);
    copy.set(xlsxBytes);
    const file = new File([copy], "template.xlsx", {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const parsed = await parseAccountImportFile(file);
    expect(parsed.sheets).toHaveLength(1);
    expect(parsed.sheets[0]?.headers).toEqual([
      "Nama Lengkap",
      "Email",
      "Peran",
      "NIM",
      "NIDN",
      "Username",
      "Kata Sandi",
    ]);
  });

  it("membaca file CSV dengan pemisah titik koma dan memvalidasi peran, identitas, serta duplikasi", async () => {
    const csvContent = [
      "Nama Lengkap;Email;Peran;NIM;NIDN;Username;Kata Sandi",
      "[CONTOH] Mahasiswa Satu;mhs1@example.invalid;Mahasiswa;2026001;;ignored.user;Rahasia123",
      "[CONTOH] Dosen Satu;dosen1@example.invalid;Dosen, Admin;;00112233;dosen.admin;SandiDosen1",
      "[CONTOH] Duplikat Email;mhs1@example.invalid;Mahasiswa;2026002;;;Rahasia123",
      "[CONTOH] Sudah Ada;existing@example.invalid;Tendik;;;tendik1;Rahasia123",
      "[CONTOH] Sandi Pendek;pendek@example.invalid;Tendik;;;pendek;123",
    ].join("\n");

    const file = new File([csvContent], "users.csv", { type: "text/csv" });
    const parsed = await parseAccountImportFile(file);
    const evaluated = evaluateAccountMatrix(parsed.sheets[0]!.matrix, {
      existingAccounts: [{ email: "existing@example.invalid" }],
    });

    expect(evaluated.missingColumns).toEqual([]);
    expect(evaluated.rows).toHaveLength(5);

    const row1 = evaluated.rows[0]!;
    expect(row1.errors).toEqual([]);
    expect(toCreateAccountInput(row1)).toEqual({
      displayName: "[CONTOH] Mahasiswa Satu",
      email: "mhs1@example.invalid",
      roles: ["student"],
      nim: "2026001",
      nidn: null,
      username: null,
      password: "Rahasia123",
    });

    const row2 = evaluated.rows[1]!;
    expect(row2.errors).toEqual([]);
    expect(toCreateAccountInput(row2)).toEqual({
      displayName: "[CONTOH] Dosen Satu",
      email: "dosen1@example.invalid",
      roles: ["lecturer", "admin"],
      nim: null,
      nidn: "00112233",
      username: "dosen.admin",
      password: "SandiDosen1",
    });

    expect(evaluated.rows[2]?.errors).toContain("Email duplikat di dalam berkas.");
    expect(evaluated.rows[3]?.errors).toContain("Email sudah terdaftar.");
    expect(evaluated.rows[4]?.errors).toContain("Kata sandi minimal 6 karakter.");
  });

  it("membaca file Excel (.xlsx) berisi data pengguna serta mendukung peran dan sandi bawaan", async () => {
    const bytes = workbook([
      {
        name: "Daftar Pengguna",
        headers: ["Nama", "Email", "NIM"],
        rows: [
          ["[CONTOH] Budi", "BUDI@EXAMPLE.INVALID", "2026100"],
          ["[CONTOH] Ani", "ani@example.invalid", "2026101"],
        ],
      },
    ]);
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const file = new File([copy], "users.xlsx", {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });

    const parsed = await parseAccountImportFile(file);
    const evaluated = evaluateAccountMatrix(parsed.sheets[0]!.matrix, {
      defaultRole: "student",
      defaultPassword: "PasswordAwal2026",
    });

    expect(evaluated.missingColumns).toEqual([]);
    expect(evaluated.rows).toHaveLength(2);
    expect(evaluated.rows[0]?.errors).toEqual([]);
    expect(evaluated.rows[0]?.email).toBe("budi@example.invalid");
    expect(evaluated.rows[0]?.roles).toEqual(["student"]);
    expect(evaluated.rows[0]?.nim).toBe("2026100");
    expect(evaluated.rows[0]?.password).toBe("PasswordAwal2026");
  });

  it("menolak format .xls lama dengan pesan yang jelas", async () => {
    const file = new File(["dummy"], "legacy.xls", { type: "application/vnd.ms-excel" });
    await expect(parseAccountImportFile(file)).rejects.toThrow("Format .xls lama belum didukung");
  });

  it("mengizinkan impor tanpa kolom email jika tersedia NIM sebagai identitas masuk", async () => {
    const bytes = workbook([
      {
        name: "Mahasiswa",
        headers: ["Nama Lengkap", "NIM", "Kata Sandi"],
        rows: [
          ["[CONTOH] Mahasiswa Tanpa Email", "2026555", "Awal1234"],
          ["[CONTOH] Mahasiswa Kosong", "", "Awal1234"],
        ],
      },
    ]);
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const file = new File([copy], "mahasiswa-nim.xlsx", {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });

    const parsed = await parseAccountImportFile(file);
    const evaluated = evaluateAccountMatrix(parsed.sheets[0]!.matrix, {
      defaultRole: "student",
    });

    expect(evaluated.missingColumns).toEqual([]);
    expect(evaluated.rows).toHaveLength(2);
    expect(evaluated.rows[0]?.errors).toEqual([]);
    expect(evaluated.rows[0]?.email).toBeNull();
    expect(evaluated.rows[0]?.nim).toBe("2026555");
    expect(evaluated.rows[1]?.errors).toContain("Isi Email atau NIM sebagai identitas masuk.");
  });
});
