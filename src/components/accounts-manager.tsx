import { useState } from "react";
import { LoaderCircle, ShieldCheck, UsersRound } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { listPortalAccounts, setPortalAccountRole } from "@/lib/accounts.functions";

type AccountList = Awaited<ReturnType<typeof listPortalAccounts>>;
type AccountRole = "super_admin" | "admin" | "lecturer" | "student";

const roleLabels: Record<AccountRole, string> = {
  super_admin: "Super Admin",
  admin: "Admin",
  lecturer: "Dosen",
  student: "Mahasiswa",
};

const roles: AccountRole[] = ["super_admin", "admin", "lecturer", "student"];

export function AccountsManager({ initialData }: { initialData: AccountList }) {
  const [accounts, setAccounts] = useState(initialData.accounts);
  const [message, setMessage] = useState<string | null>(null);
  const [savingUserId, setSavingUserId] = useState<string | null>(null);
  const setRole = useServerFn(setPortalAccountRole);

  async function changeRole(userId: string, role: AccountRole, enabled: boolean) {
    setSavingUserId(userId);
    setMessage(null);
    try {
      await setRole({ data: { userId, role, enabled } });
      setAccounts((current) =>
        current.map((account) => {
          if (account.id !== userId) return account;
          const nextRoles = enabled
            ? Array.from(new Set([...account.roles, role]))
            : account.roles.filter((existing) => existing !== role);
          return { ...account, roles: nextRoles };
        }),
      );
      setMessage("Peran akun diperbarui.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Peran akun belum dapat diperbarui.");
    } finally {
      setSavingUserId(null);
    }
  }

  return (
    <section className="border-t pt-8" aria-labelledby="accounts-title">
      <div className="mb-5 flex items-center gap-3">
        <span className="flex size-10 items-center justify-center rounded-sm bg-soft-red text-primary">
          <ShieldCheck aria-hidden="true" className="size-5" />
        </span>
        <div>
          <h2 id="accounts-title" className="text-lg font-bold text-foreground">Akun dan peran</h2>
          <p className="text-sm text-muted-foreground">Pemberian peran hanya tersedia untuk Super Admin.</p>
        </div>
      </div>

      {message && <p role="status" className="mb-4 text-sm text-muted-foreground">{message}</p>}
      {accounts.length === 0 ? (
        <div className="flex min-h-28 items-center gap-3 border-l-2 border-primary/30 bg-muted/50 px-4 py-4 text-sm text-muted-foreground">
          <UsersRound aria-hidden="true" className="size-5 text-primary" />
          Belum ada akun terdaftar.
        </div>
      ) : (
        <div className="divide-y border-y">
          {accounts.map((account) => (
            <article key={account.id} className="grid gap-4 py-5 lg:grid-cols-[minmax(0,1fr)_2fr] lg:items-start">
              <div className="min-w-0">
                <h3 className="truncate font-semibold text-foreground">{account.displayName || "Nama belum diisi"}</h3>
                <p className="mt-1 break-all text-sm text-muted-foreground">{account.email || "Email tidak tersedia"}</p>
                <p className="mt-2 text-xs text-muted-foreground">
                  {account.emailConfirmed ? "Email terkonfirmasi" : "Menunggu konfirmasi email"}
                  {account.nim ? ` · NIM ${account.nim}` : ""}
                  {account.nidn ? ` · NIDN ${account.nidn}` : ""}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {roles.map((role) => (
                  <label key={role} className="flex items-center gap-2 text-xs text-foreground">
                    <Switch
                      checked={account.roles.includes(role)}
                      disabled={savingUserId === account.id}
                      aria-label={`${roleLabels[role]} untuk ${account.displayName || account.email}`}
                      onCheckedChange={(checked) => void changeRole(account.id, role, checked)}
                    />
                    <span>{roleLabels[role]}</span>
                  </label>
                ))}
              </div>
            </article>
          ))}
        </div>
      )}
      {initialData.limited && (
        <p className="mt-3 text-xs text-muted-foreground">Daftar menampilkan 200 akun pertama.</p>
      )}
      {savingUserId && (
        <p className="mt-3 flex items-center gap-2 text-xs text-muted-foreground" role="status">
          <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> Menyimpan perubahan…
        </p>
      )}
    </section>
  );
}