import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type {
  AnnotationReplyRow,
  DocumentAnnotationRow,
  GuidanceDocumentVersionRow,
} from "@/lib/ebimbingan-database";
import { getGuidanceSignedUrl, replyDocumentAnnotation } from "@/lib/ebimbingan.functions";
import { EbimbinganPdfReviewer } from "./ebimbingan-pdf-reviewer";

vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) => fn,
}));

vi.mock("@/lib/ebimbingan.functions", () => ({
  getGuidanceSignedUrl: vi.fn(async () => ({ url: "https://example.com/mock.docx" })),
  createDocumentAnnotation: vi.fn(),
  replyDocumentAnnotation: vi.fn(async () => ({ reply: { id: "rep-new" } })),
  resolveDocumentAnnotation: vi.fn(),
}));

const sampleVersion: GuidanceDocumentVersionRow = {
  id: "ver-2",
  document_id: "doc-1",
  version_number: 2,
  file_path: "proj-1/v2.docx",
  file_name: "bab1-revisi.docx",
  mime_type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  file_size: 2 * 1024 * 1024,
  note: "Perbaikan sistematika bab 1",
  uploaded_by: "stu-1",
  created_at: "2026-12-06T00:00:00Z",
};

const sampleAnnotations: DocumentAnnotationRow[] = [
  {
    id: "ann-1",
    version_id: "ver-2",
    page_number: 2,
    selected_text: "Latar belakang masih terlalu umum",
    rects: [{ x: 0.1, y: 0.2, width: 0.4, height: 0.03 }],
    highlight_color: "#fde047",
    comment: "Fokuskan pada regulasi terbaru.",
    status: "open",
    author_id: "lec-1",
    author_name: "Dr. Budi Santoso",
    created_at: "2026-12-06T01:00:00Z",
  },
  {
    id: "ann-2",
    version_id: "ver-2",
    page_number: 5,
    selected_text: "Metode penelitian normatif",
    rects: [{ x: 0.1, y: 0.5, width: 0.3, height: 0.03 }],
    highlight_color: "#fde047",
    comment: "Tambahkan pendekatan perundang-undangan.",
    status: "resolved",
    author_id: "lec-1",
    author_name: "Dr. Budi Santoso",
    created_at: "2026-12-06T01:30:00Z",
  },
];

const sampleReplies: AnnotationReplyRow[] = [
  {
    id: "rep-1",
    annotation_id: "ann-1",
    author_id: "stu-1",
    author_name: "Andi Pratama",
    body: "Akan diperbaiki pada versi berikutnya.",
    created_at: "2026-12-06T01:15:00Z",
  },
];

describe("EbimbinganPdfReviewer", () => {
  it("menampilkan filter anotasi revisi, kirim balasan via Enter, dan sembunyikan ubah status saat tervalidasi", async () => {
    const onChanged = vi.fn(async () => undefined);
    render(
      <EbimbinganPdfReviewer
        projectId="proj-1"
        version={sampleVersion}
        annotations={sampleAnnotations}
        replies={sampleReplies}
        canAnnotate={false}
        canParticipate={true}
        stageValidated={true}
        onChanged={onChanged}
      />,
    );

    await waitFor(() => {
      expect(getGuidanceSignedUrl).toHaveBeenCalledWith({
        data: { project_id: "proj-1", file_path: "proj-1/v2.docx" },
      });
    });

    expect(screen.getByText(/Versi 2 — bab1-revisi\.docx/)).toBeTruthy();
    expect(screen.getByText(/Fokuskan pada regulasi terbaru\./)).toBeTruthy();
    expect(screen.getByText(/Tambahkan pendekatan perundang-undangan\./)).toBeTruthy();
    expect(screen.getByText(/Akan diperbaiki pada versi berikutnya\./)).toBeTruthy();
    expect(screen.queryByText("Tandai Selesai")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Terbuka (1)" }));
    expect(screen.getByText(/Fokuskan pada regulasi terbaru\./)).toBeTruthy();
    expect(screen.queryByText(/Tambahkan pendekatan perundang-undangan\./)).toBeNull();

    const replyInput = screen.getByPlaceholderText("Tanggapi catatan ini…");
    fireEvent.change(replyInput, { target: { value: "Siap Prof, sudah diperbarui." } });
    fireEvent.keyDown(replyInput, { key: "Enter" });

    await waitFor(() => {
      expect(replyDocumentAnnotation).toHaveBeenCalledWith({
        data: { annotation_id: "ann-1", body: "Siap Prof, sudah diperbarui." },
      });
    });
    expect(onChanged).toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Selesai (1)" }));
    expect(screen.getByText(/Tambahkan pendekatan perundang-undangan\./)).toBeTruthy();
    expect(screen.queryByText(/Fokuskan pada regulasi terbaru\./)).toBeNull();
  });
});
