import { expect, test } from "vitest";
import {
  absolutizeMediaUrlsInHtml,
  buildDocumentChrome,
  emptyLetterhead,
  letterheadHtml,
  letterFooterHtml,
  documentFooterCss,
  pageMarginCss,
} from "./letterhead";
import { sanitizeRichHtml } from "./rich-text.server";
import { buildStudentLetterPdfHtml } from "./student-letter-pdf";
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
test("absolutizeMediaUrlsInHtml converts relative media URLs to origin", () => {
  const resolved = absolutizeMediaUrlsInHtml(
    '<img src="/media/portal/logo.png"><img src="/api/public/media/footer.png">',
    "https://fh.umkendari.ac.id/",
  );
  expect(resolved).toContain('src="https://fh.umkendari.ac.id/media/portal/logo.png"');
  expect(resolved).toContain('src="https://fh.umkendari.ac.id/api/public/media/footer.png"');
});
test("buildStudentLetterPdfHtml excludes internal kop metadata, duplicate keperluan, and ugly borders", () => {
  const html = buildStudentLetterPdfHtml({
    answers: {
      nama: "Andi Pratama",
      nim: "22101001",
      program_studi: "Ilmu Hukum",
      keperluan: "Pengajuan Beasiswa",
      kop_line1: "INTERNAL",
      kop_address: "Jl Internal",
    },
    letterhead: {
      ...emptyLetterhead,
      template_html: '<img src="/media/kop.png"><p>KOP RESMI</p>',
      footer_html: "<p>Footer Resmi</p>",
    },
    origin: "https://fh.umkendari.ac.id",
    createdAt: "2026-12-06T08:00:00Z",
  });
  expect(html).toContain('<base href="https://fh.umkendari.ac.id/">');
  expect(html).toContain('src="https://fh.umkendari.ac.id/media/kop.png"');
  expect(html).toContain("Footer Resmi");
  expect(html).not.toContain("Kop line1");
  expect(html).not.toContain("Kop address");
  expect(html.match(/Pengajuan Beasiswa/g)?.length ?? 0).toBe(1);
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
test("buildDocumentChrome places logo in head and address/contact in footer cleanly", () => {
  const chrome = buildDocumentChrome(
    {
      logo_url: "/media/portal/logo.png",
      line1: "UNIVERSITAS MUHAMMADIYAH KENDARI",
      line2: "FAKULTAS HUKUM",
      line3: "",
      address: "Jl. KH. Ahmad Dahlan No. 10 Kendari",
      contact: "Email: fh@umkendari.ac.id",
    },
    "https://fh.umkendari.ac.id",
    "landscape",
  );
  expect(chrome.headHtml).toContain('class="kop"');
  expect(chrome.headHtml).toContain('data-report-kop="landscape"');
  expect(chrome.headHtml).toContain("https://fh.umkendari.ac.id/media/portal/logo.png");
  expect(chrome.headHtml).not.toContain("Jl. KH. Ahmad Dahlan No. 10 Kendari");
  expect(chrome.footerHtml).toContain('class="document-footer"');
  expect(chrome.footerHtml).toContain("Jl. KH. Ahmad Dahlan No. 10 Kendari");
  expect(chrome.footerHtml).toContain("Email: fh@umkendari.ac.id");
});
test("Word kop reports force eager image loading and normalize table cell styling", () => {
  const chrome = buildDocumentChrome(
    {
      ...emptyLetterhead,
      template_html:
        '<table><tr><td><img src="/api/public/media/home/logo.png" loading="lazy" decoding="async"></td><td><p>KOP WORD</p></td></tr></table>',
      footer_html:
        '<p><img src="/api/public/media/home/footer.png" loading="lazy" decoding="async">Footer Word</p>',
    },
    "https://fh.umkendari.ac.id",
    "landscape",
  );
  expect(chrome.headHtml).toContain('loading="eager"');
  expect(chrome.headHtml).toContain('decoding="sync"');
  expect(chrome.headHtml).not.toContain('loading="lazy"');
  expect(chrome.footerHtml).toContain('loading="eager"');
  expect(chrome.footerHtml).not.toContain('loading="lazy"');
});
