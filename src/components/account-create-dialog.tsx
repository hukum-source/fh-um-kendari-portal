import { useState } from "react";
import { useSavingServerFn } from "@/hooks/use-saving-server-fn";
import { createPortalAccount } from "@/lib/accounts.functions";
import {
  accountIdentityFields,
  accountRoles,
  createAccountSchema,
} from "@/lib/account-create-schema";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Eye, EyeOff, LoaderCircle, UserPlus } from "lucide-react";

type Result = Awaited<ReturnType<typeof createPortalAccount>>;
const labels = {
  super_admin: "Super Admin",
  admin: "Admin",
  lecturer: "Dosen",
  tendik: "Tendik",
  student: "Mahasiswa",
};

export function AccountCreateDialog({ onCreated }: { onCreated: (result: Result) => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [visible, setVisible] = useState(false);
  const emptyForm = () => ({
    displayName: "",
    email: "",
    nim: "",
    nidn: "",
    username: "",
    password: "",
    roles: ["student"] as Array<(typeof accountRoles)[number]>,
  });
  const [form, setForm] = useState(emptyForm);
  const fields = accountIdentityFields(form.roles);
  const create = useSavingServerFn(createPortalAccount);
  async function submit() {
    const parsed = createAccountSchema.safeParse(form);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Isian belum lengkap.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = await create({ data: parsed.data });
      onCreated(result);
      setOpen(false);
      setVisible(false);
      setForm(emptyForm());
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Akun belum dapat dibuat.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (busy) return;
        setOpen(value);
        setError("");
        if (!value) {
          setVisible(false);
          setForm(emptyForm());
        }
      }}
    >
      <DialogTrigger asChild>
        <Button>
          <UserPlus /> Tambah akun
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <DialogHeader>
            <DialogTitle>Tambah akun</DialogTitle>
            <DialogDescription>Akun baru</DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            <Label htmlFor="new-account-name">Nama lengkap</Label>
            <Input
              id="new-account-name"
              required
              maxLength={150}
              disabled={busy}
              value={form.displayName}
              onChange={(event) => setForm({ ...form, displayName: event.target.value })}
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="new-account-email">Email</Label>
            <Input
              id="new-account-email"
              type="email"
              required
              maxLength={255}
              disabled={busy}
              value={form.email}
              onChange={(event) => setForm({ ...form, email: event.target.value })}
            />
          </div>
          <fieldset className="space-y-3">
            <legend className="mb-2 text-sm font-medium">Peran</legend>
            <div className="grid grid-cols-2 gap-3">
              {accountRoles.map((role) => (
                <label key={role} className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={form.roles.includes(role)}
                    disabled={busy}
                    onCheckedChange={(checked) =>
                      setForm((current) => {
                        const roles =
                          checked === true
                            ? [...current.roles, role]
                            : current.roles.filter((item) => item !== role);
                        const nextFields = accountIdentityFields(roles);
                        return {
                          ...current,
                          roles,
                          nim: nextFields.nim ? current.nim : "",
                          nidn: nextFields.nidn ? current.nidn : "",
                          username: nextFields.username ? current.username : "",
                        };
                      })
                    }
                  />
                  {labels[role]}
                </label>
              ))}
            </div>
          </fieldset>
          {fields.nim && (
            <div className="grid gap-2">
              <Label htmlFor="new-account-nim">NIM</Label>
              <Input
                id="new-account-nim"
                maxLength={30}
                disabled={busy}
                value={form.nim}
                onChange={(event) => setForm({ ...form, nim: event.target.value })}
              />
            </div>
          )}
          {fields.nidn && (
            <div className="grid gap-2">
              <Label htmlFor="new-account-nidn">NIDN</Label>
              <Input
                id="new-account-nidn"
                maxLength={30}
                disabled={busy}
                value={form.nidn}
                onChange={(event) => setForm({ ...form, nidn: event.target.value })}
              />
            </div>
          )}
          {fields.username && (
            <div className="grid gap-2">
              <Label htmlFor="new-account-username">Username</Label>
              <Input
                id="new-account-username"
                autoComplete="off"
                maxLength={30}
                disabled={busy}
                value={form.username}
                onChange={(event) => setForm({ ...form, username: event.target.value })}
              />
            </div>
          )}
          <div className="grid gap-2">
            <Label htmlFor="new-account-password">Kata sandi sementara</Label>
            <div className="flex gap-2">
              <Input
                id="new-account-password"
                type={visible ? "text" : "password"}
                autoComplete="new-password"
                required
                minLength={6}
                maxLength={72}
                disabled={busy}
                value={form.password}
                onChange={(event) => setForm({ ...form, password: event.target.value })}
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                title={visible ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
                aria-label={visible ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
                onClick={() => setVisible(!visible)}
              >
                {visible ? <EyeOff /> : <Eye />}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Minimal 6 karakter; dapat berupa angka semua, huruf semua, atau campuran.
            </p>
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => {
                setOpen(false);
                setVisible(false);
                setForm(emptyForm());
              }}
            >
              Batal
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? <LoaderCircle className="animate-spin" /> : <UserPlus />} Buat akun
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
