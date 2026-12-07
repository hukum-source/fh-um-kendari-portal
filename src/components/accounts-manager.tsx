import { useSavingServerFn } from "@/hooks/use-saving-server-fn";
import { useMemo, useState } from "react";
import {
  BookOpenCheck,
  KeyRound,
  Mail,
  Pencil,
  Trash2,
  Crown,
  GraduationCap,
  LoaderCircle,
  Search,
  ShieldCheck,
  UserRoundX,
  UsersRound,
  BriefcaseBusiness,
  type LucideIcon,
} from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ActionMenu } from "@/components/action-menu";
import { AccountCreateDialog } from "@/components/account-create-dialog";
import { AccountImportDialog } from "@/components/account-import-dialog";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { PaginationBar, usePagination } from "@/components/paged-list";
import {
  deletePortalAccount,
  listPortalAccounts,
  resetPortalAccountPassword,
  setPortalAccountRole,
  updatePortalAccount,
} from "@/lib/accounts.functions";
import { isInternalPlaceholderEmail } from "@/lib/account-create-schema";

type AccountList = Awaited<ReturnType<typeof listPortalAccounts>>;
type Account = AccountList["accounts"][number];
type AccountRole = "super_admin" | "admin" | "lecturer" | "tendik" | "student";
type TabKey = AccountRole | "none";

