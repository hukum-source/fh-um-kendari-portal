import { describe, expect, it } from "vitest";
import { dashboardMenu } from "./dashboard-menu";

const available = { accounts: true, lecturer: true };
describe("susunan dashboard sesuai peran", () => {
  it("menyatukan pengajuan dan surat aktif kuliah mahasiswa dalam satu menu", () => {
    const menu = dashboardMenu("student", available);
    expect(menu.map((item) => item.key)).toEqual(["overview", "services", "files", "profile"]);
    expect(menu.find((item) => item.key === "services")?.sections.map((item) => item.key)).toEqual([
      "services",
      "student-letters",
    ]);

    const menuWithEbimbingan = dashboardMenu("student", { ...available, ebimbingan: true });
    expect(menuWithEbimbingan.map((item) => item.key)).toEqual([
      "overview",
      "services",
      "files",
      "ebimbingan",
      "profile",
    ]);
    expect(menuWithEbimbingan.find((item) => item.key === "ebimbingan")?.label).toBe(
      "Bimbingan Saya",
    );
  });
  it("menempatkan profil akademik dosen sebelum berkas dan profil akun", () => {
    expect(dashboardMenu("lecturer", available).map((item) => item.key)).toEqual([
      "overview",
      "lecturers",
      "files",
      "profile",
    ]);

    const menuWithEbimbingan = dashboardMenu("lecturer", { ...available, ebimbingan: true });
    expect(menuWithEbimbingan.map((item) => item.key)).toEqual([
      "overview",
      "lecturers",
      "files",
      "ebimbingan",
      "profile",
    ]);
    expect(menuWithEbimbingan.find((item) => item.key === "ebimbingan")?.label).toBe(
      "E-Bimbingan Tugas Akhir",
    );
  });
  it("mempertahankan hanya tugas administrasi yang tersedia untuk tendik", () => {
    expect(
      dashboardMenu("tendik", available).flatMap((item) =>
        item.sections.map((section) => section.key),
      ),
    ).toEqual(["overview", "letters", "letter-numbering", "announcements", "files", "profile"]);
  });
  it("menggabungkan direktori dan pengaturan layanan admin tanpa kehilangan modul", () => {
    const menu = dashboardMenu("admin", available);
    expect(menu.find((item) => item.key === "letters")?.sections.map((item) => item.key)).toEqual([
      "letters",
      "letter-numbering",
      "letterhead",
    ]);
    expect(menu.find((item) => item.key === "lecturers")?.sections.map((item) => item.key)).toEqual(
      ["lecturers", "tendik"],
    );
    expect(menu.find((item) => item.key === "services")?.sections.map((item) => item.key)).toEqual([
      "services",
      "service-catalog",
    ]);
    expect(menu.flatMap((item) => item.sections.map((section) => section.key))).toContain(
      "students",
    );
    expect(menu.flatMap((item) => item.sections.map((section) => section.key))).not.toContain(
      "accounts",
    );
    expect(menu.flatMap((item) => item.sections.map((section) => section.key))).not.toContain(
      "suket-templates",
    );
    expect(new Set(menu.flatMap((item) => item.sections.map((section) => section.key))).size).toBe(
      20,
    );
  });
  it("mempertahankan modul sistem super admin tanpa duplikasi", () => {
    const keys = dashboardMenu("super_admin", available).flatMap((item) =>
      item.sections.map((section) => section.key),
    );
    expect(keys).toEqual(
      expect.arrayContaining([
        "students",
        "accounts",
        "traffic",
        "audit",
        "backup",
        "suket-templates",
      ]),
    );
    expect(new Set(keys).size).toBe(25);
    expect(keys.length).toBe(25);

    const withEbimbingan = dashboardMenu("super_admin", { ...available, ebimbingan: true }).map(
      (item) => item.key,
    );
    expect(withEbimbingan).toEqual([
      "overview",
      "services",
      "ebimbingan",
      "letters",
      "announcements",
      "news",
      "partners",
      "lecturers",
      "students",
      "files",
      "home",
      "accounts",
      "traffic",
      "backup",
      "profile",
    ]);
  });
  it("tidak menambah modul pada akun tanpa peran", () => {
    expect(dashboardMenu(null, available).map((item) => item.key)).toEqual(["overview"]);
  });

  it("menampilkan menu Inventaris Kampus hanya jika available.inventory bernilai true", () => {
    const tendikNoInv = dashboardMenu("tendik", available).flatMap((g) =>
      g.sections.map((s) => s.key),
    );
    expect(tendikNoInv).not.toContain("inventory");

    const tendikWithInv = dashboardMenu("tendik", { ...available, inventory: true }).flatMap((g) =>
      g.sections.map((s) => s.key),
    );
    expect(tendikWithInv).toContain("inventory");
  });
});
