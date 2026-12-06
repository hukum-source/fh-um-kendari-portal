import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireAuth } from "./auth-mfa-middleware";
import { filePayload } from "./file-payload";

export const downloadPrivateFile = createServerFn({ method: "POST" })
  .middleware([requireAuth])
  .inputValidator((input) =>
    z
      .object({
        bucket: z.enum([
          "portal-files",
          "service-files",
          "lecturer-evidence",
          "lecturer-photos",
          "content-media",
        ]),
        path: z
          .string()
          .min(1)
          .max(500)
          .refine((path) => !path.includes("..") && !path.startsWith("/") && !path.includes("\\")),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    // Revalidate account existence; old bearer tokens must not survive deletion.
    const account = await context.supabase.auth.getUser();
    if (account.error || account.data.user?.id !== context.userId)
      throw new Error("Akses ditolak.");
    // Storage policies recheck current ownership and roles for this download.
    const file = await context.supabase.storage.from(data.bucket).download(data.path);
    if (file.error || !file.data) throw new Error("Berkas tidak tersedia atau akses ditolak.");
    return filePayload(file.data, data.path.split("/").at(-1) || "dokumen");
  });
