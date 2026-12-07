import { describe, expect, it } from "vitest";
import {
  formatAgendaBadgeParts,
  resolvePublicationTime,
  toWitaInputValue,
  witaInputToIso,
} from "@/lib/portal-dates";

describe("Waktu portal", () => {
  it("mengubah waktu formulir WITA menjadi UTC dengan selisih delapan jam", () => {
    expect(witaInputToIso("2026-12-04T21:08")).toBe("2026-12-04T13:08:00.000Z");
  });

  it("menampilkan batas hari WITA dengan benar pada formulir", () => {
    expect(toWitaInputValue("2026-12-04T16:30:00.000Z")).toBe("2026-12-05T00:30");
  });

  it("menolak format waktu yang tidak lengkap", () => {
    expect(() => witaInputToIso("04/12/2026 21:08")).toThrow(
      "Format tanggal dan waktu belum valid.",
    );
  });

  it("memecah tanggal agenda menjadi badge WITA huruf kapital", () => {
    expect(formatAgendaBadgeParts("2026-08-01T01:00:00.000Z")).toEqual({
      day: "1",
      monthShort: "AGU",
      year: "2026",
    });
    expect(formatAgendaBadgeParts("2026-08-01T16:30:00.000Z")).toEqual({
      day: "2",
      monthShort: "AGU",
      year: "2026",
    });
    expect(formatAgendaBadgeParts("invalid")).toEqual({
      day: "—",
      monthShort: "",
      year: "",
    });
  });
});

describe("Waktu penerbitan", () => {
  it("menghapus waktu terbit saat konten menjadi draf", () => {
    expect(
      resolvePublicationTime("draft", "2026-12-01T00:00:00.000Z", "2026-12-04T13:08:00.000Z"),
    ).toBeNull();
  });

  it("mempertahankan waktu terbit pertama saat konten diperbarui", () => {
    expect(
      resolvePublicationTime("published", "2026-12-01T00:00:00.000Z", "2026-12-04T13:08:00.000Z"),
    ).toBe("2026-12-01T00:00:00.000Z");
  });

  it("mengisi waktu server saat pertama kali diterbitkan", () => {
    expect(resolvePublicationTime("published", null, "2026-12-04T13:08:00.000Z")).toBe(
      "2026-12-04T13:08:00.000Z",
    );
  });
  it("uses the chosen publish time, past or future, over the earlier one", () => {
    expect(
      resolvePublicationTime(
        "published",
        "2026-12-01T00:00:00.000Z",
        "2026-12-04T13:08:00.000Z",
        "2031-01-01T00:00:00.000Z",
      ),
    ).toBe("2031-01-01T00:00:00.000Z");
    expect(
      resolvePublicationTime(
        "published",
        null,
        "2026-12-04T13:08:00.000Z",
        "2019-05-01T02:00:00.000Z",
      ),
    ).toBe("2019-05-01T02:00:00.000Z");
  });
  it("accepts years beyond 9999", () => {
    expect(witaInputToIso("10234-01-01T08:00")).toBe(
      new Date("+010234-01-01T00:00:00.000Z").toISOString(),
    );
  });
});
