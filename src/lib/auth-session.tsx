import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
  type FormEvent,
} from "react";
import { useRouter } from "@tanstack/react-router";
import type { Session } from "@supabase/supabase-js";
import { LoaderCircle, ShieldCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type AuthSessionState = { session: Session | null; ready: boolean };
const AuthSessionContext = createContext<AuthSessionState | null>(null);

function MfaChallengeGate() {
  const [factorId, setFactorId] = useState("");
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();

  useEffect(() => {
    let active = true;
    void supabase.auth.mfa.listFactors().then(({ data, error: factorError }) => {
      if (!active) return;
      const factor = data?.totp.find((item) => item.status === "verified");
      if (factorError || !factor)
        setError("Faktor autentikator tidak dapat dimuat. Silakan keluar dan masuk kembali.");
      else setFactorId(factor.id);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  async function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!factorId || !/^\d{6,8}$/.test(code)) return;
    setWorking(true);
    setError(null);
    try {
      const { data: challenge, error: challengeError } = await supabase.auth.mfa.challenge({
        factorId,
      });
      if (challengeError) throw challengeError;
      const { error: verifyError } = await supabase.auth.mfa.verify({
        factorId,
        challengeId: challenge.id,
        code,
      });
      if (verifyError) throw verifyError;
      await supabase.auth.refreshSession();
      await router.invalidate();
    } catch {
      setError("Kode autentikator tidak valid atau sudah kedaluwarsa. Silakan coba lagi.");
    } finally {
      setWorking(false);
    }
  }

  async function signOut() {
    await supabase.auth.signOut();
    await router.invalidate();
  }

  return (
    <div className="fixed inset-0 z-[100] flex min-h-screen items-center justify-center bg-background px-4 py-8">
      <section
        className="w-full max-w-md rounded-xl border bg-card p-6 shadow-xl sm:p-8"
        aria-labelledby="mfa-login-title"
      >
        <div className="mb-5 flex size-12 items-center justify-center rounded-full bg-soft-red text-primary">
          <ShieldCheck className="size-6" />
        </div>
        <h1 id="mfa-login-title" className="text-xl font-bold text-foreground">
          Verifikasi dua faktor
        </h1>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          Akun Anda dilindungi 2FA. Masukkan kode dari aplikasi autentikator untuk melanjutkan.
        </p>
        {loading ? (
          <p className="mt-5 text-sm text-muted-foreground">Memuat verifikasi…</p>
        ) : (
          <form className="mt-5 grid gap-4" onSubmit={(event) => void verify(event)}>
            <div className="grid gap-2">
              <Label htmlFor="login-totp-code">Kode autentikator</Label>
              <Input
                id="login-totp-code"
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 8))}
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="123456"
                required
                autoFocus
              />
            </div>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <Button
              type="submit"
              disabled={working || code.length < 6}
              className="portal-gradient w-full text-primary-foreground"
            >
              {working ? <LoaderCircle className="animate-spin" /> : <ShieldCheck />} Verifikasi dan
              lanjutkan
            </Button>
            <Button type="button" variant="outline" onClick={() => void signOut()}>
              Keluar dari akun
            </Button>
          </form>
        )}
      </section>
    </div>
  );
}

export function AuthSessionProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [requiresMfa, setRequiresMfa] = useState(false);

  useEffect(() => {
    let active = true;
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, nextSession) => {
      setSession(nextSession);
      setReady(true);
      if (
        event === "SIGNED_IN" ||
        event === "SIGNED_OUT" ||
        event === "USER_UPDATED" ||
        event === "TOKEN_REFRESHED"
      ) {
        void router.invalidate();
      }
    });
    void supabase.auth.getSession().then(({ data }) => {
      if (active) {
        setSession(data.session);
        setReady(true);
      }
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [router]);

  useEffect(() => {
    let active = true;
    if (!session) {
      setRequiresMfa(false);
      return;
    }
    void supabase.auth.mfa
      .getAuthenticatorAssuranceLevel()
      .then(({ data, error }) => {
        if (!active) return;
        setRequiresMfa(!error && data.currentLevel === "aal1" && data.nextLevel === "aal2");
      })
      .catch(() => {
        if (active) setRequiresMfa(false);
      });
    return () => {
      active = false;
    };
  }, [session?.access_token]);

  return (
    <AuthSessionContext.Provider value={{ session, ready }}>
      {children}
      {ready && session && requiresMfa && <MfaChallengeGate />}
    </AuthSessionContext.Provider>
  );
}

export function useAuthSession() {
  const value = useContext(AuthSessionContext);
  // Error and not-found pages render outside the root provider; treat them as signed out
  // instead of crashing the whole page.
  return value ?? { session: null, ready: false };
}
