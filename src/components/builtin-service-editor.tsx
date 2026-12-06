import type { BuiltinSettings } from "@/lib/builtin-service-settings";
import { serviceConfig } from "@/lib/service-config";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Save, LoaderCircle } from "lucide-react";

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
  return (
    <Dialog
      open={value !== null}
      onOpenChange={(open) => {
        if (!open && !busy) onChange(null);
      }}
    >
      <DialogContent className="max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Edit formulir layanan bawaan</DialogTitle>
        </DialogHeader>
        {value && (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              onSave();
            }}
          >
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
              <Label htmlFor="builtin-desc">Deskripsi</Label>
              <Textarea
                id="builtin-desc"
                value={value.description}
                onChange={(e) => onChange({ ...value, description: e.target.value })}
              />
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={value.enabled}
                onChange={(e) => onChange({ ...value, enabled: e.target.checked })}
              />
              Aktifkan layanan
            </label>
            <div className="grid gap-1.5">
              <Label htmlFor="builtin-title">Label judul pengajuan</Label>
              <Input
                id="builtin-title"
                required
                value={value.titleLabel}
                onChange={(e) => onChange({ ...value, titleLabel: e.target.value })}
              />
            </div>
            {serviceConfig[value.service].fields.map((field) => (
              <div key={field.key} className="grid gap-1.5">
                <Label htmlFor={`builtin-${field.key}`}>{field.label}</Label>
                <Input
                  id={`builtin-${field.key}`}
                  required
                  value={value.fieldLabels[field.key] ?? ""}
                  onChange={(e) =>
                    onChange({
                      ...value,
                      fieldLabels: { ...value.fieldLabels, [field.key]: e.target.value },
                    })
                  }
                />
              </div>
            ))}
            <div className="grid gap-1.5">
              <Label htmlFor="builtin-file">Label berkas</Label>
              <Input
                id="builtin-file"
                required
                value={value.fileLabel}
                onChange={(e) => onChange({ ...value, fileLabel: e.target.value })}
              />
            </div>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => onChange(null)}
              >
                Batal
              </Button>
              <Button disabled={busy} type="submit">
                {busy ? (
                  <LoaderCircle className="size-4 animate-spin" />
                ) : (
                  <Save className="size-4" />
                )}
                Simpan formulir
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
