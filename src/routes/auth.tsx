import { useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Eye, EyeOff, LoaderCircle, MailCheck, UserRoundPlus } from "lucide-react";
import { LovableMark } from "@lovable.dev/cloud-auth-js/react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PortalShell } from "@/components/portal-shell";
import { getPublicPortal } from "@/lib/portal.functions";
import { signInWithIdentifier } from "@/lib/auth.functions";
import { lovable } from "@/integrations/lovable/index";
import { supabase } from "@/integrations/supabase/client";

type AuthMode = "signin" | "signup" | "forgot" | "confirm";

export const Route = createFileRoute("/auth")({
  validateSearch: (search: Record<string, unknown>): { service?: string } => (typeof search["service"] === "string" && ["judul-skripsi", "cek-plagiasi", "validasi-jurnal"].includes(search["service"]) ? { service: search["service"] } : {}),
  loader: () => getPublicPortal(),
  head: () => ({
    meta: [
      { title: "Masuk dan Daftar | Portal FH UM Kendari" },
      { name: "description", content: "Masuk atau daftar sebagai mahasiswa pada Portal Fakultas Hukum Universitas Muhammadiyah Kendari." },
      { property: "og:title", content: "Masuk dan Daftar | Portal FH UM Kendari" },
      { property: "og:description", content: "Akses akun Portal Fakultas Hukum Universitas Muhammadiyah Kendari." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  const portal = Route.useLoaderData();
  const [mode, setMode] = useState<AuthMode>("signin");
  const [identifier, setIdentifier] = useState("");
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [nim, setNim] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [working, setWorking] = useState(false);
  const signIn = useServerFn(signInWithIdentifier);
  const navigate = useNavigate();
  const { service } = Route.useSearch();
  const afterLogin = () => service ? navigate({ to: "/layanan/$slug", params: { slug: service }, replace: true }) : navigate({ to: "/dashboard", replace: true });

  function changeMode(nextMode: AuthMode) {
    setMode(nextMode);
    setMessage(null);
    setErrorMessage(null);
  }

  async function submitSignIn(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setWorking(true);
    setErrorMessage(null);
    setMessage(null);
    try {
      const result = await signIn({ data: { identifier, password } });
      if (!result.session || result.error) {
        setErrorMessage("Identitas atau kata sandi tidak valid.");
        return;
      }
      const { error } = await supabase.auth.setSession(result.session);
      if (error) {
        setErrorMessage("Identitas atau kata sandi tidak valid.");
        return;
      }
      await afterLogin();
    } catch {
      setErrorMessage("Identitas atau kata sandi tidak valid.");
    } finally {
      setWorking(false);
    }
  }

  async function submitSignUp(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setWorking(true);
    setErrorMessage(null);
    setMessage(null);
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        emailRedirectTo: window.location.origin,
        data: {
          display_name: displayName.trim(),
          nim: nim.trim(),
        },
      },
    });
    setWorking(false);
    if (error || !data.user) {
      setErrorMessage("Pendaftaran belum berhasil. Periksa kembali data dan coba lagi.");
      return;
    }
    if (data.session === null) {
      setMessage("Pendaftaran diterima. Periksa email untuk mengonfirmasi akun sebelum masuk. NIM menunggu verifikasi petugas.");
      setMode("signin");
      setIdentifier(email.trim());
      return;
    }
    await afterLogin();
  }

  async function submitPasswordReset(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setWorking(true);
    setErrorMessage(null);
    setMessage(null);
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    setWorking(false);
    if (error) {
      setErrorMessage("Permintaan belum dapat diproses. Periksa alamat email dan coba lagi.");
      return;
    }
    setMessage("Jika akun sesuai, tautan pemulihan kata sandi akan dikirim ke email tersebut.");
  }

  async function submitConfirmation(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setWorking(true);
    setErrorMessage(null);
    setMessage(null);
    const { error } = await supabase.auth.resend({
      type: "signup",
      email: email.trim(),
      options: { emailRedirectTo: window.location.origin },
    });
    setWorking(false);
    if (error) {
      setErrorMessage("Tautan konfirmasi belum dapat dikirim. Silakan coba beberapa saat lagi.");
      return;
    }
    setMessage("Jika akun memerlukan konfirmasi, tautan baru akan dikirim ke email tersebut.");
  }

  async function signInWithProvider(provider: "google" | "lovable") {
    setWorking(true);
    setErrorMessage(null);
    const result = await lovable.auth.signInWithOAuth(provider, {
      redirect_uri: window.location.origin,
    });
    setWorking(false);
    if (result.error) {
      setErrorMessage("Masuk dengan layanan tersebut belum berhasil. Silakan coba lagi.");
      return;
    }
    if (result.redirected) return;
    await afterLogin();
  }

  return (
    <PortalShell portal={portal}>
      <main className="mx-auto flex min-h-[72vh] max-w-portal items-center justify-center px-4 py-10 sm:px-6 lg:px-8">
        <section className="w-full max-w-md border bg-card p-6 shadow-sm sm:p-8" aria-labelledby="auth-title">
          <div className="mb-7">
            <p className="text-xs font-bold uppercase text-primary">Akun portal</p>
            <h1 id="auth-title" className="mt-2 text-2xl font-bold text-foreground">
              {mode === "signup" ? "Daftar akun mahasiswa" : mode === "forgot" ? "Lupa kata sandi" : mode === "confirm" ? "Konfirmasi email" : "Masuk"}
            </h1>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              {mode === "signup"
                ? "Pendaftaran membuat akun mahasiswa. NIM akan diverifikasi oleh petugas."
                : mode === "forgot"
                  ? "Masukkan email akun untuk menerima tautan pemulihan."
                  : mode === "confirm"
                    ? "Masukkan email akun untuk menerima tautan konfirmasi baru."
                    : "Gunakan email, username, NIM, atau NIDN yang terdaftar."}
            </p>
          </div>

          {mode === "signin" && (
            <form className="grid gap-4" onSubmit={(event) => void submitSignIn(event)}>
              <div className="grid gap-2">
                <Label htmlFor="login-identifier">Email, username, NIM, atau NIDN</Label>
                <Input
                  id="login-identifier"
                  autoComplete="username"
                  value={identifier}
                  onChange={(event) => setIdentifier(event.target.value)}
                  required
                />
              </div>
              <div className="grid gap-2">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="login-password">Kata sandi</Label>
                  <Button type="button" variant="link" size="sm" className="h-auto px-0" onClick={() => changeMode("forgot")}>
                    Lupa kata sandi?
                  </Button>
                </div>
                <div className="relative">
                  <Input
                    id="login-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    className="pr-11"
                    required
                  />
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    aria-label={showPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
                    className="absolute right-0 top-0"
                    onClick={() => setShowPassword((visible) => !visible)}
                  >
                    {showPassword ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
                  </Button>
                </div>
              </div>
              {errorMessage && <p role="alert" className="text-sm text-destructive">{errorMessage}</p>}
              {message && <p role="status" className="text-sm text-muted-foreground">{message}</p>}
              <Button type="submit" disabled={working} className="portal-gradient mt-1 w-full text-primary-foreground">
                {working && <LoaderCircle aria-hidden="true" className="animate-spin" />}
                Masuk
              </Button>
              <Button type="button" variant="link" size="sm" className="h-auto" onClick={() => { setEmail(identifier.includes("@") ? identifier : ""); changeMode("confirm"); }}>
                Email belum terkonfirmasi?
              </Button>
            </form>
          )}

          {mode === "signup" && (
            <form className="grid gap-4" onSubmit={(event) => void submitSignUp(event)}>
              <div className="grid gap-2">
                <Label htmlFor="signup-name">Nama lengkap</Label>
                <Input id="signup-name" autoComplete="name" value={displayName} maxLength={120} onChange={(event) => setDisplayName(event.target.value)} required />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="signup-nim">NIM</Label>
                <Input id="signup-nim" autoComplete="off" value={nim} maxLength={32} onChange={(event) => setNim(event.target.value)} required />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="signup-email">Email</Label>
                <Input id="signup-email" type="email" autoComplete="email" value={email} maxLength={254} onChange={(event) => setEmail(event.target.value)} required />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="signup-password">Kata sandi</Label>
                <div className="relative">
                  <Input
                    id="signup-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    value={password}
                    minLength={8}
                    onChange={(event) => setPassword(event.target.value)}
                    className="pr-11"
                    required
                  />
                  <Button type="button" size="icon" variant="ghost" aria-label={showPassword ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"} className="absolute right-0 top-0" onClick={() => setShowPassword((visible) => !visible)}>
                    {showPassword ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
                  </Button>
                </div>
              </div>
              {errorMessage && <p role="alert" className="text-sm text-destructive">{errorMessage}</p>}
              {message && <p role="status" className="flex items-start gap-2 text-sm text-muted-foreground"><MailCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />{message}</p>}
              <Button type="submit" disabled={working} className="portal-gradient mt-1 w-full text-primary-foreground">
                {working ? <LoaderCircle aria-hidden="true" className="animate-spin" /> : <UserRoundPlus aria-hidden="true" />}
                Daftar sebagai mahasiswa
              </Button>
            </form>
          )}

          {mode === "forgot" && (
            <form className="grid gap-4" onSubmit={(event) => void submitPasswordReset(event)}>
              <div className="grid gap-2">
                <Label htmlFor="reset-email">Email akun</Label>
                <Input id="reset-email" type="email" autoComplete="email" value={email} maxLength={254} onChange={(event) => setEmail(event.target.value)} required />
              </div>
              {errorMessage && <p role="alert" className="text-sm text-destructive">{errorMessage}</p>}
              {message && <p role="status" className="text-sm text-muted-foreground">{message}</p>}
              <Button type="submit" disabled={working} className="portal-gradient w-full text-primary-foreground">
                {working && <LoaderCircle aria-hidden="true" className="animate-spin" />}
                Kirim tautan pemulihan
              </Button>
            </form>
          )}

          {mode === "confirm" && (
            <form className="grid gap-4" onSubmit={(event) => void submitConfirmation(event)}>
              <div className="grid gap-2">
                <Label htmlFor="confirm-email">Email akun</Label>
                <Input id="confirm-email" type="email" autoComplete="email" value={email} maxLength={254} onChange={(event) => setEmail(event.target.value)} required />
              </div>
              {errorMessage && <p role="alert" className="text-sm text-destructive">{errorMessage}</p>}
              {message && <p role="status" className="flex items-start gap-2 text-sm text-muted-foreground"><MailCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />{message}</p>}
              <Button type="submit" disabled={working} className="portal-gradient w-full text-primary-foreground">
                {working && <LoaderCircle aria-hidden="true" className="animate-spin" />}
                Kirim ulang konfirmasi
              </Button>
            </form>
          )}

          {mode === "signin" && (
            <div className="mt-6 border-t pt-5">
              <p className="mb-3 text-center text-xs text-muted-foreground">Atau lanjutkan dengan</p>
              <div className="grid gap-2">
                <Button type="button" variant="outline" className="w-full" disabled={working} onClick={() => void signInWithProvider("google")}>
                  <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24">
                    <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
                    <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z" />
                    <path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z" />
                    <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z" />
                  </svg>
                  Lanjutkan dengan Google
                </Button>
                <Button type="button" variant="outline" className="w-full" disabled={working} onClick={() => void signInWithProvider("lovable")}>
                  <LovableMark className="size-[18px]" />
                  Lanjutkan dengan Lovable
                </Button>
              </div>
            </div>
          )}

          <div className="mt-6 border-t pt-5 text-center text-sm text-muted-foreground">
            {mode === "signup" ? (
              <span>Sudah memiliki akun? <Button type="button" variant="link" className="h-auto px-1" onClick={() => changeMode("signin")}>Masuk</Button></span>
            ) : mode === "forgot" || mode === "confirm" ? (
              <Button type="button" variant="link" className="h-auto px-1" onClick={() => changeMode("signin")}>Kembali ke masuk</Button>
            ) : (
              <span>Belum memiliki akun? <Button type="button" variant="link" className="h-auto px-1" onClick={() => changeMode("signup")}>Daftar mahasiswa</Button></span>
            )}
          </div>
        </section>
      </main>
    </PortalShell>
  );
}