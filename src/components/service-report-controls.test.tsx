import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultBuiltinSettings } from "@/lib/builtin-service-settings";
import { serviceKeys, type ServiceKey } from "@/lib/service-config";
import type { ServiceRequestRow } from "@/lib/services.functions";

const mocks = vi.hoisted(() => ({
  serviceReportPage: vi.fn(),
  getPrintableLetterhead: vi.fn(),
  printStudentLetterPdf: vi.fn(),
  buildServiceReportPdf: vi.fn(),
  getBuiltinServices: vi.fn(),
  listPublishedCustomServices: vi.fn(),
}));

vi.mock("@tanstack/react-start", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-start")>();
  return {
    ...actual,
    useServerFn: (fn: unknown) => fn,
  };
});

vi.mock("@/lib/services.functions", () => ({
  serviceReportPage: mocks.serviceReportPage,
  editServiceRequest: vi.fn(),
  deleteServiceRequest: vi.fn(),
  reviewServiceRequest: vi.fn(),
  submitServiceRequest: vi.fn(),
  listMyServiceRequests: vi.fn(),
  setServiceRequestArchived: vi.fn(),
}));

vi.mock("@/lib/letterhead.functions", () => ({
  getPrintableLetterhead: mocks.getPrintableLetterhead,
}));

vi.mock("@/lib/student-letter-pdf", () => ({
  printStudentLetterPdf: mocks.printStudentLetterPdf,
}));

vi.mock("@/lib/service-report-pdf", () => ({
  buildServiceReportPdf: mocks.buildServiceReportPdf,
}));

vi.mock("@/lib/builtin-services.functions", () => ({
  getBuiltinServices: mocks.getBuiltinServices,
}));

vi.mock("@/lib/service-catalog.functions", () => ({
  listPublishedCustomServices: mocks.listPublishedCustomServices,
}));

vi.mock("@/hooks/use-saving-server-fn", () => ({
  useSavingServerFn: (fn: unknown) => fn,
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: { storage: { from: () => ({ upload: vi.fn(), remove: vi.fn() }) } },
}));

vi.mock("@/components/action-menu", () => ({
  ActionMenu: () => null,
}));

import { ServiceReportControls } from "./service-report-controls";
import { AdminServices } from "./service-requests";

const sampleJudulRow: ServiceRequestRow = {
  id: "11111111-1111-4111-8111-111111111111",
  code: "SKR-010",
  service: "judul_skripsi",
  student_id: "22222222-2222-4222-8222-222222222222",
  title: "Pendaftaran Skripsi - Siti: Hukum Tata Negara",
  details: {
    nama_lengkap: "Siti Aminah",
    nim: "22101055",
    program_studi: "Ilmu Hukum",
    konsentrasi: "HTN",
    jenis_tugas_akhir: "Skripsi",
    judul_1: "Hukum Tata Negara Modern",
    judul_2: "Otonomi Daerah",
  },
  file_path: null,
  status: "submitted",
  admin_note: "",
  result_value: "",
  result_file_path: null,
  reviewed_at: null,
  archived_at: null,
  archived_by: null,
  created_at: "2026-12-06T00:00:00Z",
  updated_at: "2026-12-06T00:00:00Z",
  student_name: "Siti Aminah",
  student_nim: "22101055",
  events: [],
};

