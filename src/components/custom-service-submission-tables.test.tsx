import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CustomServiceSubmissionTables } from "./custom-service-submission-tables";

vi.mock("./service-document-link", () => ({
  ServiceDocumentLink: ({ value }: { value: string }) => <span>{value}</span>,
}));

vi.mock("./service-result-download", () => ({
  ServiceResultDownload: ({ id }: { id: string }) => <span>Unduh {id}</span>,
}));

function makeSubmission(overrides: Record<string, unknown>) {
  return {
    id: "sub-1",
    code: "SK-001",
    service_slug: "suket-aktif-kuliah",
    service_title: "Suket Aktif Kuliah",
    student_name: "Siti Aminah",
    student_nim: "22101001",
    status: "submitted",
    created_at: "2026-12-07T02:00:00.000Z",
    answers: { nama: "Siti Aminah", keperluan: "Beasiswa" },
    fields_snapshot: [
      { id: "nama", label: "Nama Mahasiswa", type: "text" },
      { id: "keperluan", label: "Keperluan", type: "text" },
    ],
    result_file_path: null,
    ...overrides,
  } as unknown as Parameters<typeof CustomServiceSubmissionTables>[0]["submissions"][number];
}

describe("CustomServiceSubmissionTables", () => {
  it("menghapus header dan kolom Mahasiswa / NIM pada tabel Suket Aktif Kuliah", () => {
    render(
      <CustomServiceSubmissionTables
        services={[
          {
            slug: "suket-aktif-kuliah",
            title: "Suket Aktif Kuliah",
            fields: [
              { id: "nama", label: "Nama Mahasiswa", type: "text" },
              { id: "keperluan", label: "Keperluan", type: "text" },
            ],
          },
        ]}
        submissions={[makeSubmission({})]}
        actions={() => <button type="button">Aksi</button>}
      />,
    );

    const table = screen.getByRole("table", { name: "Pengajuan Suket Aktif Kuliah" });
    expect(within(table).queryByText("Mahasiswa / NIM")).not.toBeInTheDocument();
    expect(within(table).queryByText("22101001")).not.toBeInTheDocument();
    expect(within(table).getByText("Kode")).toBeInTheDocument();
    expect(within(table).getByText("Nama Mahasiswa")).toBeInTheDocument();
    expect(within(table).getByText("Keperluan")).toBeInTheDocument();
    expect(within(table).getByText("SK-001")).toBeInTheDocument();
  });

  it("menyesuaikan colSpan baris kosong ketika kolom Mahasiswa / NIM dihapus pada Suket Aktif Kuliah", () => {
    render(
      <CustomServiceSubmissionTables
        services={[
          {
            slug: "suket-aktif-kuliah",
            title: "Suket Aktif Kuliah",
            fields: [{ id: "keperluan", label: "Keperluan", type: "text" }],
          },
        ]}
        submissions={[]}
        actions={() => null}
      />,
    );

    const emptyCell = screen.getByText("Belum ada pengajuan layanan ini.").closest("td");
    expect(emptyCell).toHaveAttribute("colspan", "6");
  });

  it("tetap menampilkan kolom Mahasiswa / NIM pada layanan tambahan selain Suket Aktif Kuliah", () => {
    render(
      <CustomServiceSubmissionTables
        services={[
          {
            slug: "izin-penelitian",
            title: "Izin Penelitian",
            fields: [{ id: "judul", label: "Judul Penelitian", type: "text" }],
          },
        ]}
        submissions={[
          makeSubmission({
            id: "sub-2",
            code: "IP-001",
            service_slug: "izin-penelitian",
            service_title: "Izin Penelitian",
            student_name: "Budi Santoso",
            student_nim: "22101002",
            answers: { judul: "Hukum Adat" },
            fields_snapshot: [{ id: "judul", label: "Judul Penelitian", type: "text" }],
          }),
        ]}
        actions={() => <button type="button">Aksi</button>}
      />,
    );

    const table = screen.getByRole("table", { name: "Pengajuan Izin Penelitian" });
    expect(within(table).getByText("Mahasiswa / NIM")).toBeInTheDocument();
    expect(within(table).getByText("Budi Santoso")).toBeInTheDocument();
    expect(within(table).getByText("22101002")).toBeInTheDocument();
  });
});
