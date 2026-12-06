import { expect, test } from "vitest";
import { canManageTendik, tendikSchema, readTendikRecords } from "./tendik-schema";
test("Admin can manage tendik profiles", () => expect(canManageTendik(["admin"])).toBe(true));
test("Super Admin can manage tendik profiles", () =>
  expect(canManageTendik(["super_admin"])).toBe(true));
test.each(["lecturer", "student", "tendik"])("%s cannot manage tendik profiles", (role) =>
  expect(canManageTendik([role])).toBe(false),
);
test("visitors cannot manage tendik profiles", () => expect(canManageTendik([])).toBe(false));
test.each(["certification", "award", "external_education", "training", "other"])(
  "profile retains a %s record",
  (category) => {
    const record = {
      id: "67c2f718-9c62-4a33-a732-2326c00e6a19",
      category,
      title: "Kegiatan uji",
      institution: "Instansi uji",
      year: "2026",
      notes: "Catatan uji",
    };
    const profile = tendikSchema.parse({
      slug: "uji",
      full_name: "Uji",
      position: "",
      unit: "",
      education: "",
      bio: "",
      photo_url: null,
      is_published: false,
      career_records: [record],
    });
    expect(profile.career_records).toEqual([record]);
  },
);
test("old empty profiles have no career records", () =>
  expect(readTendikRecords(null)).toEqual([]));
