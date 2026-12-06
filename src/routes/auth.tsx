import { useCallback, useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, Eye, EyeOff, LoaderCircle, MailCheck, UserRoundPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PortalLogo } from "@/components/portal-logo";
import { getPublicPortal } from "@/lib/portal.functions";
import { signInWithIdentifier } from "@/lib/auth.functions";
import { useAuthSession } from "@/lib/auth-session";
import { supabase } from "@/integrations/supabase/client";

type AuthMode = "signin" | "signup" | "forgot" | "confirm";

export const Route = createFileRoute("/auth")({
  validateSearch: (search: Record<string, unknown>): { service?: string; mfa?: string } => {
    const raw = typeof search["service"] === "string" ? search["service"].trim().toLowerCase() : "";
    const mfa = search["mfa"] === "1" ? "1" : undefined;
    return {
      ...(raw && raw.length <= 80 && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(raw) ? { service: raw } : {}),
      ...(mfa ? { mfa } : {}),
    };
  },
  loader: () => getPublicPortal(),
  head: () => ({
    meta: [
      { title: "Masuk dan Daftar | Portal FH UM Kendari" },
      {
        name: "description",
        content:
          "Masuk atau daftar sebagai mahasiswa pada Portal Fakultas Hukum Universitas Muhammadiyah Kendari.",
      },
      { property: "og:title", content: "Masuk dan Daftar | Portal FH UM Kendari" },
      {
        property: "og:description",
        content: "Akses akun Portal Fakultas Hukum Universitas Muhammadiyah Kendari.",
      },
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
  const { service, mfa } = Route.useSearch();
  const { session } = useAuthSession();
  const [awaitingMfaRedirect, setAwaitingMfaRedirect] = useState(mfa === "1");
  const afterLogin = useCallback(
    () =>
      service
        ? navigate({ to: "/layanan/$slug", params: { slug: service }, replace: true })
        : navigate({ to: "/dashboard", replace: true }),
    [navigate, service],
  );

  useEffect(() => {
    if (!awaitingMfaRedirect || !session) return;
    let active = true;
    void supabase.auth.mfa.getAuthenticatorAssuranceLevel().then(({ data, error }) => {
      if (!active || error) return;
      if (data.currentLevel === "aal2" || data.nextLevel !== "aal2") {
        setAwaitingMfaRedirect(false);
        void afterLogin();
      }
    });
    return () => {
      active = false;
    };
  }, [afterLogin, awaitingMfaRedirect, session]);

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
        setErrorMessage(result.error ?? "Identitas atau kata sandi tidak valid.");
        return;
      }
      const { error } = await supabase.auth.setSession(result.session);
      if (error) {
        setErrorMessage(
          "Sesi masuk gagal disimpan di browser. Pastikan penyimpanan browser aktif, lalu coba lagi.",
        );
        return;
      }
      const { data: aalData } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (aalData?.currentLevel === "aal1" && aalData.nextLevel === "aal2") {
        setAwaitingMfaRedirect(true);
        return;
      }
      await afterLogin();
    } catch {
      setErrorMessage("Terjadi gangguan saat memproses permintaan masuk. Silakan coba lagi.");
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
      email: email.trim().toLowerCase(),
      password,
      options: {
        emailRedirectTo: window.location.origin,
        data: {
          display_name: displayName.trim(),
          nim: nim.trim().toUpperCase(),
        },
      },
    });
    setWorking(false);
    if (error || !data.user) {
      setErrorMessage("Pendaftaran belum berhasil. Periksa kembali data dan coba lagi.");
      return;
    }
    if (data.session === null) {
      setMessage(
        "Pendaftaran diterima. Periksa email untuk mengonfirmasi akun sebelum masuk. NIM menunggu verifikasi petugas.",
      );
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

  const portalName = portal.identity?.name || "Portal Fakultas Hukum UM Kendari";

  return (
    <main className="flex min-h-screen w-full items-center justify-center bg-muted/40 px-4 py-10 sm:px-6">
      <div className="w-full max-w-md space-y-4">
        <div>
          <Button asChild variant="outline" size="sm" className="rounded-full bg-card shadow-xs">
            <Link to="/">
              <ArrowLeft aria-hidden="true" /> Kembali ke beranda
            </Link>
          </Button>
        </div>

        <section
          className="overflow-hidden rounded-2xl border bg-card shadow-lg"
          aria-labelledby="auth-title"
        >
          <div aria-hidden="true" className="portal-gradient h-1.5 w-full" />
          <div className="p-6 sm:p-8">
            <div className="mb-6 border-b pb-5 text-center">
              <Link
                to="/"
                aria-label={`${portalName}, beranda`}
                className="inline-flex max-w-52 flex-col items-center"
              >
                <PortalLogo
                  src={portal.identity?.logo_url ?? null}
                  className="mx-auto max-h-12 sm:max-h-14 object-center"
                />
              </Link>
            </div>

            <div className="mb-7">
              <p className="text-xs font-bold uppercase text-primary">Akun portal</p>
              <h1 id="auth-title" className="mt-2 text-2xl font-bold text-foreground">
                {mode === "signup"
                  ? "Daftar akun mahasiswa"
                  : mode === "forgot"
                    ? "Lupa kata sandi"
                    : mode === "confirm"
                      ? "Konfirmasi email"
                      : "Masuk"}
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
                    <Button
                      type="button"
                      variant="link"
                      size="sm"
                      className="h-auto px-0"
                      onClick={() => changeMode("forgot")}
                    >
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
                  disabled={working}
                  className="portal-gradient mt-1 w-full text-primary-foreground"
                >
                  {working && <LoaderCircle aria-hidden="true" className="animate-spin" />}
                  Masuk
                </Button>
                <Button
                  type="button"
                  variant="link"
                  size="sm"
                  className="h-auto"
                  onClick={() => {
                    setEmail(identifier.includes("@") ? identifier : "");
                    changeMode("confirm");
                  }}
                >
                  Email belum terkonfirmasi?
                </Button>
              </form>
            )}

            {mode === "signup" && (
              <form className="grid gap-4" onSubmit={(event) => void submitSignUp(event)}>
                <div className="grid gap-2">
                  <Label htmlFor="signup-name">Nama lengkap</Label>
                  <Input
                    id="signup-name"
                    autoComplete="name"
                    value={displayName}
                    maxLength={120}
                    onChange={(event) => setDisplayName(event.target.value)}
                    required
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="signup-nim">NIM</Label>
                  <Input
                    id="signup-nim"
                    autoComplete="off"
                    value={nim}
                    maxLength={32}
                    onChange={(event) => setNim(event.target.value)}
                    required
                  />
                </div>
                <div className="grid gap-2">
                  <Label htmlFor="signup-email">Email</Label>
                  <Input
                    id="signup-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    maxLength={254}
                    onChange={(event) => setEmail(event.target.value)}
                    required
                  />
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
                {errorMessage && (
                  <p role="alert" className="text-sm text-destructive">
                    {errorMessage}
                  </p>
                )}
                {message && (
                  <p role="status" className="flex items-start gap-2 text-sm text-muted-foreground">
                    <MailCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />
                    {message}
                  </p>
                )}
                <Button
                  type="submit"
                  disabled={working}
                  className="portal-gradient mt-1 w-full text-primary-foreground"
                >
                  {working ? (
                    <LoaderCircle aria-hidden="true" className="animate-spin" />
                  ) : (
                    <UserRoundPlus aria-hidden="true" />
                  )}
                  Daftar sebagai mahasiswa
                </Button>
              </form>
            )}

            {mode === "forgot" && (
              <form className="grid gap-4" onSubmit={(event) => void submitPasswordReset(event)}>
                <div className="grid gap-2">
                  <Label htmlFor="reset-email">Email akun</Label>
                  <Input
                    id="reset-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    maxLength={254}
                    onChange={(event) => setEmail(event.target.value)}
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
                  disabled={working}
                  className="portal-gradient w-full text-primary-foreground"
                >
                  {working && <LoaderCircle aria-hidden="true" className="animate-spin" />}
                  Kirim tautan pemulihan
                </Button>
              </form>
            )}

            {mode === "confirm" && (
              <form className="grid gap-4" onSubmit={(event) => void submitConfirmation(event)}>
                <div className="grid gap-2">
                  <Label htmlFor="confirm-email">Email akun</Label>
                  <Input
                    id="confirm-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    maxLength={254}
                    onChange={(event) => setEmail(event.target.value)}
                    required
                  />
                </div>
                {errorMessage && (
                  <p role="alert" className="text-sm text-destructive">
                    {errorMessage}
                  </p>
                )}
                {message && (
                  <p role="status" className="flex items-start gap-2 text-sm text-muted-foreground">
                    <MailCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />
                    {message}
                  </p>
                )}
                <Button
                  type="submit"
                  disabled={working}
                  className="portal-gradient w-full text-primary-foreground"
                >
                  {working && <LoaderCircle aria-hidden="true" className="animate-spin" />}
                  Kirim ulang konfirmasi
                </Button>
              </form>
            )}

            <div className="mt-6 border-t pt-5 text-center text-sm text-muted-foreground">
              {mode === "signup" ? (
                <span>
                  Sudah memiliki akun?{" "}
                  <Button
                    type="button"
                    variant="link"
                    className="h-auto px-1"
                    onClick={() => changeMode("signin")}
                  >
                    Masuk
                  </Button>
                </span>
              ) : mode === "forgot" || mode === "confirm" ? (
                <Button
                  type="button"
                  variant="link"
                  className="h-auto px-1"
                  onClick={() => changeMode("signin")}
                >
                  Kembali ke masuk
                </Button>
              ) : (
                <span>
                  Belum memiliki akun?{" "}
                  <Button
                    type="button"
                    variant="link"
                    className="h-auto px-1"
                    onClick={() => changeMode("signup")}
                  >
                    Daftar mahasiswa
                  </Button>
                </span>
              )}
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
