import { createFileRoute, Link } from "@tanstack/react-router";
import { BadgeCheck, ShieldAlert } from "lucide-react";
import { PortalShell } from "@/components/portal-shell";
import { getPublicPortal } from "@/lib/portal.functions";
import { verifyLetter } from "@/lib/letters.functions";

const statusLabels: Record<string, string> = {
  approved: "Disetujui",
  completed: "Selesai",
  issued: "Diterbitkan",
  revoked: "Dibatalkan",
};

export const Route = createFileRoute("/verifikasi-surat/$code")({
  loader: async ({ params }) => {
    const code = params.code.toLowerCase();
    const [portal, result] = await Promise.all([
      getPublicPortal(),
      /^[a-f0-9]{32}$/.test(code)
        ? verifyLetter({ data: { code } })
        : Promise.resolve({ letter: null, error: null }),
    ]);
    return { portal, ...result };
  },
  head: () => ({
    meta: [
      { title: "Verifikasi Surat | FH UM Kendari" },
      {
        name: "description",
        content: "Verifikasi keaslian surat terdaftar Fakultas Hukum UM Kendari.",
      },
      { property: "og:title", content: "Verifikasi Surat | FH UM Kendari" },
      {
        property: "og:description",
        content: "Verifikasi keaslian surat terdaftar Fakultas Hukum UM Kendari.",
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
  component: VerifyPage,
});

function fmt(value: string | null) {
  if (!value) return "-";
  return (
    new Intl.DateTimeFormat("id-ID", {
      dateStyle: "long",
      timeStyle: "short",
      timeZone: "Asia/Makassar",
    }).format(new Date(value)) + " WITA"
  );
}

function VerifyPage() {
  const { portal, letter, error } = Route.useLoaderData();
  const codeParam = Route.useParams().code.toLowerCase();
  const valid = letter && letter.status !== "revoked";
  return (
    <PortalShell portal={portal} wideContainer>
      <main className="mx-auto min-h-[65vh] max-w-3xl px-3 py-12 sm:px-5">
        <p className="text-xs font-bold uppercase text-primary">Validasi dokumen</p>
        <h1 className="mt-2 text-2xl font-extrabold sm:text-3xl">Verifikasi Surat</h1>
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
                : !letter
                  ? "Surat tidak ditemukan atau kode tidak valid."
                  : valid
                    ? "Surat ini sah dan terdaftar di Fakultas Hukum UM Kendari."
                    : "Surat ini telah dibatalkan."}
            </p>
          </div>
          {letter && (
            <dl className="mt-5 grid gap-3 text-sm sm:grid-cols-[10rem_minmax(0,1fr)]">
              <dt className="font-semibold text-muted-foreground">Nomor surat</dt>
              <dd data-private="">{letter.letter_number}</dd>
              <dt className="font-semibold text-muted-foreground">Jenis</dt>
              <dd data-private="">{letter.letter_type}</dd>
              <dt className="font-semibold text-muted-foreground">Perihal</dt>
              <dd data-private="">{letter.subject}</dd>
              <dt className="font-semibold text-muted-foreground">Ditujukan kepada</dt>
              <dd data-private="">{letter.recipient_name || "-"}</dd>
              <dt className="font-semibold text-muted-foreground">Penandatangan</dt>
              <dd data-private="">
                {[letter.signer_name, letter.signer_title].filter(Boolean).join(", ") || "-"}
              </dd>
              <dt className="font-semibold text-muted-foreground">Tanggal terbit</dt>
              <dd data-private="">{fmt(letter.issued_at)}</dd>
              <dt className="font-semibold text-muted-foreground">Status</dt>
              <dd data-private="">{statusLabels[letter.status] ?? letter.status}</dd>
              <dt className="font-semibold text-muted-foreground">Kode verifikasi</dt>
              <dd className="font-mono text-xs">{codeParam}</dd>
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
