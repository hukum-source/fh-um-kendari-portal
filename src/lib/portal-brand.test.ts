import { expect, it } from "vitest";
import { brandText, brandVisibility } from "./portal-brand";

const identity = { name: "Fakultas Hukum UM Kendari", description: "Portal Fakultas Hukum" };
it("nama web dapat diaktifkan dan dinonaktifkan tanpa mengaktifkan deskripsi", () => {
  expect(brandText({ ...identity, ...brandVisibility({ name_visible: true }) })).toEqual({
    name: identity.name,
    description: "",
  });
  expect(brandText({ ...identity, ...brandVisibility({ name_visible: false }) }).name).toBe("");
});
it("deskripsi dapat diaktifkan dan dinonaktifkan tanpa mengaktifkan nama", () => {
  expect(brandText({ ...identity, ...brandVisibility({ description_visible: true }) })).toEqual({
    name: "",
    description: identity.description,
  });
  expect(
    brandText({ ...identity, ...brandVisibility({ description_visible: false }) }).description,
  ).toBe("");
});
it("identitas lama tetap tanpa teks tambahan sampai tombol diaktifkan", () => {
  expect(brandVisibility({})).toEqual({ name_visible: false, description_visible: false });
});
