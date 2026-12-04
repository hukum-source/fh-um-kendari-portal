import { useMemo, useState } from "react";
import { BookOpenCheck, Crown, GraduationCap, LoaderCircle, Search, ShieldCheck, UserRoundX, UsersRound, type LucideIcon } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PaginationBar, usePagination } from "@/components/paged-list";
import { listPortalAccounts, setPortalAccountRole } from "@/lib/accounts.functions";

type AccountList = Awaited<ReturnType<typeof listPortalAccounts>>;
type Account = AccountList["accounts"][number];
type AccountRole = "super_admin" | "admin" | "lecturer" | "student";
type TabKey = AccountRole | "none";

const roleLabels: Record<AccountRole, string> = { super_admin: "Super Admin", admin: "Admin", lecturer: "Dosen", student: "Mahasiswa" };
const roles: AccountRole[] = ["super_admin", "admin", "lecturer", "student"];
const tabs: Array<{ key: TabKey; label: string; icon: LucideIcon }> = [
  { key: "super_admin", label: "Super Admin", icon: Crown },
  { key: "admin", label: "Admin", icon: ShieldCheck },
  { key: "lecturer", label: "Dosen", icon: BookOpenCheck },
  { key: "student", label: "Mahasiswa", icon: GraduationCap },
  { key: "none", label: "Tanpa Peran", icon: UserRoundX },
];

function inTab(account: Account, tab: TabKey) {
  return tab === "none" ? account.roles.length === 0 : account.roles.includes(tab);
}

export function AccountsManager({ initialData }: { initialData: AccountList }) {
  const [accounts, setAccounts] = useState(initialData.accounts);
  const [tab, setTab] = useState<TabKey>("super_admin");
  const [query, setQuery] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [savingUserId, setSavingUserId] = useState<string | null>(null);
  const setRole = useServerFn(setPortalAccountRole);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return accounts.filter((a) => inTab(a, tab) && (!q || [a.displayName, a.email, a.nim ?? "", a.nidn ?? ""].some((v) => v.toLowerCase().includes(q))));
  }, [accounts, tab, query]);
  const pager = usePagination(filtered, 10);
  const idLabel = tab === "student" ? "NIM" : tab === "lecturer" ? "NIDN" : "NIM / NIDN";

  async function changeRole(userId: string, role: AccountRole, enabled: boolean) {
    setSavingUserId(userId);
    setMessage(null);
    try {
      await setRole({ data: { userId, role, enabled } });
      setAccounts((current) => current.map((a) => a.id !== userId ? a : {
        ...a,
        roles: enabled ? Array.from(new Set([...a.roles, role])) : a.roles.filter((r) => r !== role),
      }));
      setMessage("Peran akun diperbarui.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Peran akun belum dapat diperbarui.");
    } finally {
      setSavingUserId(null);
    }
  }

  return (
    <section aria-labelledby="accounts-title">
      <div className="mb-5 flex items-center gap-3">
        <span className="flex size-10 items-center justify-center rounded-xl bg-campus-gold/20 text-primary">
          <UsersRound aria-hidden="true" className="size-5" />
        </span>
        <div>
          <h2 id="accounts-title" className="text-lg font-bold text-foreground">Akun dan peran</h2>
          <p className="text-sm text-muted-foreground">Akun dikelompokkan per peran. Pemberian peran hanya untuk Super Admin.</p>
        </div>
      </div>

      <div role="tablist" aria-label="Kelompok akun" className="flex gap-2 overflow-x-auto rounded-2xl border bg-muted/50 p-1.5">
        {tabs.map(({ key, label, icon: Icon }) => {
          const count = accounts.filter((a) => inTab(a, key)).length;
          const active = tab === key;
          return (
            <button key={key} type="button" role="tab" aria-selected={active} onClick={() => { setTab(key); pager.setPage(1); }}
              className={`flex shrink-0 items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium transition-all ${active ? "portal-gradient text-primary-foreground shadow-md" : "text-muted-foreground hover:bg-card hover:text-primary"}`}>
              <Icon aria-hidden="true" className="size-4 text-campus-gold" /> {label}
              <span className={`rounded-full px-2 py-0.5 text-xs ${active ? "bg-primary-foreground/20" : "bg-card"}`}>{count}</span>
            </button>
          );
        })}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full sm:w-80">
          <Search aria-hidden="true" className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={query} onChange={(e) => { setQuery(e.target.value); pager.setPage(1); }} placeholder="Cari nama, email, NIM, NIDN" aria-label="Cari akun" className="rounded-full pl-9" />
        </div>
        {message && <p role="status" className="text-sm text-muted-foreground">{message}</p>}
      </div>

      <div className="mt-4 overflow-hidden rounded-2xl border bg-card shadow-sm">
        <Table>
          <TableHeader className="portal-gradient">
            <TableRow className="hover:bg-transparent">
              <TableHead className="w-12 text-primary-foreground">No</TableHead>
              <TableHead className="text-primary-foreground">Nama</TableHead>
              <TableHead className="text-primary-foreground">Email</TableHead>
              <TableHead className="text-primary-foreground">{idLabel}</TableHead>
              <TableHead className="text-primary-foreground">Status</TableHead>
              <TableHead className="text-primary-foreground">Peran</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {pager.pageItems.length === 0 ? (
              <TableRow><TableCell colSpan={6} className="py-10 text-center text-sm text-muted-foreground">Belum ada akun pada kelompok ini.</TableCell></TableRow>
            ) : pager.pageItems.map((account, index) => (
              <TableRow key={account.id} className="odd:bg-background even:bg-muted/40 hover:bg-campus-gold/10">
                <TableCell className="text-muted-foreground">{(pager.page - 1) * pager.pageSize + index + 1}</TableCell>
                <TableCell className="font-semibold text-foreground">{account.displayName || "Nama belum diisi"}</TableCell>
                <TableCell className="break-all text-sm">{account.email || "—"}</TableCell>
                <TableCell className="text-sm">{(tab === "lecturer" ? account.nidn : tab === "student" ? account.nim : account.nim ?? account.nidn) || "—"}</TableCell>
                <TableCell>
                  <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${account.emailConfirmed ? "bg-campus-gold/20 text-foreground" : "bg-muted text-muted-foreground"}`}>
                    {account.emailConfirmed ? "Terkonfirmasi" : "Menunggu"}
                  </span>
                </TableCell>
                <TableCell>
                  <div className="grid min-w-[16rem] grid-cols-2 gap-2">
                    {roles.map((role) => (
                      <label key={role} className="flex items-center gap-2 text-xs text-foreground">
                        <Switch checked={account.roles.includes(role)} disabled={savingUserId === account.id}
                          aria-label={`${roleLabels[role]} untuk ${account.displayName || account.email}`}
                          onCheckedChange={(checked) => void changeRole(account.id, role, checked)} />
                        {roleLabels[role]}
                      </label>
                    ))}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <PaginationBar {...pager} onPage={pager.setPage} label="akun" />
      {initialData.limited && <p className="mt-3 text-xs text-muted-foreground">Daftar menampilkan 5.000 akun pertama.</p>}
      {savingUserId && (
        <p className="mt-3 flex items-center gap-2 text-xs text-muted-foreground" role="status">
          <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> Menyimpan perubahan…
        </p>
      )}
    </section>
  );
}
