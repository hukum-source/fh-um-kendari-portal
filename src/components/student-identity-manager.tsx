import { useMemo, useState, type FormEvent } from "react";
import {
  CheckCircle2,
  GraduationCap,
  LoaderCircle,
  Pencil,
  Search,
  ShieldCheck,
  ShieldOff,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import { useSavingServerFn } from "@/hooks/use-saving-server-fn";
import {
  bulkVerifyStudentNim,
  updateStudentIdentity,
  type ManagedStudentRow,
} from "@/lib/dashboard.functions";
import { MAX_BULK_VERIFY_STUDENTS } from "@/lib/student-profile-rules";

type VerificationFilter = "all" | "unverified" | "verified";

export function StudentIdentityManager({
  initialStudents,
}: {
  initialStudents: ManagedStudentRow[];
}) {
  const [students, setStudents] = useState(initialStudents);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<VerificationFilter>("all");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [editing, setEditing] = useState<ManagedStudentRow | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [nim, setNim] = useState("");
  const [semester, setSemester] = useState("");
  const [nimVerified, setNimVerified] = useState(false);
  const [busy, setBusy] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const saveIdentity = useSavingServerFn(updateStudentIdentity);
  const bulkVerify = useSavingServerFn(bulkVerifyStudentNim);

  const counts = useMemo(() => {
    let verified = 0;
    let unverified = 0;
    let unverifiedWithNim = 0;
    for (const student of students) {
      if (student.nim_verified) {
        verified++;
      } else {
        unverified++;
        if (student.nim && student.nim.trim() !== "") unverifiedWithNim++;
      }
    }
    return { all: students.length, verified, unverified, unverifiedWithNim };
  }, [students]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return students.filter((item) => {
      if (statusFilter === "verified" && !item.nim_verified) return false;
      if (statusFilter === "unverified" && item.nim_verified) return false;
      if (!q) return true;
      return [
        item.display_name,
        item.nim ?? "",
        item.username ?? "",
        item.study_program_name ?? "",
      ].some((field) => field.toLowerCase().includes(q));
    });
  }, [students, query, statusFilter]);

  const pager = usePagination(filtered, 15);

  const pageIds = useMemo(() => pager.pageItems.map((item) => item.user_id), [pager.pageItems]);
  const allPageSelected = pageIds.length > 0 && pageIds.every((id) => selectedIds.has(id));
  const somePageSelected = !allPageSelected && pageIds.some((id) => selectedIds.has(id));

  const selectedList = useMemo(
    () => students.filter((item) => selectedIds.has(item.user_id)),
    [students, selectedIds],
  );
  const selectedWithNimCount = useMemo(
    () => selectedList.filter((item) => Boolean(item.nim && item.nim.trim() !== "")).length,
    [selectedList],
  );

  function toggleRow(userId: string, checked: boolean) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (checked) next.add(userId);
      else next.delete(userId);
      return next;
    });
  }

  function togglePage(checked: boolean) {
    setSelectedIds((current) => {
      const next = new Set(current);
      for (const id of pageIds) {
        if (checked) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }

  function selectAllFiltered() {
    setSelectedIds(
      new Set(filtered.slice(0, MAX_BULK_VERIFY_STUDENTS).map((item) => item.user_id)),
    );
  }

  function selectAllUnverifiedWithNim() {
    const eligible = students
      .filter((item) => !item.nim_verified && Boolean(item.nim && item.nim.trim() !== ""))
      .slice(0, MAX_BULK_VERIFY_STUDENTS)
      .map((item) => item.user_id);
    setSelectedIds(new Set(eligible));
  }

  async function handleBulkVerify(targetVerified: boolean) {
    if (selectedIds.size === 0 || bulkBusy) return;
    setBulkBusy(true);
    setMessage(null);
    setErrorMessage(null);
    try {
      const ids = Array.from(selectedIds).slice(0, MAX_BULK_VERIFY_STUDENTS);
      const result = await bulkVerify({
        data: {
          userIds: ids,
          nimVerified: targetVerified,
        },
      });
      const updatedMap = new Map(result.updated.map((row) => [row.user_id, row]));
      setStudents((current) =>
        current.map((item) => {
          const patch = updatedMap.get(item.user_id);
          return patch
            ? {
                ...item,
                nim_verified: patch.nim_verified,
                updated_at: patch.updated_at,
              }
            : item;
        }),
      );
      setSelectedIds(new Set());
      const parts = [
        targetVerified
          ? `${result.updated.length} NIM mahasiswa berhasil diverifikasi.`
          : `Verifikasi NIM untuk ${result.updated.length} mahasiswa dibatalkan.`,
      ];
      if (result.skippedNoNim > 0) {
        parts.push(`${result.skippedNoNim} mahasiswa dilewati karena NIM belum diisi.`);
      }
      if (result.skippedProtected > 0) {
        parts.push(`${result.skippedProtected} akun tidak memenuhi syarat dilewati.`);
      }
      setMessage(parts.join(" "));
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Verifikasi NIM massal belum dapat diproses.",
      );
    } finally {
      setBulkBusy(false);
    }
  }

  function openEdit(student: ManagedStudentRow) {
    setEditing(student);
    setDisplayName(student.display_name);
    setNim(student.nim ?? "");
    setSemester(student.semester ? String(student.semester) : "");
    setNimVerified(student.nim_verified);
    setDialogError(null);
  }

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing) return;
    setBusy(true);
    setDialogError(null);
    setMessage(null);
    setErrorMessage(null);
    try {
      const result = await saveIdentity({
        data: {
          userId: editing.user_id,
          displayName: displayName.trim(),
          nim: nim.trim() || null,
          nimVerified,
          semester: semester ? Number(semester) : null,
        },
      });
      setStudents((current) =>
        current.map((item) =>
          item.user_id === editing.user_id
            ? {
                ...item,
                display_name: result.student.display_name,
                nim: result.student.nim,
                nim_verified: result.student.nim_verified,
                semester:
                  "semester" in result.student
                    ? (result.student.semester ?? null)
                    : semester
                      ? Number(semester)
                      : null,
                updated_at: result.student.updated_at,
              }
            : item,
        ),
      );
      setMessage(`Identitas resmi ${result.student.display_name} berhasil diperbarui.`);
      setEditing(null);
    } catch (error) {
      setDialogError(
        error instanceof Error ? error.message : "Data mahasiswa belum dapat disimpan.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="student-identity-title" className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-xl bg-campus-gold/20 text-primary">
            <GraduationCap aria-hidden="true" className="size-5" />
          </span>
          <div>
            <h2 id="student-identity-title" className="text-lg font-bold text-foreground">
              Data Mahasiswa
            </h2>
            <p className="text-sm text-muted-foreground">
              Pengelolaan Nama lengkap dan NIM mahasiswa oleh Admin atau Super Admin. Data diri
              lainnya dapat diubah langsung oleh mahasiswa melalui menu Profil Akun.
            </p>
          </div>
        </div>
        <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
          {students.length} mahasiswa
        </span>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-72">
            <Search
              aria-hidden="true"
              className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                pager.setPage(1);
              }}
              placeholder="Cari nama, NIM, username, atau prodi"
              aria-label="Cari mahasiswa"
              className="rounded-full pl-9"
            />
          </div>
          <div
            role="group"
            aria-label="Filter status verifikasi NIM"
            className="flex items-center gap-1 rounded-full border bg-muted/40 p-1 text-xs"
          >
            {(
              [
                { key: "all", label: `Semua (${counts.all})` },
                { key: "unverified", label: `Belum diverifikasi (${counts.unverified})` },
                { key: "verified", label: `Terverifikasi (${counts.verified})` },
              ] as const
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                aria-pressed={statusFilter === opt.key}
                onClick={() => {
                  setStatusFilter(opt.key);
                  pager.setPage(1);
                }}
                className={`rounded-full px-3 py-1 font-medium transition-colors ${
                  statusFilter === opt.key
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
        {counts.unverifiedWithNim > 0 && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={bulkBusy}
            onClick={selectAllUnverifiedWithNim}
          >
            <CheckCircle2 aria-hidden="true" className="mr-1.5 size-4 text-primary" />
            Pilih semua belum diverifikasi (
            {Math.min(counts.unverifiedWithNim, MAX_BULK_VERIFY_STUDENTS)})
          </Button>
        )}
      </div>

      {selectedIds.size > 0 && (
        <div
          role="region"
          aria-label="Aksi verifikasi NIM massal"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/20 bg-soft-red/60 px-4 py-3"
        >
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-semibold text-foreground">
              {selectedIds.size} mahasiswa dipilih
            </span>
            {filtered.length > pager.pageItems.length &&
              selectedIds.size < Math.min(filtered.length, MAX_BULK_VERIFY_STUDENTS) && (
                <Button
                  type="button"
                  size="sm"
                  variant="link"
                  className="h-auto p-0 text-xs"
                  disabled={bulkBusy}
                  onClick={selectAllFiltered}
                >
                  Pilih semua {Math.min(filtered.length, MAX_BULK_VERIFY_STUDENTS)} hasil filter
                </Button>
              )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              className="portal-gradient text-primary-foreground"
              disabled={bulkBusy || selectedWithNimCount === 0}
              onClick={() => void handleBulkVerify(true)}
            >
              {bulkBusy ? (
                <LoaderCircle aria-hidden="true" className="mr-1.5 size-4 animate-spin" />
              ) : (
                <ShieldCheck aria-hidden="true" className="mr-1.5 size-4" />
              )}
              Verifikasi NIM ({selectedWithNimCount})
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={bulkBusy}
              onClick={() => void handleBulkVerify(false)}
            >
              <ShieldOff aria-hidden="true" className="mr-1.5 size-4" />
              Batalkan Verifikasi
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={bulkBusy}
              onClick={() => setSelectedIds(new Set())}
            >
              Batal pilih
            </Button>
          </div>
        </div>
      )}

      {message && (
        <p role="status" className="text-sm text-muted-foreground">
          {message}
        </p>
      )}
      {errorMessage && (
        <p role="alert" className="text-sm text-destructive">
          {errorMessage}
        </p>
      )}

      <div className="portal-table-scroll overflow-x-auto rounded-2xl border bg-card shadow-sm">
        <Table>
          <TableHeader className="portal-gradient">
            <TableRow className="hover:bg-transparent">
              <TableHead className="w-10 text-primary-foreground">
                <Checkbox
                  aria-label="Pilih semua mahasiswa pada halaman ini"
                  checked={allPageSelected ? true : somePageSelected ? "indeterminate" : false}
                  disabled={bulkBusy || pager.pageItems.length === 0}
                  onCheckedChange={(checked) => togglePage(checked === true)}
                  className="border-primary-foreground/70 data-[state=checked]:bg-primary-foreground data-[state=checked]:text-primary"
                />
              </TableHead>
              <TableHead className="w-12 text-primary-foreground">No</TableHead>
              <TableHead className="text-primary-foreground">Nama lengkap</TableHead>
              <TableHead className="text-primary-foreground">NIM</TableHead>
              <TableHead className="text-primary-foreground">Program studi</TableHead>
              <TableHead className="text-primary-foreground">Semester</TableHead>
              <TableHead className="text-primary-foreground">Status NIM</TableHead>
              <TableHead className="w-28 text-primary-foreground">Aksi</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {pager.pageItems.length === 0 ? (
              <TableRow>
                <TableCell colSpan={8} className="py-10 text-center text-sm text-muted-foreground">
                  Belum ada data mahasiswa yang cocok.
                </TableCell>
              </TableRow>
            ) : (
              pager.pageItems.map((student, index) => {
                const checked = selectedIds.has(student.user_id);
                return (
                  <TableRow
                    key={student.user_id}
                    data-state={checked ? "selected" : undefined}
                    className="odd:bg-background even:bg-muted/40 hover:bg-campus-gold/10"
                  >
                    <TableCell>
                      <Checkbox
                        aria-label={`Pilih ${student.display_name || student.nim || "mahasiswa"}`}
                        checked={checked}
                        disabled={bulkBusy}
                        onCheckedChange={(next) => toggleRow(student.user_id, next === true)}
                      />
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {(pager.page - 1) * pager.pageSize + index + 1}
                    </TableCell>
                    <TableCell className="font-semibold text-foreground">
                      {student.display_name || "Belum diisi"}
                      {student.username && (
                        <span className="block text-xs font-normal text-muted-foreground">
                          @{student.username}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="text-sm">{student.nim || "—"}</TableCell>
                    <TableCell className="text-sm">{student.study_program_name || "—"}</TableCell>
                    <TableCell className="text-sm">
                      {student.semester ? `Semester ${student.semester}` : "—"}
                    </TableCell>
                    <TableCell>
                      <span
                        className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                          student.nim_verified
                            ? "bg-campus-gold/20 text-foreground"
                            : "bg-muted text-muted-foreground"
                        }`}
                      >
                        {student.nim_verified ? "Terverifikasi" : "Belum diverifikasi"}
                      </span>
                    </TableCell>
                    <TableCell>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => openEdit(student)}
                      >
                        <Pencil className="mr-1.5 size-3.5" />
                        Ubah
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      <PaginationBar {...pager} onPage={pager.setPage} label="mahasiswa" />

      <Dialog
        open={editing !== null}
        onOpenChange={(open) => {
          if (!open && !busy) setEditing(null);
        }}
      >
        <DialogContent className="portal-dialog sm:max-w-md">
          {editing && (
            <form onSubmit={(event) => void handleSave(event)} className="space-y-4">
              <DialogHeader>
                <DialogTitle>Ubah Nama Lengkap &amp; NIM Mahasiswa</DialogTitle>
                <DialogDescription>
                  Perubahan ini langsung diterapkan pada data resmi mahasiswa.
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-1.5">
                <Label htmlFor="student-identity-name">Nama lengkap</Label>
                <Input
                  id="student-identity-name"
                  required
                  maxLength={150}
                  value={displayName}
                  onChange={(event) => setDisplayName(event.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="student-identity-nim">NIM</Label>
                <Input
                  id="student-identity-nim"
                  maxLength={30}
                  value={nim}
                  onChange={(event) => setNim(event.target.value)}
                  placeholder="Contoh: 22210123"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="student-identity-semester">Semester</Label>
                <select
                  id="student-identity-semester"
                  value={semester}
                  onChange={(event) => setSemester(event.target.value)}
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="">Belum diisi</option>
                  {Array.from({ length: 14 }, (_, index) => index + 1).map((num) => (
                    <option key={num} value={String(num)}>
                      Semester {num}
                    </option>
                  ))}
                </select>
              </div>
              <label className="flex items-center justify-between gap-4 rounded-lg border px-3 py-2.5 text-sm font-medium">
                <span>NIM terverifikasi</span>
                <Switch checked={nimVerified} onCheckedChange={setNimVerified} />
              </label>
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
                  onClick={() => setEditing(null)}
                >
                  Batal
                </Button>
                <Button
                  type="submit"
                  disabled={busy || !displayName.trim()}
                  className="portal-gradient text-primary-foreground"
                >
                  {busy && <LoaderCircle className="mr-1.5 size-4 animate-spin" />}
                  Simpan
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
}
