import { createFileRoute, Link } from "@tanstack/react-router";
import { BadgeCheck, ShieldAlert } from "lucide-react";
import { PortalShell } from "@/components/portal-shell";
import { getPublicPortal } from "@/lib/portal.functions";
import { verifyGuidanceDocument } from "@/lib/ebimbingan.functions";

const reportTypeLabels: Record<string, string> = {
  stage_1: "Laporan Hasil Bimbingan Tahap 1",
  stage_2: "Laporan Hasil Bimbingan Tahap 2",
  completion_certificate: "Surat Keterangan Telah Melaksanakan Bimbingan",
};

const statusLabels: Record<string, string> = {
  draft: "Draf Pengajuan",
  pending_signatures: "Menunggu Pengesahan 3 Pihak",
  scanned: "Menunggu Verifikasi Arsip Final",
  valid: "Sah & Terdaftar",
  revoked: "Dibatalkan",
};

export const Route = createFileRoute("/verifikasi-bimbingan/$code")({
  loader: async ({ params }) => {
    const code = params.code.toLowerCase();
    const [portal, result] = await Promise.all([
      getPublicPortal(),
      /^[a-f0-9]{32}$/.test(code)
        ? verifyGuidanceDocument({ data: { code } })
        : Promise.resolve({ document: null, error: null }),
    ]);
    return { portal, ...result };
  },
  head: () => ({
    meta: [
      { title: "Verifikasi Dokumen E-Bimbingan | FH UM Kendari" },
      {
        name: "description",
        content:
          "Verifikasi keaslian laporan dan surat keterangan E-Bimbingan Tugas Akhir Fakultas Hukum UM Kendari.",
      },
      { property: "og:title", content: "Verifikasi Dokumen E-Bimbingan | FH UM Kendari" },
      {
        property: "og:description",
        content:
          "Verifikasi keaslian laporan dan surat keterangan E-Bimbingan Tugas Akhir Fakultas Hukum UM Kendari.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  errorComponent: () => (
    <p className="p-10 text-center">Verifikasi belum dapat dilakukan. Muat ulang halaman.</p>
  ),
  notFoundComponent: () => <p className="p-10 text-center">Halaman tidak ditemukan.</p>,
  component: VerifyGuidancePage,
});

function fmt(value: string | null) {
  if (!value) return "-";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "-";
  return (
    new Intl.DateTimeFormat("id-ID", {
      dateStyle: "long",
      timeStyle: "short",
      timeZone: "Asia/Makassar",
    }).format(d) + " WITA"
  );
}

function parseSignatureFlags(raw: unknown) {
  const list = Array.isArray(raw) ? raw : [];
  const check = (role: string) =>
    list.some(
      (item) =>
        item &&
        typeof item === "object" &&
        (item as Record<string, unknown>)["party_role"] === role &&
        Boolean((item as Record<string, unknown>)["confirmed"]),
    );
  return {
    p1: check("pembimbing_1"),
    p2: check("pembimbing_2"),
    dean: check("dekan"),
  };
}

function VerifyGuidancePage() {
  const { portal, document, error } = Route.useLoaderData();
  const valid = Boolean(document && document.status === "valid");
  const sigFlags = parseSignatureFlags(document?.signatures);

  return (
    <PortalShell portal={portal} wideContainer>
      <main className="mx-auto min-h-[65vh] max-w-3xl px-4 py-12 sm:px-6">
        <p className="text-xs font-bold uppercase text-primary">Validasi Dokumen E-Bimbingan</p>
        <h1 className="mt-2 text-2xl font-extrabold sm:text-3xl">
          Verifikasi Dokumen Bimbingan Tugas Akhir
        </h1>
        <div
          className={`mt-6 rounded-2xl border p-6 shadow-sm ${
            valid
              ? "border-emerald-300 bg-emerald-50 dark:border-emerald-500/40 dark:bg-emerald-950/30"
              : "border-destructive/40 bg-destructive/5"
          }`}
        >
          <div className="flex items-center gap-3">
            {valid ? (
              <BadgeCheck
                aria-hidden="true"
                className="size-8 shrink-0 text-emerald-700 dark:text-emerald-400"
              />
            ) : (
              <ShieldAlert aria-hidden="true" className="size-8 shrink-0 text-destructive" />
            )}
            <p className="text-lg font-bold">
              {error
                ? error
                : !document
                  ? "Dokumen E-Bimbingan tidak ditemukan atau kode tidak valid."
                  : valid
                    ? "Dokumen ini sah dan terdaftar pada sistem E-Bimbingan FH UM Kendari."
                    : document.status === "revoked"
                      ? "Dokumen ini telah dibatalkan."
                      : "Dokumen belum berstatus sah (masih dalam proses pengesahan)."}
            </p>
          </div>

          {document && (
            <dl className="mt-5 grid gap-3 text-sm sm:grid-cols-[12rem_minmax(0,1fr)]">
              <dt className="font-semibold text-muted-foreground">Nomor Dokumen</dt>
              <dd data-private="">{document.document_number}</dd>

              <dt className="font-semibold text-muted-foreground">Jenis Dokumen</dt>
              <dd>{reportTypeLabels[document.report_type] ?? document.report_type}</dd>

              <dt className="font-semibold text-muted-foreground">Nama Mahasiswa</dt>
              <dd data-private="">{document.student_name}</dd>

              {document.student_nim && (
                <>
                  <dt className="font-semibold text-muted-foreground">NIM</dt>
                  <dd data-private="">{document.student_nim}</dd>
                </>
              )}

              <dt className="font-semibold text-muted-foreground">Program Studi</dt>
              <dd>{document.study_program || "Ilmu Hukum"}</dd>

              <dt className="font-semibold text-muted-foreground">Judul Tugas Akhir</dt>
              <dd data-private="">{document.thesis_title}</dd>

              <dt className="font-semibold text-muted-foreground">Pembimbing 1</dt>
              <dd data-private="">{document.pembimbing_1_name || "-"}</dd>

              <dt className="font-semibold text-muted-foreground">Pembimbing 2</dt>
              <dd data-private="">{document.pembimbing_2_name || "-"}</dd>

              <dt className="font-semibold text-muted-foreground">Tanggal Terbit / Sah</dt>
              <dd>{fmt(document.verified_at ?? document.issued_at)}</dd>

              <dt className="font-semibold text-muted-foreground">Status Dokumen</dt>
              <dd>{statusLabels[document.status] ?? document.status}</dd>

              {document.report_type === "completion_certificate" && (
                <>
                  <dt className="font-semibold text-muted-foreground">Konfirmasi Pengesahan</dt>
                  <dd className="space-y-1 text-xs">
                    <div>Pembimbing 1: {sigFlags.p1 ? "Terkonfirmasi" : "Belum"}</div>
                    <div>Pembimbing 2: {sigFlags.p2 ? "Terkonfirmasi" : "Belum"}</div>
                    <div>Dekan: {sigFlags.dean ? "Terkonfirmasi" : "Belum"}</div>
                  </dd>
                </>
              )}
            </dl>
          )}
        </div>
        <Link to="/" className="mt-6 inline-block text-sm font-semibold text-primary">
          ← Kembali ke beranda
        </Link>
      </main>
    </PortalShell>
  );
}
