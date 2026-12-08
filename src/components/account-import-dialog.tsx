// @ts-nocheck -- unfinished work-in-progress module; depends on APIs not implemented yet.
import { useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  LoaderCircle,
  Upload,
} from "lucide-react";
import { useSavingServerFn } from "@/hooks/use-saving-server-fn";
import { importPortalAccounts } from "@/lib/accounts.functions";
import { accountRoles } from "@/lib/account-create-schema";
import {
  ACCOUNT_ROLE_LABELS,
  ACCOUNT_TEMPLATE_HEADERS,
  buildAccountTemplateCsv,
  buildAccountTemplateXlsx,
  evaluateAccountMatrix,
  MAX_ACCOUNT_IMPORT_ROWS,
  parseAccountImportFile,
  toCreateAccountInput,
  type AccountImportExisting,
  type AccountImportFileData,
  type AccountImportRole,
} from "@/lib/account-import";
import { deliverFile } from "@/lib/file-download";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

type ImportResult = Awaited<ReturnType<typeof importPortalAccounts>>;

export function AccountImportDialog({
  existingAccounts,
  onImported,
}: {
  existingAccounts: ReadonlyArray<AccountImportExisting>;
  onImported: (result: ImportResult) => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [fileData, setFileData] = useState<AccountImportFileData | null>(null);
  const [selectedSheet, setSelectedSheet] = useState("");
  const [defaultRole, setDefaultRole] = useState<AccountImportRole | "">("");
  const [defaultPassword, setDefaultPassword] = useState("");
  const [showDefaultPassword, setShowDefaultPassword] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [serverFailed, setServerFailed] = useState<ImportResult["failed"]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  const importBatch = useSavingServerFn(importPortalAccounts);

  function resetState() {
    setFileData(null);
    setSelectedSheet("");
    setDefaultRole("");
    setDefaultPassword("");
    setShowDefaultPassword(false);
    setParseError(null);
    setServerFailed([]);
    if (fileRef.current) fileRef.current.value = "";
  }

  const activeSheet = useMemo(() => {
    if (!fileData) return null;
    return fileData.sheets.find((s) => s.name === selectedSheet) ?? fileData.sheets[0] ?? null;
  }, [fileData, selectedSheet]);

  const evaluated = useMemo(() => {
    if (!activeSheet) return null;
    return evaluateAccountMatrix(activeSheet.matrix, {
      defaultRole: defaultRole || null,
      defaultPassword,
      existingAccounts,
    });
  }, [activeSheet, defaultRole, defaultPassword, existingAccounts]);

  const parsedRows = evaluated?.rows ?? [];
  const validRows = parsedRows.filter((row) => row.errors.length === 0);
  const invalidRows = parsedRows.filter((row) => row.errors.length > 0);
  const tooManyRows = validRows.length > MAX_ACCOUNT_IMPORT_ROWS;
  const missingColumns = evaluated?.missingColumns ?? [];

  async function handleDownloadTemplate(format: "xlsx" | "csv") {
    if (format === "xlsx") {
      const bytes = buildAccountTemplateXlsx();
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      await deliverFile(
        new Blob([copy], {
          type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        }),
        "template-impor-akun.xlsx",
      );
      return;
    }
    const csv = buildAccountTemplateCsv();
    await deliverFile(
      new Blob([csv], { type: "text/csv;charset=utf-8" }),
      "template-impor-akun.csv",
    );
  }

  async function handleFileChange(file: File | null) {
    setParseError(null);
    setServerFailed([]);
    if (!file) {
      setFileData(null);
      setSelectedSheet("");
      return;
    }
    try {
      const parsed = await parseAccountImportFile(file);
      const firstSheet =
        parsed.sheets.find((sheet) => sheet.name === parsed.selectedSheet) ?? parsed.sheets[0];
      if (!firstSheet || firstSheet.matrix.length <= 1) {
        setFileData(null);
        setSelectedSheet("");
        setParseError(
          "Berkas tidak berisi baris data pengguna. Pastikan baris pertama berisi nama kolom.",
        );
        return;
      }
      setFileData(parsed);
      setSelectedSheet(parsed.selectedSheet);
    } catch (error) {
      setFileData(null);
      setSelectedSheet("");
      setParseError(
        error instanceof Error ? error.message : "Berkas Excel/CSV belum dapat dibaca.",
      );
    }
  }

  async function submitImport() {
    if (validRows.length === 0 || tooManyRows || missingColumns.length > 0) return;
    setBusy(true);
    setParseError(null);
    setServerFailed([]);
    try {
      const result = await importBatch({
        data: {
          accounts: validRows.map(toCreateAccountInput),
        },
      });
      onImported(result);
      if (result.failed.length === 0) {
        setOpen(false);
        resetState();
      } else {
        setServerFailed(result.failed);
      }
    } catch (error) {
      setParseError(error instanceof Error ? error.message : "Impor akun belum dapat diproses.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (busy) return;
        setOpen(nextOpen);
        if (!nextOpen) resetState();
      }}
    >
      <DialogTrigger asChild>
        <Button type="button" variant="outline">
          <FileSpreadsheet aria-hidden="true" /> Impor Excel / CSV
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Impor akun dari Excel atau CSV</DialogTitle>
          <DialogDescription>
            Unggah berkas <span className="font-medium">.xlsx</span> atau{" "}
            <span className="font-medium">.csv</span> untuk membuat akun secara massal (maksimal{" "}
            {MAX_ACCOUNT_IMPORT_ROWS} akun per impor).
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="rounded-lg border bg-muted/30 p-3">
            <p className="text-xs font-medium text-foreground">Kolom yang dikenali:</p>
            <p className="mt-1 text-xs leading-5 text-muted-foreground">
              {ACCOUNT_TEMPLATE_HEADERS.map((header, index) => (
                <span key={header}>
                  {index > 0 ? " · " : ""}
                  <span className={index === 0 ? "font-semibold text-foreground" : ""}>
                    {header}
                    {index === 0 ? " (Wajib)" : ""}
                    {header === "Email" ? " (Opsional jika ada NIM/NIDN/Username)" : ""}
                  </span>
                </span>
              ))}
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Nilai kolom Peran:{" "}
              <span className="font-medium text-foreground">
                Mahasiswa, Dosen, Tendik, Admin, Super Admin
              </span>{" "}
              (pisahkan dengan koma jika lebih dari satu peran).
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => void handleDownloadTemplate("xlsx")}
              >
                <Download aria-hidden="true" className="size-3.5" /> Unduh Template Excel (.xlsx)
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => void handleDownloadTemplate("csv")}
              >
                <Download aria-hidden="true" className="size-3.5" /> Unduh Template CSV (.csv)
              </Button>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
            <div className="grid gap-1.5">
              <Label htmlFor="account-import-file">
                Pilih berkas Excel (.xlsx) atau CSV (.csv)
              </Label>
              <Input
                ref={fileRef}
                id="account-import-file"
                type="file"
                accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                disabled={busy}
                onChange={(event) => void handleFileChange(event.target.files?.[0] ?? null)}
              />
            </div>
            {fileData && fileData.sheets.length > 1 && (
              <div className="grid gap-1.5">
                <Label htmlFor="account-import-sheet">Lembar kerja (Sheet)</Label>
                <select
                  id="account-import-sheet"
                  className="h-9 rounded-md border border-input bg-background px-3 text-sm"
                  disabled={busy}
                  value={selectedSheet}
                  onChange={(event) => setSelectedSheet(event.target.value)}
                >
                  {fileData.sheets.map((sheet) => (
                    <option key={sheet.name} value={sheet.name}>
                      {sheet.name} ({Math.max(0, sheet.matrix.length - 1)} baris)
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="import-default-role">Peran bawaan (bila kolom Peran kosong)</Label>
              <select
                id="import-default-role"
                className="h-9 rounded-md border border-input bg-background px-3 text-sm"
                disabled={busy}
                value={defaultRole}
                onChange={(event) => setDefaultRole(event.target.value as AccountImportRole | "")}
              >
                <option value="">Wajib diisi di berkas</option>
                {accountRoles.map((role) => (
                  <option key={role} value={role}>
                    {ACCOUNT_ROLE_LABELS[role]}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="import-default-password">
                Kata sandi bawaan (bila kolom Kata Sandi kosong)
              </Label>
              <div className="flex gap-2">
                <Input
                  id="import-default-password"
                  type={showDefaultPassword ? "text" : "password"}
                  autoComplete="new-password"
                  maxLength={72}
                  disabled={busy}
                  value={defaultPassword}
                  placeholder="Minimal 6 karakter (opsional)"
                  onChange={(event) => setDefaultPassword(event.target.value)}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  disabled={busy}
                  aria-label={
                    showDefaultPassword
                      ? "Sembunyikan kata sandi bawaan"
                      : "Tampilkan kata sandi bawaan"
                  }
                  onClick={() => setShowDefaultPassword((v) => !v)}
                >
                  {showDefaultPassword ? <EyeOff /> : <Eye />}
                </Button>
              </div>
              {defaultPassword.length > 0 && defaultPassword.length < 6 && (
                <p className="text-xs text-destructive">Kata sandi bawaan minimal 6 karakter.</p>
              )}
            </div>
          </div>

          {parseError && (
            <p
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive"
            >
              <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              <span>{parseError}</span>
            </p>
          )}

          {missingColumns.length > 0 && (
            <p
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive"
            >
              <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
              <span>Kolom wajib belum ditemukan di berkas: {missingColumns.join(", ")}.</span>
            </p>
          )}

          {serverFailed.length > 0 && (
            <div
              role="alert"
              className="space-y-1.5 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-xs text-destructive"
            >
              <p className="font-semibold">{serverFailed.length} akun gagal dibuat di server:</p>
              <ul className="max-h-28 list-disc space-y-1 overflow-auto pl-4">
                {serverFailed.map((item) => (
                  <li key={`${item.index}-${item.email}`}>
                    <span className="font-medium">{item.displayName || item.email}</span> (
                    {item.email}): {item.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {fileData && parsedRows.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <p className="font-medium text-foreground">
                  Pratinjau <span className="text-primary">{fileData.fileName}</span>:{" "}
                  <span>{validRows.length} baris valid</span>
                  {invalidRows.length > 0 && (
                    <span className="text-destructive">
                      {" "}
                      · {invalidRows.length} baris bermasalah (dilewati)
                    </span>
                  )}
                </p>
                {tooManyRows && (
                  <p className="text-destructive">
                    Maksimal {MAX_ACCOUNT_IMPORT_ROWS} akun valid dalam sekali impor.
                  </p>
                )}
              </div>

              <div className="max-h-64 overflow-auto rounded-lg border bg-background">
                <table className="w-full min-w-[600px] border-collapse text-left text-xs">
                  <thead className="sticky top-0 border-b bg-muted/80 text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 font-medium">Baris</th>
                      <th className="px-3 py-2 font-medium">Nama &amp; Email</th>
                      <th className="px-3 py-2 font-medium">Peran</th>
                      <th className="px-3 py-2 font-medium">Identitas</th>
                      <th className="px-3 py-2 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {parsedRows.slice(0, 50).map((row) => {
                      const hasError = row.errors.length > 0;
                      const idSummary = [
                        row.nim ? `NIM: ${row.nim}` : "",
                        row.nidn ? `NIDN: ${row.nidn}` : "",
                        row.username ? `@${row.username}` : "",
                      ]
                        .filter(Boolean)
                        .join(" · ");
                      return (
                        <tr
                          key={row.rowNumber}
                          className={hasError ? "bg-destructive/5" : "hover:bg-muted/30"}
                        >
                          <td className="px-3 py-2 align-top text-muted-foreground">
                            {row.rowNumber}
                          </td>
                          <td className="px-3 py-2 align-top">
                            <p className="font-medium text-foreground">
                              {row.displayName || (
                                <span className="italic text-muted-foreground">—</span>
                              )}
                            </p>
                            <p className="break-all text-muted-foreground">
                              {row.email || "Tanpa email (login via NIM/ID)"}
                            </p>
                          </td>
                          <td className="px-3 py-2 align-top text-foreground">
                            {row.roles.length > 0
                              ? row.roles.map((r) => ACCOUNT_ROLE_LABELS[r]).join(", ")
                              : "—"}
                          </td>
                          <td className="px-3 py-2 align-top text-muted-foreground">
                            {idSummary || "—"}
                          </td>
                          <td className="px-3 py-2 align-top">
                            {hasError ? (
                              <span className="text-destructive">{row.errors.join(" ")}</span>
                            ) : (
                              <span className="font-medium text-emerald-700 dark:text-emerald-400">
                                Siap impor
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {parsedRows.length > 50 && (
                  <p className="border-t bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                    Menampilkan 50 dari {parsedRows.length} baris.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => {
              setOpen(false);
              resetState();
            }}
          >
            Batal
          </Button>
          <Button
            type="button"
            className="portal-gradient"
            disabled={busy || validRows.length === 0 || tooManyRows || missingColumns.length > 0}
            onClick={() => void submitImport()}
          >
            {busy ? (
              <LoaderCircle aria-hidden="true" className="animate-spin" />
            ) : (
              <Upload aria-hidden="true" />
            )}{" "}
            Impor {validRows.length > 0 ? `${validRows.length} akun` : ""}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
