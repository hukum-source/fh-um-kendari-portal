import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import type { PdfLetterheadFallback } from "./docx-to-pdf.server";
import type { PortalLetterheadTextFallback } from "./student-letter-document.server";
import {
  emptyLetterhead,
  resolveLetterheadForOrientation,
  type Letterhead,
  type PageOrientation,
} from "./letterhead";
import { normalizePublicMediaValue } from "./public-media-url";

function stripHtmlTags(html: string): string {
  return html
    .replace(/<\/(?:p|div|tr|li|h\d)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

function asLetterheadObject(raw: unknown): Letterhead {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return emptyLetterhead;
  const normalized = normalizePublicMediaValue(raw) as Record<string, unknown>;
  const str = (key: string) => (typeof normalized[key] === "string" ? normalized[key] : "");
  return {
    logo_url: str("logo_url"),
    line1: str("line1"),
    line2: str("line2"),
    line3: str("line3"),
    address: str("address"),
    contact: str("contact"),
    template_html: str("template_html"),
    footer_html: str("footer_html"),
    template_name: str("template_name"),
    template_path: str("template_path"),
    portrait_enabled:
      typeof normalized["portrait_enabled"] === "boolean" ? normalized["portrait_enabled"] : true,
    landscape_enabled:
      typeof normalized["landscape_enabled"] === "boolean" ? normalized["landscape_enabled"] : true,
    landscape_logo_url: str("landscape_logo_url"),
    landscape_line1: str("landscape_line1"),
    landscape_line2: str("landscape_line2"),
    landscape_line3: str("landscape_line3"),
    landscape_address: str("landscape_address"),
    landscape_contact: str("landscape_contact"),
    landscape_template_html: str("landscape_template_html"),
    landscape_footer_html: str("landscape_footer_html"),
    landscape_template_name: str("landscape_template_name"),
    landscape_template_path: str("landscape_template_path"),
  };
}

function buildTextFallbacks(resolved: Letterhead): {
  kopData: Record<string, string>;
  portalLetterhead: PortalLetterheadTextFallback;
  pdfFallback: PdfLetterheadFallback;
} {
  const hasCustomKop = Boolean(
    resolved.line1.trim() ||
    resolved.line2.trim() ||
    resolved.line3.trim() ||
    resolved.template_html?.trim() ||
    resolved.logo_url.trim() ||
    resolved.template_path?.trim(),
  );
  const line1 = resolved.line1.trim();
  const line2 =
    resolved.line2.trim() ||
    (hasCustomKop ? "" : "Fakultas Hukum Universitas Muhammadiyah Kendari");
  const line3 = resolved.line3.trim();
  const address = resolved.address.trim();
  const contact = resolved.contact.trim();
  const footerText = resolved.footer_html ? stripHtmlTags(resolved.footer_html) : "";

  return {
    kopData: {
      kop_line1: line1,
      kop_line2: line2,
      kop_line3: line3,
      kop_address: address,
      kop_contact: contact,
    },
    portalLetterhead: { line1, line2, line3, address, contact, footerText },
    pdfFallback: { line1, line2, line3, address, contact, footerText },
  };
}

export type ServerLetterheadBundle = {
  letterhead: Letterhead;
  kopData: Record<string, string>;
  portalLetterhead: PortalLetterheadTextFallback;
  pdfFallback: PdfLetterheadFallback;
  letterheadDocxBuffer: ArrayBuffer | null;
  landscapeKopData: Record<string, string>;
  landscapePortalLetterhead: PortalLetterheadTextFallback;
  landscapePdfFallback: PdfLetterheadFallback;
  landscapeLetterheadDocxBuffer: ArrayBuffer | null;
};

export type ResolvedServerLetterhead = {
  letterhead: Letterhead;
  kopData: Record<string, string>;
  portalLetterhead: PortalLetterheadTextFallback;
  pdfFallback: PdfLetterheadFallback;
  letterheadDocxBuffer: ArrayBuffer | null;
};

export function resolveServerLetterheadForOrientation(
  bundle: ServerLetterheadBundle,
  orientation: PageOrientation = "portrait",
): ResolvedServerLetterhead {
  const resolved = resolveLetterheadForOrientation(bundle.letterhead, orientation);
  const { kopData, portalLetterhead, pdfFallback } = buildTextFallbacks(resolved);
  const path = resolved.template_path?.trim() ?? "";
  let letterheadDocxBuffer: ArrayBuffer | null = null;
  if (path && path === bundle.letterhead.landscape_template_path?.trim()) {
    letterheadDocxBuffer = bundle.landscapeLetterheadDocxBuffer;
  } else if (path && path === bundle.letterhead.template_path?.trim()) {
    letterheadDocxBuffer = bundle.letterheadDocxBuffer;
  }
  return {
    letterhead: resolved,
    kopData,
    portalLetterhead,
    pdfFallback,
    letterheadDocxBuffer,
  };
}

/**
 * Reads portal Kop Surat & Footer settings plus any uploaded Kop Word (.docx)
 * (for both Portrait and Landscape orientations) so generated DOCX, PDF, and HTML
 * print outputs include complete orientation-matched header and footer.
 */
export async function readServerLetterheadBundle(
  db: SupabaseClient<Database>,
): Promise<ServerLetterheadBundle> {
  const { data, error } = await db
    .from("portal_settings")
    .select("key,value")
    .in("key", ["letterhead", "letterhead_print"]);

  if (error) {
    const fallbackKopData = {
      kop_line1: "",
      kop_line2: "Fakultas Hukum Universitas Muhammadiyah Kendari",
      kop_line3: "",
      kop_address: "",
      kop_contact: "",
    };
    const fallbackPortal = { line2: "Fakultas Hukum Universitas Muhammadiyah Kendari" };
    const fallbackPdf = { line2: "FAKULTAS HUKUM UNIVERSITAS MUHAMMADIYAH KENDARI" };
    return {
      letterhead: emptyLetterhead,
      kopData: fallbackKopData,
      portalLetterhead: fallbackPortal,
      pdfFallback: fallbackPdf,
      letterheadDocxBuffer: null,
      landscapeKopData: fallbackKopData,
      landscapePortalLetterhead: fallbackPortal,
      landscapePdfFallback: fallbackPdf,
      landscapeLetterheadDocxBuffer: null,
    };
  }

  const rows = data ?? [];
  const mainRow = rows.find((r) => r.key === "letterhead");
  const printRow = rows.find((r) => r.key === "letterhead_print");
  const letterhead = asLetterheadObject(mainRow?.value ?? printRow?.value ?? {});

  const downloadKopDocx = async (path?: string): Promise<ArrayBuffer | null> => {
    const clean = path?.trim();
    if (!clean) return null;
    try {
      const dl = await db.storage.from("letter-templates").download(clean);
      if (!dl.error && dl.data) {
        return await dl.data.arrayBuffer();
      }
    } catch {
      /* Ignore storage download failures */
    }
    return null;
  };

  const portraitPath = letterhead.template_path?.trim() ?? "";
  const landscapePath = letterhead.landscape_template_path?.trim() ?? "";
  const [rawPortraitDocx, rawLandscapeDocx] = await Promise.all([
    downloadKopDocx(portraitPath),
    landscapePath && landscapePath === portraitPath
      ? Promise.resolve<ArrayBuffer | null>(null)
      : downloadKopDocx(landscapePath),
  ]);
  const portraitDocxBuffer = rawPortraitDocx;
  const landscapeDocxBuffer =
    landscapePath && landscapePath === portraitPath ? rawPortraitDocx : rawLandscapeDocx;

  const baseBundle: ServerLetterheadBundle = {
    letterhead,
    kopData: {},
    portalLetterhead: {},
    pdfFallback: {},
    letterheadDocxBuffer: portraitDocxBuffer,
    landscapeKopData: {},
    landscapePortalLetterhead: {},
    landscapePdfFallback: {},
    landscapeLetterheadDocxBuffer: landscapeDocxBuffer,
  };

  const portraitResolved = resolveServerLetterheadForOrientation(baseBundle, "portrait");
  const landscapeResolved = resolveServerLetterheadForOrientation(baseBundle, "landscape");

  return {
    letterhead,
    kopData: portraitResolved.kopData,
    portalLetterhead: portraitResolved.portalLetterhead,
    pdfFallback: portraitResolved.pdfFallback,
    letterheadDocxBuffer: portraitDocxBuffer,
    landscapeKopData: landscapeResolved.kopData,
    landscapePortalLetterhead: landscapeResolved.portalLetterhead,
    landscapePdfFallback: landscapeResolved.pdfFallback,
    landscapeLetterheadDocxBuffer: landscapeResolved.letterheadDocxBuffer,
  };
}
