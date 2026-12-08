import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireAuth } from "@/lib/auth-mfa-middleware";
import { serviceKeys } from "./service-config";

const reportGroupSchema = z.object({
  service: z.enum(serviceKeys),
  name: z.string().min(1).max(200),
  headers: z.array(z.string().max(200)).min(1).max(50),
  rows: z.array(z.array(z.string().max(8000)).max(50)).max(2000),
});

const exportPdfInputSchema = z.object({
  groups: z.array(reportGroupSchema).min(1).max(20),
  caption: z.string().max(500).default(""),
  paperSize: z.enum(["A4", "F4"]).default("A4"),
  orientation: z.enum(["portrait", "landscape"]).default("landscape"),
});

const printChromeInputSchema = z.object({
  orientation: z.enum(["portrait", "landscape"]).default("landscape"),
});

export const exportServiceReportPdf = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => exportPdfInputSchema.parse(input))
  .handler(async ({ data }) => {
    const [{ supabaseAdmin }, { buildServerServiceReportPdf }] = await Promise.all([
      import("@/integrations/supabase/client.server"),
      import("./service-report-pdf.server"),
    ]);
    const bytes = await buildServerServiceReportPdf(supabaseAdmin, {
      groups: data.groups,
      caption: data.caption,
      paperSize: data.paperSize,
      orientation: data.orientation,
    });
    if (!bytes) return { pdfBase64: null as string | null };
    return { pdfBase64: Buffer.from(bytes).toString("base64") };
  });

export const getServiceReportPrintChrome = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) => printChromeInputSchema.parse(input))
  .handler(async ({ data }) => {
    const [{ supabaseAdmin }, { readServerReportPrintChrome }] = await Promise.all([
      import("@/integrations/supabase/client.server"),
      import("./service-report-pdf.server"),
    ]);
    const chrome = await readServerReportPrintChrome(supabaseAdmin, data.orientation);
    if (!chrome) return { headHtml: "", footerHtml: "" };
    return chrome;
  });
