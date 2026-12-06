import { useEffect, useState, type FormEvent } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PortalShell } from "@/components/portal-shell";
import { getPublicPortal } from "@/lib/portal.functions";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/reset-password")({
  loader: () => getPublicPortal(),
  head: () => ({
    meta: [
      { title: "Atur Kata Sandi Baru | Portal FH UM Kendari" },
      {
        name: "description",
        content:
          "Atur kata sandi baru untuk akun Portal Fakultas Hukum Universitas Muhammadiyah Kendari.",
      },
      { property: "og:title", content: "Atur Kata Sandi Baru | Portal FH UM Kendari" },
      {
        property: "og:description",
        content: "Pemulihan akun Portal Fakultas Hukum Universitas Muhammadiyah Kendari.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ResetPasswordPage,
});

function ResetPasswordPage() {
  const portal = Route.useLoaderData();
  const [recoveryReady, setRecoveryReady] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    const params = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    setRecoveryReady(params.get("type") === "recovery");
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (password !== confirmation) {
      setErrorMessage("Kata sandi dan konfirmasi belum sama.");
      return;
    }
    setSaving(true);
    setErrorMessage(null);
    const { error } = await supabase.auth.updateUser({ password });
    setSaving(false);
    if (error) {
      setErrorMessage("Kata sandi belum dapat diperbarui. Buka kembali tautan pemulihan terbaru.");
      return;
    }
    setMessage("Kata sandi diperbarui.");
    await navigate({ to: "/auth", replace: true });
  }

  return (
    <PortalShell portal={portal}>
      <main className="mx-auto flex min-h-[72vh] max-w-portal items-center justify-center px-4 py-10 sm:px-6 lg:px-8">
        <section
          className="w-full max-w-md border bg-card p-6 shadow-sm sm:p-8"
          aria-labelledby="reset-title"
        >
          <p className="text-xs font-bold uppercase text-primary">Pemulihan akun</p>
          <h1 id="reset-title" className="mt-2 text-2xl font-bold text-foreground">
            Atur kata sandi baru
          </h1>
          {recoveryReady ? (
            <form className="mt-6 grid gap-4" onSubmit={(event) => void submit(event)}>
              <div className="grid gap-2">
                <Label htmlFor="new-password">Kata sandi baru</Label>
                <Input
                  id="new-password"
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="confirm-password">Ulangi kata sandi baru</Label>
                <Input
                  id="confirm-password"
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  value={confirmation}
                  onChange={(event) => setConfirmation(event.target.value)}
                  required
                />
              </div>
              {errorMessage && (
                <p role="alert" className="text-sm text-destructive">
                  {errorMessage}
                </p>
              )}
              {message && (
                <p role="status" className="text-sm text-muted-foreground">
                  {message}
                </p>
              )}
              <Button
                type="submit"
                disabled={saving}
                className="portal-gradient w-full text-primary-foreground"
              >
                {saving ? "Menyimpan…" : "Simpan kata sandi"}
              </Button>
            </form>
          ) : (
            <div className="mt-4 border-l-2 border-primary/30 bg-muted/50 px-4 py-4">
              <p className="text-sm leading-6 text-muted-foreground">
                Tautan pemulihan tidak valid atau sudah kedaluwarsa. Minta tautan baru untuk
                melanjutkan.
              </p>
              <Button asChild variant="link" className="mt-2 px-0">
                <Link to="/auth">Kembali ke halaman masuk</Link>
              </Button>
            </div>
          )}
        </section>
      </main>
    </PortalShell>
  );
}
