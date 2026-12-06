import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/rich-text-editor", () => ({
  RichTextEditor: () => null,
}));

import { slugify } from "@/components/content-editor-page";

describe("slugify", () => {
  it("strips trailing hyphens when a long title is truncated at 120 characters", () => {
    const longTitle = `${"a".repeat(119)} berita tambahan yang panjang sekali`;
    const slug = slugify(longTitle);
    expect(slug.length).toBeLessThanOrEqual(120);
    expect(slug).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    expect(slug).toBe("a".repeat(119));
  });
});
