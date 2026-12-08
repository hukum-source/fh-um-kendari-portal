import { useEffect, useState, type FormEvent } from "react";
import { Check, KeyRound, LoaderCircle, ShieldCheck, ShieldOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";

export function AccountSecurity() {
  const [factorId, setFactorId] = useState<string | null>(null);
  const [pendingFactorId, setPendingFactorId] = useState<string | null>(null);
  const [qrCode, setQrCode] = useState("");
  const [secret, setSecret] = useState("");
  const [enrollCode, setEnrollCode] = useState("");
  const [disableCode, setDisableCode] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [passwordTotpCode, setPasswordTotpCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function refreshFactors() {
    const { data, error: factorError } = await supabase.auth.mfa.listFactors();
    if (factorError) throw factorError;
    const verified = data.totp.find((factor) => factor.status === "verified");
    setFactorId(verified?.id ?? null);
  }

  useEffect(() => {
    let active = true;
    void supabase.auth.mfa.listFactors().then(({ data, error: factorError }) => {
      if (!active) return;
      if (factorError) {
        setError("Status autentikasi dua faktor belum dapat diperiksa.");
      } else {
        const verified = data.totp.find((factor) => factor.status === "verified");
        setFactorId(verified?.id ?? null);
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  async function beginEnrollment() {
    setWorking(true);
    setError(null);
    setMessage(null);
    try {
      const { data, error: enrollError } = await supabase.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: "Authenticator",
      });
      if (enrollError) throw enrollError;
      setPendingFactorId(data.id);
      setQrCode(data.totp.qr_code);
      setSecret(data.totp.secret);
      setEnrollCode("");
    } catch {
      setError("Penyiapan 2FA belum berhasil. Silakan coba lagi.");
    } finally {
      setWorking(false);
    }
  }

  async function cancelEnrollment() {
    if (!pendingFactorId) return;
    setWorking(true);
    try {
      const { error: unenrollError } = await supabase.auth.mfa.unenroll({
        factorId: pendingFactorId,
      });
      if (unenrollError) throw unenrollError;
      setPendingFactorId(null);
      setQrCode("");
      setSecret("");
      setMessage("Penyiapan 2FA dibatalkan.");
    } catch {
      setError("Penyiapan 2FA belum dapat dibatalkan. Silakan coba lagi.");
    } finally {
      setWorking(false);
    }
  }

  async function verifyEnrollment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!pendingFactorId || !/^\d{6,8}$/.test(enrollCode.trim())) {
      setError("Masukkan kode autentikator yang valid.");
      return;
    }
    setWorking(true);
    setError(null);
    setMessage(null);
    try {
      const { data: challenge, error: challengeError } = await supabase.auth.mfa.challenge({
        factorId: pendingFactorId,
      });
      if (challengeError) throw challengeError;
      const { error: verifyError } = await supabase.auth.mfa.verify({
        factorId: pendingFactorId,
        challengeId: challenge.id,
        code: enrollCode.trim(),
      });
      if (verifyError) throw verifyError;
      setFactorId(pendingFactorId);
      setPendingFactorId(null);
      setQrCode("");
      setSecret("");
      setEnrollCode("");
      setMessage("Autentikasi dua faktor berhasil diaktifkan.");
    } catch {
      setError(
        "Kode tidak valid atau sudah kedaluwarsa. Periksa aplikasi autentikator dan coba lagi.",
      );
    } finally {
      setWorking(false);
    }
  }

  async function disableTwoFactor(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!factorId || !/^\d{6,8}$/.test(disableCode.trim())) {
      setError("Masukkan kode autentikator untuk menonaktifkan 2FA.");
      return;
    }
    setWorking(true);
    setError(null);
    setMessage(null);
    try {
      const { error: verifyError } = await supabase.auth.mfa.challengeAndVerify({
        factorId,
        code: disableCode.trim(),
      });
      if (verifyError) throw verifyError;
      const { error: unenrollError } = await supabase.auth.mfa.unenroll({ factorId });
      if (unenrollError) throw unenrollError;
      await supabase.auth.refreshSession();
      await refreshFactors();
      setDisableCode("");
      setMessage("Autentikasi dua faktor telah dinonaktifkan.");
    } catch {
      setError("Kode autentikator tidak valid atau 2FA belum dapat dinonaktifkan.");
    } finally {
      setWorking(false);
    }
  }

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setMessage(null);
    if (newPassword.length < 8) {
      setError("Kata sandi baru minimal 8 karakter.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("Konfirmasi kata sandi baru tidak cocok.");
      return;
    }
    setWorking(true);
    try {
      const { data: userData, error: userError } = await supabase.auth.getUser();
      const email = userData.user?.email;
      if (userError || !email) throw new Error("Akun tidak dapat diverifikasi.");
      const { error: reauthError } = await supabase.auth.signInWithPassword({
        email,
        password: currentPassword,
      });
      if (reauthError) throw new Error("Kata sandi saat ini tidak sesuai.");
      if (factorId) {
        if (!/^\d{6,8}$/.test(passwordTotpCode.trim()))
          throw new Error("Kode autentikator diperlukan untuk mengubah kata sandi.");
        const { error: mfaError } = await supabase.auth.mfa.challengeAndVerify({
          factorId,
          code: passwordTotpCode.trim(),
        });
        if (mfaError) throw new Error("Kode autentikator tidak valid.");
      }
      const { error: updateError } = await supabase.auth.updateUser({ password: newPassword });
      if (updateError) throw updateError;
      setCurrentPassword("");
      setPasswordTotpCode("");
      setNewPassword("");
      setConfirmPassword("");
      setMessage("Kata sandi berhasil diperbarui.");
    } catch (changeError) {
      setError(
        changeError instanceof Error && changeError.message === "Kata sandi saat ini tidak sesuai."
          ? changeError.message
          : "Kata sandi belum dapat diubah. Periksa kembali kata sandi saat ini dan coba lagi.",
      );
    } finally {
      setWorking(false);
    }
  }

  return (
    <section className="border-t pt-8" aria-labelledby="account-security-title">
      <div className="mb-5 flex items-center gap-3">
        <span className="flex size-10 items-center justify-center rounded-sm bg-soft-red text-primary">
          <ShieldCheck aria-hidden="true" className="size-5" />
        </span>
        <div>
          <h2 id="account-security-title" className="text-lg font-bold text-foreground">
            Keamanan akun
          </h2>
          <p className="text-sm text-muted-foreground">
            Kelola verifikasi dua langkah dan kata sandi akun Anda.
          </p>
        </div>
      </div>

      <div className="mb-8 grid max-w-2xl gap-4 rounded-xl border p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="font-semibold text-foreground">Autentikasi dua faktor (2FA)</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Gunakan aplikasi autentikator seperti Google Authenticator atau Microsoft
              Authenticator untuk menghasilkan kode sekali pakai.
            </p>
          </div>
          {factorId ? (
            <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-primary">
              <Check className="size-4" /> Aktif
            </span>
          ) : (
            <span className="shrink-0 text-xs text-muted-foreground">Nonaktif</span>
          )}
        </div>
        {loading ? (
          <p className="text-sm text-muted-foreground">Memeriksa status 2FA…</p>
        ) : factorId ? (
          <form className="grid gap-3" onSubmit={(event) => void disableTwoFactor(event)}>
            <p className="text-sm text-muted-foreground">
              Untuk menonaktifkan 2FA, masukkan kode terbaru dari aplikasi autentikator.
            </p>
            <div className="grid gap-2">
              <Label htmlFor="disable-2fa-code">Kode autentikator</Label>
              <Input
                id="disable-2fa-code"
                value={disableCode}
                onChange={(event) =>
                  setDisableCode(event.target.value.replace(/\D/g, "").slice(0, 8))
                }
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="123456"
                required
              />
            </div>
            <div>
              <Button type="submit" variant="outline" disabled={working || disableCode.length < 6}>
                {working ? <LoaderCircle className="animate-spin" /> : <ShieldOff />} Nonaktifkan
                2FA
              </Button>
            </div>
          </form>
        ) : pendingFactorId ? (
          <form className="grid gap-3" onSubmit={(event) => void verifyEnrollment(event)}>
            <p className="text-sm text-muted-foreground">
              Pindai QR Code berikut dengan aplikasi autentikator, lalu masukkan kode yang muncul
              untuk menyelesaikan aktivasi.
            </p>
            {qrCode && (
              <div className="flex justify-center rounded-lg bg-white p-3">
                <img
                  src={qrCode}
                  alt="QR Code untuk mengaktifkan autentikasi dua faktor"
                  decoding="async"
                  className="size-48 max-w-full"
                />
              </div>
            )}
            <div className="grid gap-2">
              <Label htmlFor="2fa-secret">Kunci manual jika QR tidak dapat dipindai</Label>
              <Input
                id="2fa-secret"
                value={secret}
                readOnly
                onFocus={(event) => event.currentTarget.select()}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="enable-2fa-code">Kode dari aplikasi autentikator</Label>
              <Input
                id="enable-2fa-code"
                value={enrollCode}
                onChange={(event) =>
                  setEnrollCode(event.target.value.replace(/\D/g, "").slice(0, 8))
                }
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="123456"
                required
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                type="submit"
                disabled={working || enrollCode.length < 6}
                className="portal-gradient text-primary-foreground"
              >
                {working ? <LoaderCircle className="animate-spin" /> : <ShieldCheck />} Verifikasi
                dan aktifkan
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={working}
                onClick={() => void cancelEnrollment()}
              >
                Batalkan
              </Button>
            </div>
          </form>
        ) : (
          <div>
            <Button
              type="button"
              disabled={working}
              onClick={() => void beginEnrollment()}
              className="portal-gradient text-primary-foreground"
            >
              {working ? <LoaderCircle className="animate-spin" /> : <ShieldCheck />} Aktifkan 2FA
            </Button>
          </div>
        )}
      </div>

      <form
        className="grid max-w-2xl gap-4 rounded-xl border p-4"
        onSubmit={(event) => void changePassword(event)}
      >
        <div className="flex items-center gap-2">
          <KeyRound className="size-5 text-primary" />
          <h3 className="font-semibold text-foreground">Ganti kata sandi</h3>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="current-password">Kata sandi saat ini</Label>
          <Input
            id="current-password"
            type="password"
            autoComplete="current-password"
            value={currentPassword}
            onChange={(event) => setCurrentPassword(event.target.value)}
            required
          />
        </div>
        {factorId && (
          <div className="grid gap-2">
            <Label htmlFor="password-totp-code">Kode autentikator 2FA</Label>
            <Input
              id="password-totp-code"
              value={passwordTotpCode}
              onChange={(event) =>
                setPasswordTotpCode(event.target.value.replace(/\D/g, "").slice(0, 8))
              }
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="123456"
              required
            />
            <p className="text-xs text-muted-foreground">
              Verifikasi tambahan diperlukan karena 2FA aktif.
            </p>
          </div>
        )}
        <div className="grid gap-2">
          <Label htmlFor="new-password">Kata sandi baru</Label>
          <Input
            id="new-password"
            type="password"
            autoComplete="new-password"
            minLength={8}
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
            required
          />
          <p className="text-xs text-muted-foreground">Minimal 8 karakter.</p>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="confirm-new-password">Konfirmasi kata sandi baru</Label>
          <Input
            id="confirm-new-password"
            type="password"
            autoComplete="new-password"
            minLength={8}
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            required
          />
        </div>
        <div>
          <Button
            type="submit"
            disabled={working || !currentPassword || !newPassword || !confirmPassword}
          >
            {working ? <LoaderCircle className="animate-spin" /> : <KeyRound />} Simpan kata sandi
            baru
          </Button>
        </div>
      </form>

      {(message || error) && (
        <p
          role={error ? "alert" : "status"}
          className={`mt-4 text-sm ${error ? "text-destructive" : "text-muted-foreground"}`}
        >
          {error ?? message}
        </p>
      )}
    </section>
  );
}
