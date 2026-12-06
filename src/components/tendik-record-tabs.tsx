import {
  Plus,
  Trash2,
  Award,
  FileBadge,
  GraduationCap,
  BookOpen,
  NotebookPen,
  BookMarked,
} from "lucide-react";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { tendikCategories, type TendikRecord } from "@/lib/tendik-schema";
import { confirmAction } from "./confirm-dialog";
const categoryIcons = {
  certification: FileBadge,
  award: Award,
  external_education: GraduationCap,
  training: BookOpen,
  other: NotebookPen,
};

export function TendikRecordTabs({
  records,
  onChange,
  disabled = false,
}: {
  records: TendikRecord[];
  onChange?: (records: TendikRecord[]) => void;
  disabled?: boolean;
}) {
  function update(id: string, patch: Partial<TendikRecord>) {
    onChange?.(records.map((record) => (record.id === id ? { ...record, ...patch } : record)));
  }
  return (
    <section className="min-w-0 space-y-4 border-t pt-6">
      <h2 className="flex items-center gap-2 text-xl font-bold">
        <BookMarked aria-hidden="true" className="size-5 text-primary" />
        Rekam Jejak Tendik
      </h2>
      <Tabs defaultValue="certification" className="min-w-0">
        <div className="overflow-x-auto pb-2">
          <TabsList
            className="h-auto w-max justify-start gap-2 rounded-2xl border bg-muted/50 p-1.5"
            aria-label="Kategori rekam jejak tendik"
          >
            {tendikCategories.map((category) => {
              const Icon = categoryIcons[category.key];
              return (
                <TabsTrigger
                  key={category.key}
                  value={category.key}
                  className="group gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-muted-foreground transition-all hover:bg-background hover:text-primary data-[state=active]:bg-(image:--brand-gradient) data-[state=active]:text-primary-foreground data-[state=active]:shadow-md"
                >
                  <Icon aria-hidden="true" className="size-4 shrink-0 text-campus-gold" />
                  {category.label}
                  <span className="text-xs opacity-75">
                    {records.filter((record) => record.category === category.key).length}
                  </span>
                </TabsTrigger>
              );
            })}
          </TabsList>
        </div>
        {tendikCategories.map((category) => {
          const rows = records.filter((record) => record.category === category.key);
          return (
            <TabsContent key={category.key} value={category.key} className="space-y-3">
              {onChange && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={disabled}
                  onClick={() =>
                    onChange([
                      ...records,
                      {
                        id: crypto.randomUUID(),
                        category: category.key,
                        title: "",
                        institution: "",
                        year: "",
                        notes: "",
                      },
                    ])
                  }
                >
                  <Plus />
                  Tambah {category.label.toLowerCase()}
                </Button>
              )}
              <div className="overflow-hidden rounded-2xl border bg-card shadow-sm">
                <div className="overflow-x-auto">
                  <Table className="min-w-[640px]">
                    <TableHeader className="portal-gradient [&_th]:h-12 [&_th]:text-xs [&_th]:font-bold [&_th]:uppercase [&_th]:tracking-wide [&_th]:text-primary-foreground">
                      <TableRow className="border-0 hover:bg-transparent">
                        <TableHead className="w-12 text-center">No.</TableHead>
                        <TableHead>Nama / Kegiatan</TableHead>
                        <TableHead>Instansi / Penyelenggara</TableHead>
                        <TableHead className="w-24">Tahun</TableHead>
                        <TableHead>Keterangan</TableHead>
                        {onChange && <TableHead className="w-12">Aksi</TableHead>}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {rows.map((record, index) => (
                        <TableRow
                          key={record.id}
                          className="align-top transition-colors odd:bg-background even:bg-muted/40 hover:bg-campus-gold/10"
                        >
                          <TableCell className="py-4 text-center text-xs font-bold text-muted-foreground">
                            {index + 1}
                          </TableCell>
                          <TableCell className="min-w-48 whitespace-normal break-words py-4 font-semibold leading-6 text-foreground">
                            {onChange ? (
                              <Input
                                aria-label={`Nama ${category.label.toLowerCase()} ${index + 1}`}
                                required
                                maxLength={300}
                                value={record.title}
                                disabled={disabled}
                                onChange={(e) => update(record.id, { title: e.target.value })}
                              />
                            ) : (
                              record.title
                            )}
                          </TableCell>
                          <TableCell className="min-w-48 whitespace-normal break-words py-4 text-muted-foreground">
                            {onChange ? (
                              <Input
                                aria-label={`Instansi ${index + 1}`}
                                maxLength={300}
                                value={record.institution}
                                disabled={disabled}
                                onChange={(e) => update(record.id, { institution: e.target.value })}
                              />
                            ) : (
                              record.institution || "—"
                            )}
                          </TableCell>
                          <TableCell className="py-4">
                            {onChange ? (
                              <Input
                                aria-label={`Tahun ${index + 1}`}
                                className="w-24"
                                inputMode="numeric"
                                pattern="[0-9]{4}|"
                                maxLength={4}
                                value={record.year}
                                disabled={disabled}
                                onChange={(e) => update(record.id, { year: e.target.value })}
                              />
                            ) : record.year ? (
                              <span className="inline-flex rounded-full bg-campus-gold/20 px-2.5 py-0.5 text-xs font-bold text-foreground">
                                {record.year}
                              </span>
                            ) : (
                              "—"
                            )}
                          </TableCell>
                          <TableCell className="min-w-48 whitespace-pre-wrap break-words py-4 text-muted-foreground">
                            {onChange ? (
                              <Textarea
                                aria-label={`Keterangan ${index + 1}`}
                                rows={2}
                                maxLength={2000}
                                value={record.notes}
                                disabled={disabled}
                                onChange={(e) => update(record.id, { notes: e.target.value })}
                              />
                            ) : (
                              record.notes || "—"
                            )}
                          </TableCell>
                          {onChange && (
                            <TableCell>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                title="Hapus entri"
                                aria-label={`Hapus ${record.title || category.label}`}
                                disabled={disabled}
                                onClick={async () => {
                                  if (await confirmAction("Hapus entri rekam jejak ini?"))
                                    onChange(records.filter((item) => item.id !== record.id));
                                }}
                              >
                                <Trash2 className="text-destructive" />
                              </Button>
                            </TableCell>
                          )}
                        </TableRow>
                      ))}
                      {!rows.length && (
                        <TableRow>
                          <TableCell
                            colSpan={onChange ? 6 : 5}
                            className="py-10 text-center text-muted-foreground"
                          >
                            Data {category.label.toLowerCase()} belum tersedia.
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </div>
              </div>
            </TabsContent>
          );
        })}
      </Tabs>
    </section>
  );
}
