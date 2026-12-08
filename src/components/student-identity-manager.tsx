import { useEffect, useMemo, useState, type FormEvent } from "react";
import { GraduationCap, LoaderCircle, Pencil, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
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
import { updateStudentIdentity, type ManagedStudentRow } from "@/lib/dashboard.functions";

export function StudentIdentityManager({
  initialStudents,
}: {
  initialStudents: ManagedStudentRow[];
}) {
  const [students, setStudents] = useState(initialStudents);
  const studentsFingerprint = useMemo(() => JSON.stringify(initialStudents), [initialStudents]);
  useEffect(() => {
    setStudents(initialStudents);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [studentsFingerprint]);
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<ManagedStudentRow | null>(null);
  const [displayName, setDisplayName] = useState("");
  const [nim, setNim] = useState("");
  const [semester, setSemester] = useState("");
  const [nimVerified, setNimVerified] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const saveIdentity = useSavingServerFn(updateStudentIdentity);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return students;
    return students.filter((item) =>
      [item.display_name, item.nim ?? "", item.username ?? "", item.study_program_name ?? ""].some(
        (field) => field.toLowerCase().includes(q),
      ),
    );
  }, [students, query]);

  const pager = usePagination(filtered, 15);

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
        <div className="relative w-full sm:w-80">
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
        {message && (
          <p role="status" className="text-sm text-muted-foreground">
            {message}
          </p>
        )}
      </div>

      <div className="portal-table-scroll overflow-x-auto rounded-2xl border bg-card shadow-sm">
        <Table>
          <TableHeader className="portal-gradient">
            <TableRow className="hover:bg-transparent">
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
                <TableCell colSpan={7} className="py-10 text-center text-sm text-muted-foreground">
                  Belum ada data mahasiswa yang cocok.
                </TableCell>
              </TableRow>
            ) : (
              pager.pageItems.map((student, index) => (
                <TableRow
                  key={student.user_id}
                  className="odd:bg-background even:bg-muted/40 hover:bg-campus-gold/10"
                >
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
              ))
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
