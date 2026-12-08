import { describe, expect, it } from "vitest";
import { trimTrailingEmptyBlocks } from "./letterhead";

describe("trimTrailingEmptyBlocks", () => {
  it("removes trailing empty Word paragraphs that create a blank page", () => {
    expect(trimTrailingEmptyBlocks("<p>Isi</p><p></p><p>&nbsp;</p><p><br /></p>\n")).toBe("<p>Isi</p>");
  });
  it("keeps content paragraphs", () => {
    expect(trimTrailingEmptyBlocks("<p>A</p><p>B</p>")).toBe("<p>A</p><p>B</p>");
  });
});
