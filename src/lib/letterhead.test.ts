import PizZip from "pizzip";
import { expect, test } from "vitest";
import {
  absolutizeMediaUrlsInHtml,
  buildDocumentChrome,
  detectDocxOrientation,
  detectDocxOrientationFromXml,
  emptyLetterhead,
  letterheadHtml,
  letterFooterHtml,
  documentFooterCss,
  pageMarginCss,
  resolveLetterheadForOrientation,
  resolveReportBranding,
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

test("detectDocxOrientation identifies portrait and landscape Word page sizes automatically", () => {
  expect(
    detectDocxOrientationFromXml(
      '<w:document><w:body><w:sectPr><w:pgSz w:w="11906" w:h="16838"/></w:sectPr></w:body></w:document>',
    ),
  ).toBe("portrait");
  expect(
    detectDocxOrientationFromXml(
      '<w:document><w:body><w:sectPr><w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/></w:sectPr></w:body></w:document>',
    ),
  ).toBe("landscape");

  const zip = new PizZip();
  zip.file(
    "word/document.xml",
    '<w:document><w:body><w:sectPr><w:pgSz w:w="16838" w:h="11906"/></w:sectPr></w:body></w:document>',
  );
  expect(detectDocxOrientation(zip)).toBe("landscape");
});

test("simultaneous Portrait & Landscape modes automatically switch kop and footer by document orientation", () => {
  const dualKop = {
    ...emptyLetterhead,
    portrait_enabled: true,
    landscape_enabled: true,
    template_html: "<p>KOP PORTRAIT RESMI</p>",
    footer_html: "<p>FOOTER PORTRAIT RESMI</p>",
    landscape_template_html: '<p><img src="/media/home/land.png">KOP LANDSCAPE RESMI</p>',
    landscape_footer_html: "<p>FOOTER LANDSCAPE RESMI</p>",
  };

  const portraitHtml = letterheadHtml(dualKop, "https://fh.umkendari.ac.id", "portrait");
  expect(portraitHtml).toContain("KOP PORTRAIT RESMI");
  expect(portraitHtml).toContain("FOOTER PORTRAIT RESMI");
  expect(portraitHtml).not.toContain("KOP LANDSCAPE RESMI");

  const landscapeHtml = letterheadHtml(dualKop, "https://fh.umkendari.ac.id", "landscape");
  expect(landscapeHtml).toContain("KOP LANDSCAPE RESMI");
  expect(landscapeHtml).toContain("FOOTER LANDSCAPE RESMI");
  expect(landscapeHtml).toContain("https://fh.umkendari.ac.id/media/home/land.png");
  expect(landscapeHtml).not.toContain("KOP PORTRAIT RESMI");

  const reportPortrait = buildDocumentChrome(dualKop, "https://fh.umkendari.ac.id", "portrait");
  expect(reportPortrait.headHtml).toContain("KOP PORTRAIT RESMI");
  expect(reportPortrait.footerHtml).toContain("FOOTER PORTRAIT RESMI");

  const reportLandscape = buildDocumentChrome(dualKop, "https://fh.umkendari.ac.id", "landscape");
  expect(reportLandscape.headHtml).toContain("KOP LANDSCAPE RESMI");
  expect(reportLandscape.footerHtml).toContain("FOOTER LANDSCAPE RESMI");

  const brandingLandscape = resolveReportBranding(
    dualKop,
    "https://fh.umkendari.ac.id",
    "landscape",
  );
  expect(brandingLandscape.headLines).toContain("KOP LANDSCAPE RESMI");
  expect(brandingLandscape.footerLines).toContain("FOOTER LANDSCAPE RESMI");
});

test("orientation fallback respects disabled modes and isolates manual landscape kop from portrait Word kop", () => {
  const manualLandscapeWithWordPortrait = {
    ...emptyLetterhead,
    portrait_enabled: true,
    landscape_enabled: true,
    template_html: "<p>WORD PORTRAIT</p>",
    footer_html: "<p>FOOTER PORTRAIT</p>",
    landscape_line1: "MANUAL LANDSCAPE LINE 1",
    landscape_line2: "MANUAL LANDSCAPE LINE 2",
  };
  const resolvedManualLandscape = resolveLetterheadForOrientation(
    manualLandscapeWithWordPortrait,
    "landscape",
  );
  expect(resolvedManualLandscape.template_html).toBe("");
  expect(resolvedManualLandscape.line1).toBe("MANUAL LANDSCAPE LINE 1");

  const portraitOnly = resolveLetterheadForOrientation(
    {
      ...manualLandscapeWithWordPortrait,
      landscape_enabled: false,
      landscape_template_html: "<p>IGNORED LANDSCAPE</p>",
    },
    "landscape",
  );
  expect(portraitOnly.template_html).toBe("<p>WORD PORTRAIT</p>");
});

test("buildStudentLetterPdfHtml adapts to landscape F4 orientation and respects custom kop without hardcoded faculty fallback", () => {
  const html = buildStudentLetterPdfHtml({
    answers: {
      nama_mahasiswa: "Andi Pratama",
      nim: "22101001",
      program_studi: "Ilmu Hukum",
      nomor_surat: "001/TEST/2026",
      keperluan: "Beasiswa",
      kode_verifikasi: "verif123",
    },
    letterhead: {
      ...emptyLetterhead,
      portrait_enabled: true,
      landscape_enabled: true,
      template_html: "<p>KOP PORTRAIT STANDAR</p>",
      landscape_template_html: "<p>KOP LANDSCAPE KHUSUS</p>",
      landscape_footer_html: "<p>FOOTER LANDSCAPE KHUSUS</p>",
      address: "Jl. Kustom No. 5",
    },
    origin: "https://fh.umkendari.ac.id",
    createdAt: "2026-12-07T08:00:00Z",
    orientation: "landscape",
    paperSize: "F4",
  });
  expect(html).toContain("@page{size:330mm 215mm;");
  expect(html).toContain("KOP LANDSCAPE KHUSUS");
  expect(html).toContain("FOOTER LANDSCAPE KHUSUS");
  expect(html).not.toContain("KOP PORTRAIT STANDAR");
  expect(html).not.toContain("Fakultas Hukum Universitas Muhammadiyah Kendari · Jl. Kustom");
});

test("landscape footer-only fields do not clear portrait Word template_html or template_path", () => {
  const mixed = {
    ...emptyLetterhead,
    portrait_enabled: true,
    landscape_enabled: true,
    template_html: '<p><img src="/media/kop.png">KOP PORTRAIT WORD</p>',
    template_path: "11111111-1111-4111-8111-111111111111.docx",
    template_name: "kop-portrait.docx",
    footer_html: "<p>FOOTER PORTRAIT</p>",
    landscape_address: "Jl. Khusus Landscape No. 88",
  };
  const resolved = resolveLetterheadForOrientation(mixed, "landscape");
  expect(resolved.template_html).toBe('<p><img src="/media/kop.png">KOP PORTRAIT WORD</p>');
  expect(resolved.template_path).toBe("11111111-1111-4111-8111-111111111111.docx");
  expect(resolved.address).toBe("Jl. Khusus Landscape No. 88");
});

test("image-only template_html does not invent hardcoded default faculty headLines", () => {
  const imageOnlyKop = {
    ...emptyLetterhead,
    template_html: '<p><img src="/media/kop-banner.png"></p>',
  };
  const branding = resolveReportBranding(imageOnlyKop, "https://fh.umkendari.ac.id", "landscape");
  expect(branding.headLines).toEqual([]);
  expect(branding.logoUrl).toBe("https://fh.umkendari.ac.id/media/kop-banner.png");
});
