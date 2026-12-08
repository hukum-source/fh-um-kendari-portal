import { describe, expect, it } from "vitest";
import { dashboardLoadPlan, resolveDashboardLoadMenu } from "./dashboard-load-plan";
import { dashboardMenu } from "./dashboard-menu";

describe("Pemuatan dashboard sesuai menu", () => {
  it("ringkasan Super Admin tidak mengambil daftar seluruh modul", () => {
    const plan = dashboardLoadPlan("super_admin", "overview");
    expect(Object.entries(plan).filter(([, load]) => load).map(([key]) => key)).toEqual(["overview"]);
  });
  it("menu layanan Admin memuat pengajuan dan surat aktif kuliah bersama", () => {
    const plan = dashboardLoadPlan("admin", "services");
    expect(Object.entries(plan).filter(([, load]) => load).map(([key]) => key)).toEqual(["services", "studentLetters"]);
  });
  it("mahasiswa membuka layanan tanpa daftar akun atau CMS", () => {
    const plan = dashboardLoadPlan("student", "services");
    expect(Object.entries(plan).filter(([, load]) => load).map(([key]) => key)).toEqual(["services", "customServices"]);
  });
  it("surat mahasiswa tetap memuat formulir tambahan dan ruang surat", () => {
    const plan = dashboardLoadPlan("student", "student-letters");
    expect(plan.studentLetters).toBe(true);
    expect(plan.customServices).toBe(true);
  });
  it("form layanan Admin tetap memuat pengaturan surat", () => {
    expect(dashboardLoadPlan("admin", "service-catalog").studentLetters).toBe(true);
  });
  it("menu profil tidak mengambil data modul lain", () => {
    for (const role of ["super_admin", "admin", "lecturer", "tendik", "student"] as const)
      expect(Object.values(dashboardLoadPlan(role, "profile")).every((load) => !load)).toBe(true);
  });
  it("perpindahan menu mengubah hanya kebutuhan data terkait", () => {
    expect(dashboardLoadPlan("super_admin", "accounts").accounts).toBe(true);
    expect(dashboardLoadPlan("super_admin", "news").accounts).toBe(false);
    expect(dashboardLoadPlan("super_admin", "news").cms).toBe(true);
    expect(dashboardLoadPlan("super_admin", "traffic").traffic).toBe(true);
  });
  it("tendik tetap mengambil persuratan dan bukan daftar mahasiswa", () => {
    const plan = dashboardLoadPlan("tendik", "letters");
    expect(plan.letters).toBe(true);
    expect(plan.students).toBe(false);
  });
  it("menu tidak dikenal atau di luar peran kembali ke ringkasan", () => {
    const available = { ebimbingan: true, inventory: true };
    expect(resolveDashboardLoadMenu("student", "accounts", available)).toBe("overview");
    expect(resolveDashboardLoadMenu("admin", "unknown", available)).toBe("overview");
    expect(resolveDashboardLoadMenu("student", "ebimbingan", available)).toBe("ebimbingan");
  });
  it("seluruh deep link yang tersedia tetap dapat dipilih sebelum data dimuat", () => {
    for (const role of ["super_admin", "admin", "lecturer", "tendik", "student"] as const) {
      const menu = dashboardMenu(role, { accounts: true, lecturer: true, inventory: true, ebimbingan: true });
      for (const section of menu.flatMap((group) => group.sections))
        expect(resolveDashboardLoadMenu(role, section.key, { ebimbingan: true, inventory: true })).toBe(section.key);
    }
  });
});