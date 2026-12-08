import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import type { ManagedStudentRow } from "@/lib/dashboard.functions";

const { save } = vi.hoisted(() => ({ save: vi.fn() }));
vi.mock("@/hooks/use-saving-server-fn", () => ({ useSavingServerFn: () => save }));
vi.mock("@/lib/dashboard.functions", () => ({
  updateStudentIdentity: vi.fn(),
  bulkVerifyStudentNim: vi.fn(),
}));

import { StudentIdentityManager } from "./student-identity-manager";

const students: ManagedStudentRow[] = [
  {
    user_id: "11111111-1111-4111-8111-111111111111",
    display_name: "Andi Pratama",
    username: null,
    nim: "2026001",
    nim_verified: false,
    study_program_id: null,
    study_program_name: "Ilmu Hukum (S1)",
    semester: 2,
    updated_at: "2026-01-01T00:00:00Z",
  },
  {
    user_id: "22222222-2222-4222-8222-222222222222",
    display_name: "Budi Santoso",
    username: null,
    nim: "2026002",
    nim_verified: false,
    study_program_id: null,
    study_program_name: "Ilmu Hukum (S1)",
    semester: 4,
    updated_at: "2026-01-01T00:00:00Z",
  },
  {
    user_id: "33333333-3333-4333-8333-333333333333",
    display_name: "Citra Dewi",
    username: null,
    nim: null,
    nim_verified: false,
    study_program_id: null,
    study_program_name: "Ilmu Hukum (S1)",
    semester: 1,
    updated_at: "2026-01-01T00:00:00Z",
  },
];

beforeEach(() => {
  save.mockReset();
});

it("memilih dan memverifikasi NIM mahasiswa secara massal", async () => {
  save.mockResolvedValue({
    updated: [
      {
        user_id: "11111111-1111-4111-8111-111111111111",
        nim_verified: true,
        updated_at: "2026-12-07T10:00:00Z",
      },
      {
        user_id: "22222222-2222-4222-8222-222222222222",
        nim_verified: true,
        updated_at: "2026-12-07T10:00:00Z",
      },
    ],
    skippedNoNim: 0,
    skippedProtected: 0,
  });

  render(<StudentIdentityManager initialStudents={students} />);

  fireEvent.click(screen.getByRole("button", { name: /Pilih semua belum diverifikasi \(2\)/i }));
  expect(screen.getByText("2 mahasiswa dipilih")).toBeVisible();

  fireEvent.click(screen.getByRole("button", { name: /Verifikasi NIM \(2\)/i }));

  await waitFor(() =>
    expect(save).toHaveBeenCalledWith({
      data: {
        userIds: ["11111111-1111-4111-8111-111111111111", "22222222-2222-4222-8222-222222222222"],
        nimVerified: true,
      },
    }),
  );

  expect(await screen.findByText("2 NIM mahasiswa berhasil diverifikasi.")).toBeVisible();
  expect(screen.getAllByText("Terverifikasi")).toHaveLength(2);
});

it("memfilter mahasiswa berdasarkan status verifikasi NIM dan membatalkan verifikasi massal", async () => {
  const mixed: ManagedStudentRow[] = [{ ...students[0]!, nim_verified: true }, students[1]!];

  save.mockResolvedValue({
    updated: [
      {
        user_id: "11111111-1111-4111-8111-111111111111",
        nim_verified: false,
        updated_at: "2026-12-07T10:05:00Z",
      },
    ],
    skippedNoNim: 0,
    skippedProtected: 0,
  });

  render(<StudentIdentityManager initialStudents={mixed} />);

  fireEvent.click(screen.getByRole("button", { name: /Terverifikasi \(1\)/i }));
  expect(screen.getByText("Andi Pratama")).toBeVisible();
  expect(screen.queryByText("Budi Santoso")).toBeNull();

  fireEvent.click(screen.getByRole("checkbox", { name: "Pilih Andi Pratama" }));
  fireEvent.click(screen.getByRole("button", { name: "Batalkan Verifikasi" }));

  await waitFor(() =>
    expect(save).toHaveBeenCalledWith({
      data: {
        userIds: ["11111111-1111-4111-8111-111111111111"],
        nimVerified: false,
      },
    }),
  );

  expect(await screen.findByText("Verifikasi NIM untuk 1 mahasiswa dibatalkan.")).toBeVisible();
});

it("menyinkronkan daftar mahasiswa saat prop initialStudents diperbarui", () => {
  const { rerender } = render(<StudentIdentityManager initialStudents={students} />);
  expect(screen.getByText("Andi Pratama")).toBeVisible();

  rerender(
    <StudentIdentityManager
      initialStudents={[
        {
          ...students[0]!,
          display_name: "Andi Pratama S.H.",
          nim_verified: true,
          updated_at: "2026-12-08T01:00:00Z",
        },
        ...students.slice(1),
      ]}
    />,
  );

  expect(screen.getByText("Andi Pratama S.H.")).toBeVisible();
  expect(screen.getByText("Terverifikasi")).toBeVisible();
});
