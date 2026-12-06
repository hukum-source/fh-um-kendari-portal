import { describe, expect, it } from "vitest";
import { normalizeLink } from "@/lib/link-normalize";

describe("normalizeLink", () => {
  it("adds https:// when missing", () =>
    expect(normalizeLink("facebook.com/fhumk")).toBe("https://facebook.com/fhumk"));
  it("upgrades http to https", () =>
    expect(normalizeLink("http://youtube.com/@x")).toBe("https://youtube.com/@x"));
  it("keeps https links", () =>
    expect(normalizeLink(" https://tiktok.com/@x ")).toBe("https://tiktok.com/@x"));
  it("keeps internal paths", () => expect(normalizeLink("/laman/sejarah")).toBe("/laman/sejarah"));
  it("empty becomes null", () => expect(normalizeLink("  ")).toBeNull());
});
