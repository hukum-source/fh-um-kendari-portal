import { ServiceDocumentLink } from "./service-document-link";
import { readChoices } from "@/lib/custom-service-answers";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Save, LoaderCircle } from "lucide-react";

export type EditableSubmission = {
  id: string;
  code: string;
  title: string;
  details: Record<string, string>;
};
export type EditableField = {
  key: string;
  label: string;
  type: string;
  required?: boolean;
  options?: string[];
};
export function SubmissionEditDialog({
  value,
  fields,
  titleLabel,
  onChange,
  onSave,
  busy,
  error,
}: {
  value: EditableSubmission | null;
  fields: EditableField[];
  titleLabel?: string;
  onChange: (value: EditableSubmission | null) => void;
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
          <DialogTitle>Edit pengajuan mahasiswa</DialogTitle>
          <DialogDescription>{value?.code}</DialogDescription>
        </DialogHeader>
        {value && (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              onSave();
            }}
          >
            {titleLabel && (
              <div className="grid gap-1.5">
                <Label htmlFor="edit-submission-title">{titleLabel}</Label>
                <Input
                  id="edit-submission-title"
                  required
                  value={value.title}
                  onChange={(e) => onChange({ ...value, title: e.target.value })}
                />
              </div>
            )}
            {fields.map((field) => {
              const id = `edit-answer-${field.key}`;
              const update = (answer: string) =>
                onChange({ ...value, details: { ...value.details, [field.key]: answer } });
              return (
                <div key={field.key} className="grid gap-1.5">
                  <Label htmlFor={id}>
                    {field.label}
                    {field.required ? " *" : ""}
                  </Label>
                  {field.type === "file" ? (
                    <ServiceDocumentLink value={value.details[field.key] ?? ""} />
                  ) : field.type === "multiple_choice" ? (
                    <div className="space-y-2">
                      {field.options?.map((option) => (
                        <label key={option} className="flex items-center gap-2 text-sm">
                          <input
                            type="radio"
                            name={id}
                            required={Boolean(field.required)}
                            checked={value.details[field.key] === option}
                            onChange={() => update(option)}
                          />
                          {option}
                        </label>
                      ))}
                    </div>
                  ) : ["select", "dropdown"].includes(field.type) ? (
                    <select
                      id={id}
                      className="h-10 rounded-md border bg-background px-3 text-sm"
                      required={Boolean(field.required)}
                      value={value.details[field.key] ?? ""}
                      onChange={(e) => update(e.target.value)}
                    >
                      <option value="">Pilih</option>
                      {field.options?.map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </select>
                  ) : field.type === "checkboxes" ? (
                    <div className="space-y-2">
                      {field.options?.map((option) => {
                        const selected = readChoices(value.details[field.key] ?? "");
                        return (
                          <label key={option} className="flex items-center gap-2 text-sm">
                            <input
                              type="checkbox"
                              checked={selected.includes(option)}
                              onChange={(e) =>
                                update(
                                  JSON.stringify(
                                    e.target.checked
                                      ? [...selected, option]
                                      : selected.filter((item) => item !== option),
                                  ),
                                )
                              }
                            />
                            {option}
                          </label>
                        );
                      })}
                    </div>
                  ) : ["textarea", "paragraph"].includes(field.type) ? (
                    <Textarea
                      id={id}
                      required={Boolean(field.required)}
                      value={value.details[field.key] ?? ""}
                      onChange={(e) => update(e.target.value)}
                    />
                  ) : (
                    <Input
                      id={id}
                      type={
                        field.type === "number" ? "number" : field.type === "date" ? "date" : "text"
                      }
                      required={Boolean(field.required)}
                      value={value.details[field.key] ?? ""}
                      onChange={(e) => update(e.target.value)}
                    />
                  )}
                </div>
              );
            })}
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
                Simpan pengajuan
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
