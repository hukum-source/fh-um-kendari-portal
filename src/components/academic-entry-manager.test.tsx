import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { importMock, syncScholarMock } = vi.hoisted(() => ({
  importMock: vi.fn(),
  syncScholarMock: vi.fn(),
}));

vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) => fn,
}));

vi.mock("@/hooks/use-saving-server-fn", () => ({
  useSavingServerFn: (fn: unknown) => fn,
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    storage: {
      from: () => ({
        upload: vi.fn(),
        remove: vi.fn(),
      }),
    },
  },
}));

vi.mock("@/lib/lecturer.functions", () => ({
  saveAcademicEntry: vi.fn(),
  reviewAcademicEntry: vi.fn(),
  deleteAcademicEntry: vi.fn(),
  importAcademicEntries: importMock,
  syncGoogleScholar: syncScholarMock,
}));

vi.mock("@/lib/private-files.functions", () => ({
  downloadPrivateFile: vi.fn(),
}));

import { AcademicEntryManager } from "./academic-entry-manager";

describe("AcademicEntryManager impor Excel / CSV per tab", () => {
  beforeEach(() => {
    importMock.mockReset();
    syncScholarMock.mockReset();
  });

  it("menyesuaikan kolom impor dengan tab yang dipilih dan mengimpor baris valid dari CSV", async () => {
    const onEntriesChange = vi.fn();
    importMock.mockResolvedValue({
      count: 1,
      inserted: [
        {
          id: "entry-new-1",
          lecturer_id: "lect-1",
          category: "community_service",
          title: "Pendampingan Hukum UMKM",
          year: 2025,
          details: {
            role: "Ketua",
            partner: "Pelaku UMKM",
            location: "Kendari",
            output: "Panduan",
          },
          public_url: "https://fh.umkendari.ac.id/pkm",
          evidence_path: null,
          status: "published",
          review_note: "",
          submitted_at: "2026-12-06T00:00:00.000Z",
          reviewed_by: null,
          reviewed_at: null,
          published_at: "2026-12-06T00:00:00.000Z",
          created_at: "2026-12-06T00:00:00.000Z",
          updated_at: "2026-12-06T00:00:00.000Z",
        },
      ],
    });

    render(
      <AcademicEntryManager
        profile={
          {
            id: "lect-1",
            user_id: "user-1",
            full_name: "Dr. Budi Santoso, S.H., M.H.",
          } as never
        }
        entries={[]}
        reviewer={false}
        currentUserId="user-1"
        onEntriesChange={onEntriesChange}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Impor Excel \/ CSV/i }));
    expect(screen.getByText(/Impor Excel \/ CSV — Tab Penelitian/i)).toBeVisible();

    fireEvent.click(screen.getByRole("tab", { name: "Pengabdian kepada Masyarakat" }));
    expect(
      screen.getByText(/Impor Excel \/ CSV — Tab Pengabdian kepada Masyarakat/i),
    ).toBeVisible();

    const csvText = [
      "Judul pengabdian,Tahun,Peran dosen,Mitra atau sasaran,Lokasi,Luaran,Tautan luaran",
      "Pendampingan Hukum UMKM,2025,Ketua,Pelaku UMKM,Kendari,Panduan,https://fh.umkendari.ac.id/pkm",
    ].join("\n");

    const fileInput = screen.getByLabelText(/Pilih berkas Excel/i);
    const csvFile = {
      name: "pkm.csv",
      type: "text/csv",
      text: async () => csvText,
    } as unknown as File;

    fireEvent.change(fileInput, { target: { files: [csvFile] } });

    await waitFor(() => {
      expect(screen.getByText("Pendampingan Hukum UMKM")).toBeVisible();
    });
    expect(screen.getByText("1 baris valid")).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: /Impor & Terbitkan \(1\)/i }));

    await waitFor(() => {
      expect(importMock).toHaveBeenCalledWith({
        data: {
          lecturer_id: "lect-1",
          category: "community_service",
          action: "publish",
          entries: [
            {
              title: "Pendampingan Hukum UMKM",
              year: 2025,
              details: {
                role: "Ketua",
                partner: "Pelaku UMKM",
                location: "Kendari",
                output: "Panduan",
              },
              public_url: "https://fh.umkendari.ac.id/pkm",
            },
          ],
        },
      });
    });
    expect(onEntriesChange).toHaveBeenCalled();
  });

});
