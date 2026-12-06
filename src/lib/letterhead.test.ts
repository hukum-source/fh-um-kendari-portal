import { expect, test } from "vitest";
import {
  emptyLetterhead,
  letterheadHtml,
  letterFooterHtml,
  documentFooterCss,
  pageMarginCss,
} from "./letterhead";
import { sanitizeRichHtml } from "./rich-text.server";
test("Word kop takes precedence over manual kop", () => {
  const result = letterheadHtml({
    ...emptyLetterhead,
    line1: "Manual kop",
    template_html: "<p>Word kop</p>",
  });
  expect(result).toContain("Word kop");
  expect(result).not.toContain("Manual kop");
});
test("export margins remain 4 4 3 3 cm", () =>
  expect(pageMarginCss).toBe("margin:4cm 3cm 3cm 4cm"));
test("preview and print include both Word header and footer", () => {
  const result = letterheadHtml({
    ...emptyLetterhead,
    template_html: "<p>Kop resmi</p>",
    footer_html: "<p>Footer resmi</p>",
  });
  expect(result).toContain('<div class="kop kop-word"><p>Kop resmi</p></div>');
  expect(result).toContain('<footer class="document-footer"><p>Footer resmi</p></footer>');
});
test("old templates without footer do not invent footer text", () =>
  expect(letterFooterHtml(emptyLetterhead)).toBe(""));
test("print reserves space for footer without adding a page", () => {
  expect(documentFooterCss).toContain("padding-bottom:2cm");
  expect(documentFooterCss).toContain("bottom:0;max-height:2cm");
});
test("imported Word content cannot persist scripts", () =>
  expect(
    sanitizeRichHtml('<p>Kop</p><script>alert(1)</script><a href="javascript:alert(1)">link</a>'),
  ).not.toContain("javascript:"));
