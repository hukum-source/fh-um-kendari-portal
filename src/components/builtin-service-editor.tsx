import {
  builtinFieldTypes,
  builtinSlugs,
  effectiveBuiltinFields,
  type BuiltinField,
  type BuiltinSettings,
} from "@/lib/builtin-service-settings";
import { serviceConfig } from "@/lib/service-config";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ArrowDown, ArrowUp, GripVertical, LoaderCircle, Plus, Save, Trash2 } from "lucide-react";

const fieldTypeLabels: Record<(typeof builtinFieldTypes)[number], string> = {
  text: "Jawaban singkat",
  textarea: "Paragraf",
  select: "Dropdown",
  checkboxes: "Kotak centang",
  date: "Tanggal",
  number: "Angka",
  url: "Tautan URL",
};

function createBuiltinFieldKey(existingKeys: Set<string>) {
  let key = "";
  do {
    const suffix = crypto.randomUUID().replace(/-/g, "").slice(0, 8);
    key = `kolom_${suffix}`;
  } while (existingKeys.has(key));
  return key;
}

export function BuiltinServiceEditor({
  value,
  onChange,
  onSave,
  busy,
  error,
}: {
  value: BuiltinSettings | null;
  onChange: (value: BuiltinSettings | null) => void;
  onSave: () => void;
  busy: boolean;
  error: string;
}) {
  if (!value) return null;

  const fields: BuiltinField[] = effectiveBuiltinFields(value).map((f) => ({
    key: f.key,
    label: f.label,
    type: f.type,
    ...(f.options ? { options: [...f.options] } : {}),
    required: Boolean(f.required),
    ...(f.max ? { max: f.max } : {}),
    ...(f.helpText ? { helpText: f.helpText } : {}),
  }));
  const fileRequired = value.fileRequired ?? serviceConfig[value.service].fileRequired;

  function updateFields(nextFields: BuiltinField[]) {
    if (!value) return;
    onChange({
      ...value,
      fields: nextFields,
      fieldLabels: Object.fromEntries(nextFields.map((f) => [f.key, f.label || f.key])),
    });
  }

  function patchField(key: string, patch: Partial<BuiltinField>) {
    updateFields(
      fields.map((f) => {
        if (f.key !== key) return f;
        const merged = { ...f, ...patch };
        if (
          (merged.type === "select" || merged.type === "checkboxes") &&
          (!merged.options || merged.options.length === 0)
        ) {
          merged.options = ["Pilihan 1"];
        }
        return merged;
      }),
    );
  }

  function addField() {
    const existingKeys = new Set(fields.map((f) => f.key));
    updateFields([
      ...fields,
      {
        key: createBuiltinFieldKey(existingKeys),
        label: "Pertanyaan baru",
        type: "text",
        required: false,
        helpText: "",
      },
    ]);
  }

  function moveField(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= fields.length) return;
    const copy = [...fields];
    const [moved] = copy.splice(index, 1);
    if (!moved) return;
    copy.splice(target, 0, moved);
    updateFields(copy);
  }

  return (
    <form
      className="space-y-5 rounded-2xl border bg-card p-4 sm:p-6"
      onSubmit={(e) => {
        e.preventDefault();
        onSave();
      }}
    >
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-bold">Edit layanan</h3>
          <p className="text-xs text-muted-foreground">Formulir layanan bawaan</p>
        </div>
        <Button type="button" variant="ghost" disabled={busy} onClick={() => onChange(null)}>
          Tutup
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="builtin-name">Nama layanan</Label>
          <Input
            id="builtin-name"
            required
            value={value.label}
            onChange={(e) => onChange({ ...value, label: e.target.value })}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="builtin-slug">Slug / alamat URL</Label>
          <Input
            id="builtin-slug"
            value={builtinSlugs[value.service]}
            readOnly
            disabled
            aria-describedby="builtin-slug-note"
          />
          <p id="builtin-slug-note" className="text-xs text-muted-foreground">
            Alamat URL layanan bawaan tetap (/layanan/{builtinSlugs[value.service]}).
          </p>
        </div>
      </div>

      <div className="grid gap-1.5">
        <Label htmlFor="builtin-desc">Deskripsi</Label>
        <Textarea
          id="builtin-desc"
          value={value.description}
          onChange={(e) => onChange({ ...value, description: e.target.value })}
        />
      </div>

      <div className="flex items-center gap-2">
        <input
          id="builtin-published"
          type="checkbox"
          checked={value.enabled}
          onChange={(e) => onChange({ ...value, enabled: e.target.checked })}
        />
        <Label htmlFor="builtin-published">Publikasikan layanan</Label>
      </div>

      <div className="grid gap-3 rounded-xl border bg-muted/20 p-4 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="builtin-title">Label judul pengajuan</Label>
          <Input
            id="builtin-title"
            required
            value={value.titleLabel}
            onChange={(e) => onChange({ ...value, titleLabel: e.target.value })}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="builtin-file">Label berkas</Label>
          <Input
            id="builtin-file"
            required
            value={value.fileLabel}
            onChange={(e) => onChange({ ...value, fileLabel: e.target.value })}
          />
        </div>
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <input
            type="checkbox"
            checked={fileRequired}
            onChange={(e) => onChange({ ...value, fileRequired: e.target.checked })}
          />
          Berkas wajib diunggah
        </label>
      </div>

      <div className="space-y-3 border-t pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="font-semibold">Pertanyaan formulir</h4>
          <Button type="button" variant="outline" size="sm" onClick={addField}>
            <Plus className="mr-1 size-4" />
            Tambah pertanyaan
          </Button>
        </div>

        {fields.map((f, i) => {
          const options = f.options ?? [];
          return (
            <div key={f.key} className="space-y-3 rounded-xl border bg-muted/20 p-4">
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <GripVertical className="size-4" />
                <span>Pertanyaan {i + 1}</span>
                <span className="flex-1" />
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={i === 0}
                  aria-label={`Geser pertanyaan ${i + 1} ke atas`}
                  onClick={() => moveField(i, -1)}
                >
                  <ArrowUp className="size-4" />
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={i === fields.length - 1}
                  aria-label={`Geser pertanyaan ${i + 1} ke bawah`}
                  onClick={() => moveField(i, 1)}
                >
                  <ArrowDown className="size-4" />
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={fields.length <= 1}
                  aria-label={`Hapus pertanyaan ${i + 1}`}
                  onClick={() => updateFields(fields.filter((item) => item.key !== f.key))}
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>

              <Input
                aria-label="Judul pertanyaan"
                required
                value={f.label}
                onChange={(e) => patchField(f.key, { label: e.target.value })}
              />

              <div className="grid gap-2 sm:grid-cols-2">
                <select
                  aria-label="Jenis jawaban"
                  className="h-10 rounded-md border bg-background px-3 text-sm"
                  value={f.type}
                  onChange={(e) =>
                    patchField(f.key, {
                      type: e.target.value as (typeof builtinFieldTypes)[number],
                    })
                  }
                >
                  {builtinFieldTypes.map((typeKey) => (
                    <option key={typeKey} value={typeKey}>
                      {fieldTypeLabels[typeKey]}
                    </option>
                  ))}
                </select>
                <Input
                  aria-label="Petunjuk pertanyaan"
                  placeholder="Deskripsi/petunjuk (opsional)"
                  value={f.helpText ?? ""}
                  onChange={(e) => patchField(f.key, { helpText: e.target.value })}
                />
              </div>

              {(f.type === "select" || f.type === "checkboxes") && (
                <div className="space-y-2">
                  <Label>Item pilihan</Label>
                  {options.map((option, index) => (
                    <div key={index} className="flex items-center gap-2">
                      <span className="text-xs text-muted-foreground">{index + 1}.</span>
                      <Input
                        aria-label={`Item ${index + 1} — ${f.label}`}
                        value={option}
                        onChange={(e) =>
                          patchField(f.key, {
                            options: options.map((item, optIdx) =>
                              optIdx === index ? e.target.value : item,
                            ),
                          })
                        }
                      />
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        title="Hapus item"
                        aria-label={`Hapus item ${index + 1} — ${f.label}`}
                        disabled={options.length <= 1}
                        onClick={() =>
                          patchField(f.key, {
                            options: options.filter((_, optIdx) => optIdx !== index),
                          })
                        }
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  ))}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={options.length >= 30}
                    onClick={() => patchField(f.key, { options: [...options, ""] })}
                  >
                    <Plus className="mr-1 size-4" />
                    Tambah item
                  </Button>
                </div>
              )}

              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={Boolean(f.required)}
                  onChange={(e) => patchField(f.key, { required: e.target.checked })}
                />
                Wajib diisi
              </label>
            </div>
          );
        })}
      </div>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" disabled={busy} onClick={() => onChange(null)}>
          Batal
        </Button>
        <Button disabled={busy} type="submit">
          {busy ? (
            <LoaderCircle className="mr-2 size-4 animate-spin" />
          ) : (
            <Save className="mr-2 size-4" />
          )}
          Simpan layanan
        </Button>
      </div>
    </form>
  );
}
