import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { defaultBuiltinSettings, type BuiltinSettings } from "@/lib/builtin-service-settings";
import { BuiltinServiceEditor } from "./builtin-service-editor";

function Harness({
  initial,
  onSave,
}: {
  initial: BuiltinSettings;
  onSave: (value: BuiltinSettings) => void;
}) {
  const [value, setValue] = useState<BuiltinSettings | null>(initial);
  return (
    <BuiltinServiceEditor
      value={value}
      onChange={setValue}
      onSave={() => {
        if (value) onSave(value);
      }}
      busy={false}
      error=""
    />
  );
}

describe("BuiltinServiceEditor", () => {
  it("menampilkan editor setara form tambahan untuk menghapus, mengubah, dan menambah kolom", () => {
    const onSave = vi.fn();
    render(<Harness initial={defaultBuiltinSettings("cek_plagiasi")} onSave={onSave} />);

    expect(screen.getByText("Edit layanan")).toBeTruthy();
    expect(screen.getByLabelText("Nama layanan")).toBeTruthy();
    expect(screen.getByLabelText("Slug / alamat URL")).toBeTruthy();
    expect(screen.getByText("Pertanyaan formulir")).toBeTruthy();

    // Hapus kolom ke-3 (Konsentrasi)
    fireEvent.click(screen.getByRole("button", { name: "Hapus pertanyaan 3" }));

    // Tambah kolom baru dan ubah ke Dropdown + edit item pilihan
    fireEvent.click(screen.getByRole("button", { name: /Tambah pertanyaan/i }));

    const labelInputs = screen.getAllByLabelText("Judul pertanyaan") as HTMLInputElement[];
    const lastIndex = labelInputs.length - 1;
    fireEvent.change(labelInputs[lastIndex]!, { target: { value: "Program Studi" } });

    const typeSelects = screen.getAllByLabelText("Jenis jawaban") as HTMLSelectElement[];
    fireEvent.change(typeSelects[lastIndex]!, { target: { value: "select" } });

    fireEvent.change(screen.getByLabelText("Item 1 — Program Studi"), {
      target: { value: "Ilmu Hukum" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Tambah item/i }));
    fireEvent.change(screen.getByLabelText("Item 2 — Program Studi"), {
      target: { value: "Magister Hukum" },
    });

    fireEvent.click(screen.getByRole("checkbox", { name: /Berkas wajib diunggah/i }));
    fireEvent.click(screen.getByRole("button", { name: /Simpan layanan/i }));

    expect(onSave).toHaveBeenCalledTimes(1);
    const saved = onSave.mock.calls[0]![0] as BuiltinSettings;
    expect(saved.fileRequired).toBe(false);
    expect(saved.fields?.map((f) => f.label)).toEqual([
      "Nama lengkap",
      "NIM",
      "Plagiasi ke berapa",
      "Program Studi",
    ]);
    const added = saved.fields?.find((f) => f.label === "Program Studi");
    expect(added?.type).toBe("select");
    expect(added?.options).toEqual(["Ilmu Hukum", "Magister Hukum"]);
    expect(saved.fieldLabels[added!.key]).toBe("Program Studi");
  });
});
