import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import type { PdfLetterheadFallback } from "./docx-to-pdf.server";
import type { PortalLetterheadTextFallback } from "./student-letter-document.server";
import { emptyLetterhead, type Letterhead } from "./letterhead";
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
  return {
    logo_url: typeof normalized["logo_url"] === "string" ? normalized["logo_url"] : "",
    line1: typeof normalized["line1"] === "string" ? normalized["line1"] : "",
    line2: typeof normalized["line2"] === "string" ? normalized["line2"] : "",
    line3: typeof normalized["line3"] === "string" ? normalized["line3"] : "",
    address: typeof normalized["address"] === "string" ? normalized["address"] : "",
    contact: typeof normalized["contact"] === "string" ? normalized["contact"] : "",
    template_html:
      typeof normalized["template_html"] === "string" ? normalized["template_html"] : "",
    footer_html: typeof normalized["footer_html"] === "string" ? normalized["footer_html"] : "",
    template_name:
      typeof normalized["template_name"] === "string" ? normalized["template_name"] : "",
    template_path:
      typeof normalized["template_path"] === "string" ? normalized["template_path"] : "",
  };
}

export type ServerLetterheadBundle = {
  letterhead: Letterhead;
  kopData: Record<string, string>;
  portalLetterhead: PortalLetterheadTextFallback;
  pdfFallback: PdfLetterheadFallback;
  letterheadDocxBuffer: ArrayBuffer | null;
};

/**
 * Reads portal Kop Surat & Footer settings plus any uploaded Kop Word (.docx)
 * so generated DOCX, PDF, and HTML print outputs include complete header and footer.
 */
export async function readServerLetterheadBundle(
  db: SupabaseClient<Database>,
): Promise<ServerLetterheadBundle> {
  const { data, error } = await db
    .from("portal_settings")
    .select("key,value")
    .in("key", ["letterhead", "letterhead_print"]);

  if (error) {
    return {
      letterhead: emptyLetterhead,
      kopData: {
        kop_line1: "",
        kop_line2: "Fakultas Hukum Universitas Muhammadiyah Kendari",
        kop_line3: "",
        kop_address: "",
        kop_contact: "",
      },
      portalLetterhead: { line2: "Fakultas Hukum Universitas Muhammadiyah Kendari" },
      pdfFallback: { line2: "FAKULTAS HUKUM UNIVERSITAS MUHAMMADIYAH KENDARI" },
      letterheadDocxBuffer: null,
    };
  }

  const rows = data ?? [];
  const mainRow = rows.find((r) => r.key === "letterhead");
  const printRow = rows.find((r) => r.key === "letterhead_print");
  const letterhead = asLetterheadObject(mainRow?.value ?? printRow?.value ?? {});

  const line1 = letterhead.line1.trim();
  const line2 = letterhead.line2.trim() || "Fakultas Hukum Universitas Muhammadiyah Kendari";
  const line3 = letterhead.line3.trim();
  const address = letterhead.address.trim();
  const contact = letterhead.contact.trim();
  const footerText = letterhead.footer_html ? stripHtmlTags(letterhead.footer_html) : "";

  let letterheadDocxBuffer: ArrayBuffer | null = null;
  if (letterhead.template_path) {
    try {
      const dl = await db.storage.from("letter-templates").download(letterhead.template_path);
      if (!dl.error && dl.data) {
        letterheadDocxBuffer = await dl.data.arrayBuffer();
      }
    } catch {
      letterheadDocxBuffer = null;
    }
  }

  return {
    letterhead,
    kopData: {
      kop_line1: line1,
      kop_line2: line2,
      kop_line3: line3,
      kop_address: address,
      kop_contact: contact,
    },
    portalLetterhead: { line1, line2, line3, address, contact },
    pdfFallback: { line1, line2, line3, address, contact, footerText },
    letterheadDocxBuffer,
  };
}
