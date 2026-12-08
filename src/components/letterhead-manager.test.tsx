import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { emptyLetterhead, type Letterhead } from "@/lib/letterhead";

const mocks = vi.hoisted(() => ({
  getLetterhead: vi.fn(),
  saveLetterhead: vi.fn(),
  importWordLetterhead: vi.fn(),
}));

vi.mock("@tanstack/react-start", () => ({
  useServerFn: () => mocks.getLetterhead,
}));

vi.mock("@/hooks/use-saving-server-fn", () => ({
  useSavingServerFn: () => mocks.saveLetterhead,
}));

vi.mock("@/lib/letterhead.functions", () => ({
  getLetterhead: mocks.getLetterhead,
  saveLetterhead: mocks.saveLetterhead,
}));

vi.mock("@/lib/letterhead-word", () => ({
  importWordLetterhead: mocks.importWordLetterhead,
}));

vi.mock("@/components/image-upload-field", () => ({
  ImageUploadField: ({
    id,
    label,
    value,
    onChange,
  }: {
    id: string;
    label: string;
    value: string;
    onChange: (v: string) => void;
  }) => (
    <div>
      <label htmlFor={id}>{label}</label>
      <input id={id} value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  ),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    storage: {
      from: () => ({
        download: vi.fn(),
      }),
    },
  },
}));

vi.mock("./confirm-dialog", () => ({
  confirmAction: vi.fn().mockResolvedValue(true),
}));

import { LetterheadManager } from "./letterhead-manager";

describe("LetterheadManager pengaturan kop Portrait & Landscape bersamaan", () => {
  const initialKop: Letterhead = {
    ...emptyLetterhead,
    portrait_enabled: true,
    landscape_enabled: true,
    template_html: "<p>KOP PORTRAIT AWAL</p>",
    footer_html: "<p>FOOTER PORTRAIT AWAL</p>",
    template_name: "kop-portrait.docx",
    template_path: "11111111-1111-4111-8111-111111111111.docx",
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getLetterhead.mockResolvedValue({ letterhead: initialKop });
    mocks.saveLetterhead.mockResolvedValue({ saved: true });
    mocks.importWordLetterhead.mockResolvedValue({
      template_html: "<p>KOP LANDSCAPE BARU</p>",
      footer_html: "<p>FOOTER LANDSCAPE BARU</p>",
      template_name: "kop-landscape.docx",
      template_path: "22222222-2222-4222-8222-222222222222.docx",
      detected_orientation: "landscape",
    });
  });

  afterEach(() => {
    cleanup();
  });

  it("mengizinkan pengaktifan mode Portrait dan Landscape bersamaan serta unggah kop Landscape", async () => {
    render(<LetterheadManager />);

    const portraitCheck = (await screen.findByLabelText(
      "Aktifkan Mode Portrait",
    )) as HTMLInputElement;
    const landscapeCheck = screen.getByLabelText("Aktifkan Mode Landscape") as HTMLInputElement;

    expect(portraitCheck.checked).toBe(true);
    expect(landscapeCheck.checked).toBe(true);

    // Switch to Kop Landscape tab & upload Word landscape template
    fireEvent.click(screen.getByRole("button", { name: /Kop Landscape/i }));

    const landscapeInput = document.getElementById("kop-word-landscape") as HTMLInputElement;
    const file = new File([new Uint8Array([80, 75])], "kop-landscape.docx", {
      type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    });
    fireEvent.change(landscapeInput, { target: { files: [file] } });

    await waitFor(() => expect(mocks.importWordLetterhead).toHaveBeenCalledWith(file));
    await waitFor(() => expect(document.body.textContent).toContain("KOP LANDSCAPE BARU"));
    expect(document.body.textContent).toContain("FOOTER LANDSCAPE BARU");

    // Switch preview back to Portrait -> Portrait kop/footer still intact
    fireEvent.click(screen.getByRole("button", { name: "Pratinjau Portrait" }));
    expect(document.body.textContent).toContain("KOP PORTRAIT AWAL");
    expect(document.body.textContent).toContain("FOOTER PORTRAIT AWAL");

    // Save -> saves both portrait_enabled & landscape_enabled simultaneously plus landscape fields
    fireEvent.click(screen.getByRole("button", { name: /Simpan kop/i }));
    await waitFor(() => expect(mocks.saveLetterhead).toHaveBeenCalledTimes(1));
    expect(mocks.saveLetterhead).toHaveBeenCalledWith({
      data: expect.objectContaining({
        portrait_enabled: true,
        landscape_enabled: true,
        template_html: "<p>KOP PORTRAIT AWAL</p>",
        landscape_template_html: "<p>KOP LANDSCAPE BARU</p>",
        landscape_footer_html: "<p>FOOTER LANDSCAPE BARU</p>",
        landscape_template_name: "kop-landscape.docx",
        landscape_template_path: "22222222-2222-4222-8222-222222222222.docx",
      }),
    });
  });
});