const roleLabels: Record<AccountRole, string> = {
  super_admin: "Super Admin",
  admin: "Admin",
  lecturer: "Dosen",
  tendik: "Tendik",
  student: "Mahasiswa",
};
const roles: AccountRole[] = ["super_admin", "admin", "lecturer", "tendik", "student"];
const tabs: Array<{ key: TabKey; label: string; icon: LucideIcon }> = [
  { key: "super_admin", label: "Super Admin", icon: Crown },
  { key: "admin", label: "Admin", icon: ShieldCheck },
  { key: "lecturer", label: "Dosen", icon: BookOpenCheck },
  { key: "tendik", label: "Tendik", icon: BriefcaseBusiness },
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
  const setRole = useSavingServerFn(setPortalAccountRole);
  const updateAccount = useSavingServerFn(updatePortalAccount);
  const resetPassword = useSavingServerFn(resetPortalAccountPassword);
  const removeAccount = useSavingServerFn(deletePortalAccount);
  const [dialog, setDialog] = useState<{
    type: "edit" | "password" | "delete" | "roles";
    account: Account;
  } | null>(null);
  const [form, setForm] = useState({
    displayName: "",
    email: "",
    username: "",
    nim: "",
    nidn: "",
    password: "",
  });
  const [busy, setBusy] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);

  function openDialog(type: "edit" | "password" | "delete" | "roles", account: Account) {
    setForm({
      displayName: account.displayName,
      email: account.email,
      username: account.username ?? "",
      nim: account.nim ?? "",
      nidn: account.nidn ?? "",
      password: "",
    });
    setDialogError(null);
    setDialog({ type, account });
  }

  async function runDialog(action: () => Promise<string>) {
    setBusy(true);
    setDialogError(null);
    try {
      setMessage(await action());
      setDialog(null);
    } catch (error) {
      setDialogError(error instanceof Error ? error.message : "Perubahan belum dapat disimpan.");
    } finally {
      setBusy(false);
    }
  }

  const saveEdit = (account: Account) =>
    runDialog(async () => {
      await updateAccount({
        data: {
          userId: account.id,
          displayName: form.displayName,
          email: form.email,
          username: form.username,
          nim: form.nim,
          nidn: form.nidn,
        },
      });
      setAccounts((c) =>
        c.map((a) =>
          a.id !== account.id
            ? a
            : {
                ...a,
                displayName: form.displayName.trim(),
                email: form.email.trim(),
                username: form.username.trim().toLowerCase() || null,
                nim: form.nim.trim().toUpperCase() || null,
                nidn: form.nidn.trim().toUpperCase() || null,
              },
        ),
      );
      return "Data akun diperbarui.";
    });
  const setPassword = (account: Account) =>
    runDialog(async () => {
      await resetPassword({ data: { mode: "set", userId: account.id, password: form.password } });
      setAccounts((c) => c.map((a) => (a.id !== account.id ? a : { ...a, emailConfirmed: true })));
      return "Kata sandi baru disimpan dan akun dikonfirmasi otomatis. Sampaikan kepada pemilik akun secara pribadi.";
    });
  const sendResetLink = (account: Account) =>
    runDialog(async () => {
      await resetPassword({
        data: {
          mode: "email",
          userId: account.id,
          redirectTo: `${window.location.origin}/reset-password`,
        },
      });
      setAccounts((c) => c.map((a) => (a.id !== account.id ? a : { ...a, emailConfirmed: true })));
      return `Tautan reset kata sandi dikirim ke ${account.email} dan akun dikonfirmasi otomatis.`;
    });
  const confirmDelete = (account: Account) =>
    runDialog(async () => {
      await removeAccount({ data: { userId: account.id } });
      setAccounts((c) => c.filter((a) => a.id !== account.id));
      return "Akun dihapus.";
    });

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return accounts.filter(
      (a) =>
        inTab(a, tab) &&
        (!q ||
          [a.displayName, a.email, a.username ?? "", a.nim ?? "", a.nidn ?? ""].some((v) =>
            v.toLowerCase().includes(q),
          )),
    );
  }, [accounts, tab, query]);
  const pager = usePagination(filtered, 10);
  const idLabel = tab === "student" ? "NIM" : tab === "lecturer" ? "NIDN" : "NIM / NIDN";

  async function changeRole(userId: string, role: AccountRole, enabled: boolean) {
    setSavingUserId(userId);
    setMessage(null);
    try {
      await setRole({ data: { userId, role, enabled } });
      setAccounts((current) =>
        current.map((a) =>
          a.id !== userId
            ? a
            : {
                ...a,
                roles: enabled
                  ? Array.from(new Set([...a.roles, role]))
                  : a.roles.filter((r) => r !== role),
              },
        ),
      );
      setMessage("Peran akun diperbarui.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Peran akun belum dapat diperbarui.");
    } finally {
      setSavingUserId(null);
    }
  }

  return (
    <section aria-labelledby="accounts-title">
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <span className="flex size-10 items-center justify-center rounded-xl bg-campus-gold/20 text-primary">
          <UsersRound aria-hidden="true" className="size-5" />
        </span>
        <div>
          <h2 id="accounts-title" className="text-lg font-bold text-foreground">
            Akun dan peran
          </h2>
          <p className="text-sm text-muted-foreground">
            Akun dikelompokkan per peran. Pemberian peran hanya untuk Super Admin.
          </p>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <AccountImportDialog
            existingAccounts={accounts}
            onImported={({ created, failed }) => {
              if (created.length > 0) {
                setAccounts((current) => [
                  ...created.map((account) => ({ ...account, emailConfirmed: true })),
                  ...current,
                ]);
                if (!created.some((account) => inTab(account, tab))) {
                  setTab(created[0]?.roles[0] ?? "none");
                }
                setQuery("");
                pager.setPage(1);
              }
              if (failed.length === 0) {
                setMessage(`Berhasil mengimpor ${created.length} akun (terkonfirmasi otomatis).`);
              } else {
                setMessage(
                  `${created.length} akun berhasil diimpor, ${failed.length} akun gagal dibuat.`,
                );
              }
            }}
          />
          <AccountCreateDialog
            onCreated={({ account }) => {
              setAccounts((current) => [{ ...account, emailConfirmed: true }, ...current]);
              setTab(account.roles[0] ?? "none");
              setQuery("");
              pager.setPage(1);
              setMessage(
                "Akun dibuat, terkonfirmasi otomatis, dan langsung dapat masuk dengan kata sandi awal; kata sandi dapat diganti nanti.",
              );
            }}
          />
        </div>
      </div>

      <div
        role="tablist"
        aria-label="Kelompok akun"
        className="flex gap-2 overflow-x-auto rounded-2xl border bg-muted/50 p-1.5"
      >
        {tabs.map(({ key, label, icon: Icon }) => {
          const count = accounts.filter((a) => inTab(a, key)).length;
          const active = tab === key;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setTab(key);
                pager.setPage(1);
              }}
              className={`flex shrink-0 items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium transition-all ${active ? "portal-gradient text-primary-foreground shadow-md" : "text-muted-foreground hover:bg-card hover:text-primary"}`}
            >
              <Icon aria-hidden="true" className="size-4 text-campus-gold" /> {label}
              <span
                className={`rounded-full px-2 py-0.5 text-xs ${active ? "bg-primary-foreground/20" : "bg-card"}`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full sm:w-80">
          <Search
            aria-hidden="true"
            className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              pager.setPage(1);
            }}
            placeholder="Cari nama, email, username, NIM, NIDN"
            aria-label="Cari akun"
            className="rounded-full pl-9"
          />
        </div>
        {message && (
          <p role="status" className="text-sm text-muted-foreground">
            {message}
          </p>
        )}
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
              <TableHead className="w-24 text-primary-foreground">Aksi</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {pager.pageItems.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="py-10 text-center text-sm text-muted-foreground">
                  Belum ada akun pada kelompok ini.
                </TableCell>
              </TableRow>
            ) : (
              pager.pageItems.map((account, index) => (
                <TableRow
                  key={account.id}
                  className="odd:bg-background even:bg-muted/40 hover:bg-campus-gold/10"
                >
                  <TableCell className="text-muted-foreground">
                    {(pager.page - 1) * pager.pageSize + index + 1}
                  </TableCell>
                  <TableCell className="font-semibold text-foreground">
                    <span>{account.displayName || "Nama belum diisi"}</span>
                    {account.id === initialData.currentUserId && (
                      <span className="ml-2 rounded-full bg-campus-gold/20 px-2 py-0.5 text-xs font-medium">
                        Anda
                      </span>
                    )}
                    {account.username && (
                      <p className="mt-0.5 text-xs font-normal text-muted-foreground">
                        @{account.username}
                      </p>
                    )}
                  </TableCell>
                  <TableCell className="break-all text-sm">
                    {isInternalPlaceholderEmail(account.email) ? (
                      <span className="text-muted-foreground">Tanpa email (login NIM/ID)</span>
                    ) : (
                      account.email || "—"
                    )}
                  </TableCell>
                  <TableCell className="text-sm">
                    {(tab === "lecturer"
                      ? account.nidn
                      : tab === "student"
                        ? account.nim
                        : (account.nim ?? account.nidn)) || "—"}
                  </TableCell>
                  <TableCell>
                    <span
                      className={`rounded-full px-2.5 py-1 text-xs font-semibold ${account.emailConfirmed ? "bg-campus-gold/20 text-foreground" : "bg-muted text-muted-foreground"}`}
                    >
                      {account.emailConfirmed ? "Terkonfirmasi" : "Menunggu"}
                    </span>
                  </TableCell>
                  <TableCell>
                    <div className="flex max-w-56 flex-wrap gap-1.5">
                      {account.roles.map((role) => (
                        <span
                          key={role}
                          className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-foreground"
                        >
                          {roleLabels[role]}
                        </span>
                      ))}
                      {account.roles.length === 0 && (
                        <span className="text-xs text-muted-foreground">Tanpa peran</span>
                      )}
                    </div>
                  </TableCell>
                  <TableCell>
                    <ActionMenu
                      label={account.displayName || account.email}
                      disabled={busy || savingUserId !== null}
                      items={[
                        {
                          label: "Atur peran",
                          icon: ShieldCheck,
                          onSelect: () => openDialog("roles", account),
                        },
                        {
                          label: "Edit akun",
                          icon: Pencil,
                          onSelect: () => openDialog("edit", account),
                        },
                        {
                          label: "Reset kata sandi",
                          icon: KeyRound,
                          onSelect: () => openDialog("password", account),
                        },
                        {
                          label: "Hapus akun",
                          icon: Trash2,
                          destructive: true,
                          hidden: account.id === initialData.currentUserId,
                          onSelect: () => openDialog("delete", account),
                        },
                      ]}
                    />
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
      <PaginationBar {...pager} onPage={pager.setPage} label="akun" />
      {initialData.limited && (
        <p className="mt-3 text-xs text-muted-foreground">Daftar menampilkan 5.000 akun pertama.</p>
      )}
      {savingUserId && (
        <p className="mt-3 flex items-center gap-2 text-xs text-muted-foreground" role="status">
          <LoaderCircle aria-hidden="true" className="size-4 animate-spin" /> Menyimpan perubahan…
        </p>
      )}
      <Dialog
        open={dialog !== null}
        onOpenChange={(open) => {
          if (!open && !busy && !savingUserId) setDialog(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          {dialog?.type === "roles" && (
            <div className="space-y-4">
              <DialogHeader>
                <DialogTitle>Atur peran</DialogTitle>
                <DialogDescription>
                  {dialog.account.displayName || dialog.account.email}
                </DialogDescription>
              </DialogHeader>
              <div className="divide-y">
                {roles.map((role) => (
                  <label
                    key={role}
                    className="flex items-center justify-between gap-4 py-3 text-sm font-medium"
                  >
                    {roleLabels[role]}
                    <Switch
                      checked={(
                        accounts.find((account) => account.id === dialog.account.id) ??
                        dialog.account
                      ).roles.includes(role)}
                      disabled={savingUserId !== null}
                      aria-label={`${roleLabels[role]} untuk ${dialog.account.displayName || dialog.account.email}`}
                      onCheckedChange={(checked) =>
                        void changeRole(dialog.account.id, role, checked)
                      }
                    />
                  </label>
                ))}
              </div>
              {message && (
                <p role="status" className="text-sm text-muted-foreground">
                  {message}
                </p>
              )}
              <DialogFooter>
                <Button
                  type="button"
                  disabled={savingUserId !== null}
                  onClick={() => setDialog(null)}
                >
                  {savingUserId ? <LoaderCircle className="animate-spin" /> : null} Selesai
                </Button>
              </DialogFooter>
            </div>
          )}
          {dialog?.type === "edit" && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void saveEdit(dialog.account);
              }}
              className="space-y-4"
            >
              <DialogHeader>
                <DialogTitle>Edit akun</DialogTitle>
                <DialogDescription>
                  Ubah nama, email, username, NIM, atau NIDN akun ini.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-1.5">
                <Label htmlFor="acc-name">Nama</Label>
                <Input
                  id="acc-name"
                  value={form.displayName}
                  maxLength={150}
                  onChange={(e) => setForm({ ...form, displayName: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="acc-email">Email</Label>
                <Input
                  id="acc-email"
                  type="email"
                  required
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="acc-username">Username</Label>
                <Input
                  id="acc-username"
                  value={form.username}
                  maxLength={40}
                  pattern="[A-Za-z0-9._-]*"
                  placeholder="Opsional (huruf, angka, titik, _, -)"
                  onChange={(e) => setForm({ ...form, username: e.target.value })}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="acc-nim">NIM</Label>
                  <Input
                    id="acc-nim"
                    value={form.nim}
                    maxLength={30}
                    onChange={(e) => setForm({ ...form, nim: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="acc-nidn">NIDN</Label>
                  <Input
                    id="acc-nidn"
                    value={form.nidn}
                    maxLength={30}
                    onChange={(e) => setForm({ ...form, nidn: e.target.value })}
                  />
                </div>
              </div>
              {dialogError && (
                <p role="alert" className="text-sm text-destructive">
                  {dialogError}
                </p>
              )}
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => setDialog(null)}
                >
                  Batal
                </Button>
                <Button type="submit" disabled={busy} className="portal-gradient">
                  {busy && <LoaderCircle className="animate-spin" />} Simpan
                </Button>
              </DialogFooter>
            </form>
          )}
          {dialog?.type === "password" && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void setPassword(dialog.account);
              }}
              className="space-y-4"
            >
              <DialogHeader>
                <DialogTitle>Reset kata sandi</DialogTitle>
                <DialogDescription>
                  {dialog.account.displayName || dialog.account.email}
                </DialogDescription>
              </DialogHeader>
              <div className="rounded-xl border bg-muted/40 p-3">
                <p className="text-sm text-foreground">
                  {isInternalPlaceholderEmail(dialog.account.email)
                    ? "Akun ini tidak memiliki email aktif; atur kata sandi baru secara langsung di bawah."
                    : "Kirim tautan ke email pemilik akun agar ia membuat kata sandi sendiri."}
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="mt-2 rounded-full"
                  disabled={
                    busy ||
                    !dialog.account.email ||
                    isInternalPlaceholderEmail(dialog.account.email)
                  }
                  onClick={() => void sendResetLink(dialog.account)}
                >
                  <Mail className="text-campus-gold" /> Kirim tautan reset
                </Button>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="acc-pass">Atau atur kata sandi baru</Label>
                <Input
                  id="acc-pass"
                  type="text"
                  autoComplete="new-password"
                  minLength={6}
                  maxLength={72}
                  required
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  placeholder="Minimal 6 karakter (angka, huruf, atau campuran)"
                />
              </div>
              {dialogError && (
                <p role="alert" className="text-sm text-destructive">
                  {dialogError}
                </p>
              )}
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => setDialog(null)}
                >
                  Batal
                </Button>
                <Button
                  type="submit"
                  disabled={busy || form.password.length < 6}
                  className="portal-gradient"
                >
                  {busy && <LoaderCircle className="animate-spin" />} Simpan kata sandi
                </Button>
              </DialogFooter>
            </form>
          )}
          {dialog?.type === "delete" && (
            <div className="space-y-4">
              <DialogHeader>
                <DialogTitle>Hapus akun?</DialogTitle>
                <DialogDescription>
                  Akun <strong>{dialog.account.displayName || dialog.account.email}</strong> akan
                  dihapus permanen beserta perannya. Tindakan ini tidak dapat dibatalkan.
                </DialogDescription>
              </DialogHeader>
              {dialogError && (
                <p role="alert" className="text-sm text-destructive">
                  {dialogError}
                </p>
              )}
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => setDialog(null)}
                >
                  Batal
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  disabled={busy}
                  onClick={() => void confirmDelete(dialog.account)}
                >
                  {busy && <LoaderCircle className="animate-spin" />} Hapus akun
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
