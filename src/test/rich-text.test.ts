import { describe, expect, it } from "vitest";
import { cleanBody, sanitizeRichHtml } from "@/lib/rich-text.server";

describe("sanitizeRichHtml", () => {
  it("removes scripts and javascript links but keeps formatting", () => {
    const html = sanitizeRichHtml(
      '<p style="text-align:center"><strong>a</strong><script>x()</script><a href="javascript:x">b</a></p>',
    );
    expect(html).toContain('style="text-align:center"');
    expect(html).not.toContain("script");
    expect(html).not.toContain("javascript:");
  });
  it("keeps YouTube embeds and drops other iframes", () => {
    expect(
      sanitizeRichHtml('<iframe src="https://www.youtube-nocookie.com/embed/a"></iframe>'),
    ).toContain("youtube-nocookie");
    expect(sanitizeRichHtml('<iframe src="https://evil.example/x"></iframe>')).not.toContain(
      "evil",
    );
  });
  it("leaves plain-text bodies untouched", () => {
    expect(cleanBody("Paragraf 1\n\nParagraf 2")).toBe("Paragraf 1\n\nParagraf 2");
  });
});