describe("ServiceReportControls & bulk export pada Pengajuan Judul Tugas Akhir", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    if (!URL.createObjectURL) {
      Object.defineProperty(URL, "createObjectURL", {
        value: vi.fn(() => "blob:mock"),
        configurable: true,
      });
    } else {
      vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:mock");
    }
    if (!URL.revokeObjectURL) {
      Object.defineProperty(URL, "revokeObjectURL", {
        value: vi.fn(),
        configurable: true,
      });
    }
    mocks.getBuiltinServices.mockResolvedValue({
      services: serviceKeys.map((k: ServiceKey) => defaultBuiltinSettings(k)),
    });
    mocks.listPublishedCustomServices.mockResolvedValue({ services: [] });
    mocks.getPrintableLetterhead.mockResolvedValue({
      letterhead: {
        logo_url: "/logo-fh-umkendari.webp",
        line1: "Universitas Muhammadiyah Kendari",
        line2: "Fakultas Hukum",
        line3: "",
        address: "Jl. KH. Ahmad Dahlan No. 10",
        contact: "fh.umkendari.ac.id",
      },
    });
    mocks.serviceReportPage.mockResolvedValue({
      count: 1,
      rows: [sampleJudulRow],
    });
    mocks.buildServiceReportPdf.mockResolvedValue(new Uint8Array([37, 80, 68, 70]));
    mocks.printStudentLetterPdf.mockResolvedValue(true);
  });

  afterEach(() => {
    cleanup();
  });

  it("memisahkan Ekspor PDF dan Cetak, menyediakan pilihan A4/F4, serta landscape default pada judul_skripsi", async () => {
    render(<ServiceReportControls scope="admin" service="judul_skripsi" status="all" query="" />);

    const paperSelect = screen.getByLabelText("Ukuran kertas") as HTMLSelectElement;
    const orientationSelect = screen.getByLabelText("Orientasi kertas") as HTMLSelectElement;
    expect(orientationSelect.value).toBe("landscape");
    expect(orientationSelect.disabled).toBe(true);

    fireEvent.change(paperSelect, { target: { value: "F4" } });
    fireEvent.click(screen.getByRole("button", { name: /Ekspor PDF/i }));

    await waitFor(() => expect(mocks.buildServiceReportPdf).toHaveBeenCalledTimes(1));
    expect(mocks.buildServiceReportPdf).toHaveBeenCalledWith(
      expect.objectContaining({
        paperSize: "F4",
        orientation: "landscape",
      }),
    );
    const pdfCallGroups = mocks.buildServiceReportPdf.mock.calls[0]![0].groups;
    expect(pdfCallGroups[0].headers.filter((h: string) => h === "Judul 1")).toHaveLength(1);
    const konsIdx = pdfCallGroups[0].headers.indexOf("Konsentrasi");
    expect(pdfCallGroups[0].headers.slice(konsIdx, konsIdx + 3)).toEqual([
      "Konsentrasi",
      "Jenis tugas akhir",
      "Judul 1",
    ]);

    fireEvent.click(screen.getByRole("button", { name: /^Cetak$/i }));
    expect(await screen.findByText(/Pratinjau Cetak/i)).toBeTruthy();
  });

  it("tabel pengajuan judul tugas akhir mendukung bulk select untuk Ekspor Excel, Ekspor PDF, dan Cetak", async () => {
    render(<AdminServices initialRequests={[sampleJudulRow]} selectedService="judul_skripsi" />);

    const headerLabels = Array.from(document.querySelectorAll("th")).map((el) =>
      el.textContent?.trim(),
    );
    const tableKonsIdx = headerLabels.indexOf("Konsentrasi");
    expect(headerLabels.slice(tableKonsIdx, tableKonsIdx + 3)).toEqual([
      "Konsentrasi",
      "Jenis tugas akhir",
      "Judul 1",
    ]);

    const rowCheckbox = await screen.findByLabelText("Pilih SKR-010");
    fireEvent.click(rowCheckbox);

    const bulkBar = await screen.findByLabelText("Aksi ekspor massal pengajuan terpilih");
    expect(bulkBar.textContent).toContain("1 pengajuan dipilih");

    fireEvent.change(screen.getByLabelText("Ukuran kertas ekspor terpilih"), {
      target: { value: "F4" },
    });

    const bulkButtons = bulkBar.querySelectorAll("button");
    const pdfBtn = Array.from(bulkButtons).find((b) => b.textContent?.includes("Ekspor PDF"))!;
    const printBtn = Array.from(bulkButtons).find((b) => b.textContent?.trim() === "Cetak")!;

    fireEvent.click(pdfBtn);
    await waitFor(() => expect(mocks.buildServiceReportPdf).toHaveBeenCalledTimes(1));
    expect(mocks.buildServiceReportPdf).toHaveBeenCalledWith(
      expect.objectContaining({
        paperSize: "F4",
        orientation: "landscape",
        letterhead: expect.objectContaining({
          line1: "Universitas Muhammadiyah Kendari",
          line2: "Fakultas Hukum",
        }),
      }),
    );

    mocks.getPrintableLetterhead.mockResolvedValueOnce({
      letterhead: {
        logo_url: "/api/public/media/home/updated-kop.png",
        line1: "UNIVERSITAS MUHAMMADIYAH KENDARI",
        line2: "FAKULTAS HUKUM BARU",
        line3: "",
        address: "Jl. Baru No. 99",
        contact: "fh.umkendari.ac.id",
        template_html: '<p><img src="/api/public/media/home/updated-kop.png">KOP TERBARU</p>',
        footer_html: "<p>FOOTER TERBARU</p>",
      },
    });
    fireEvent.click(pdfBtn);
    await waitFor(() => expect(mocks.buildServiceReportPdf).toHaveBeenCalledTimes(2));
    expect(mocks.buildServiceReportPdf).toHaveBeenLastCalledWith(
      expect.objectContaining({
        letterhead: expect.objectContaining({
          template_html: '<p><img src="/api/public/media/home/updated-kop.png">KOP TERBARU</p>',
          footer_html: "<p>FOOTER TERBARU</p>",
        }),
      }),
    );

    fireEvent.click(printBtn);
    expect(await screen.findByText(/Pratinjau Cetak — Rekap Terpilih/i)).toBeTruthy();
  });
});
