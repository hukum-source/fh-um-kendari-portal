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

  it("menyediakan sinkronisasi Google Scholar sederhana pada tab Publikasi Jurnal", async () => {
    const onEntriesChange = vi.fn();
    const onScholarSynced = vi.fn();
    syncScholarMock.mockResolvedValue({
      google_scholar_url: "https://scholar.google.com/citations?user=DosenTest1",
      syncInfo: {
        last_synced_at: "2026-12-06T04:00:00.000Z",
        citations: 128,
        h_index: 6,
        i10_index: 4,
      },
      inserted: [
        {
          id: "journal-scholar-1",
          lecturer_id: "lect-1",
          category: "journals",
          title: "Reformasi Hukum Adat di Sulawesi Tenggara",
          year: 2025,
          details: {
            journal_name: "Jurnal Hukum FH UMK",
            scholar_source: "google_scholar",
          },
          public_url:
            "https://scholar.google.com/citations?view_op=view_citation&citation_for_view=x1",
          evidence_path: null,
          status: "published",
          review_note: "",
          submitted_at: "2026-12-06T04:00:00.000Z",
          reviewed_by: null,
          reviewed_at: null,
          published_at: "2026-12-06T04:00:00.000Z",
          created_at: "2026-12-06T04:00:00.000Z",
          updated_at: "2026-12-06T04:00:00.000Z",
        },
      ],
      updated: [],
      insertedCount: 1,
      updatedCount: 0,
      skippedManualCount: 0,
    });

    render(
      <AcademicEntryManager
        profile={
          {
            id: "lect-1",
            user_id: "user-1",
            full_name: "Dr. Budi Santoso, S.H., M.H.",
            google_scholar_url: null,
          } as never
        }
        entries={[]}
        reviewer={false}
        currentUserId="user-1"
        onEntriesChange={onEntriesChange}
        onScholarSynced={onScholarSynced}
      />,
    );

    fireEvent.click(screen.getByRole("tab", { name: "Publikasi Jurnal" }));

    const urlInput = screen.getByLabelText("URL Google Scholar");
    expect(urlInput).toBeVisible();

    fireEvent.change(urlInput, {
      target: { value: "https://scholar.google.com/citations?user=DosenTest1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Sinkronkan Data Terbaru" }));

    await waitFor(() => {
      expect(syncScholarMock).toHaveBeenCalledWith({
        data: {
          lecturer_id: "lect-1",
          google_scholar_url: "https://scholar.google.com/citations?user=DosenTest1",
        },
      });
    });

    expect(screen.getByText("Data Google Scholar berhasil diperbarui.")).toBeVisible();
    expect(screen.queryByLabelText("URL Google Scholar")).not.toBeInTheDocument();
    expect(screen.getByText(/Sitasi: 128 · h-index: 6 · i10-index: 4/)).toBeVisible();
    expect(onEntriesChange).toHaveBeenCalled();
    expect(onScholarSynced).toHaveBeenCalled();
  });
});
