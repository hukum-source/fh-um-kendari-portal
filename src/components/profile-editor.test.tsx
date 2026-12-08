import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { updateMock, deleteMock } = vi.hoisted(() => ({
  updateMock: vi.fn(),
  deleteMock: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
  useRouter: () => ({ invalidate: vi.fn() }),
}));

vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) => {
    if (fn === updateMyProfile) return updateMock;
    if (fn === deleteMyAccount) return deleteMock;
    return vi.fn();
  },
}));

vi.mock("@/lib/dashboard.functions", () => ({
  updateMyProfile: Symbol("updateMyProfile"),
}));

vi.mock("@/lib/accounts.functions", () => ({
  deleteMyAccount: Symbol("deleteMyAccount"),
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: { signOut: vi.fn() },
    storage: {
      from: () => ({
        upload: vi.fn(),
        getPublicUrl: () => ({ data: { publicUrl: "" } }),
      }),
    },
  },
}));

vi.mock("@/components/account-security", () => ({
  AccountSecurity: () => null,
}));

vi.mock("@/components/profile-photo", () => ({
  ProfilePhoto: ({ src, alt }: { src?: string | null; alt: string }) => (
    <img src={src ?? undefined} alt={alt} />
  ),
}));

import { deleteMyAccount } from "@/lib/accounts.functions";
import { updateMyProfile } from "@/lib/dashboard.functions";
import { ProfileEditor } from "./profile-editor";

describe("ProfileEditor untuk mahasiswa", () => {
  beforeEach(() => {
    updateMock.mockReset().mockResolvedValue({ saved: true });
  });

  it("mengunci nama lengkap dan NIM untuk mahasiswa namun langsung menyimpan data diri lain", async () => {
    render(
      <ProfileEditor
        userId="22222222-2222-4222-8222-222222222222"
        role="student"
        profile={{
          display_name: "Siti Rahmawati",
          username: "siti",
          nim: "22101010",
          nidn: null,
          study_program_id: "11111111-1111-4111-8111-111111111111",
          semester: 4,
          bio: "Bio awal",
          nim_verified: true,
          photo_url: null,
        }}
        studyPrograms={[
          {
            id: "11111111-1111-4111-8111-111111111111",
            name: "Ilmu Hukum",
            degree: "S1",
          },
        ]}
      />,
    );

    const nameInput = screen.getByLabelText("Nama lengkap") as HTMLInputElement;
    expect(nameInput.disabled).toBe(true);
    expect(screen.getByText(/NIM: 22101010/)).toBeTruthy();

    const semesterSelect = screen.getByLabelText("Semester") as HTMLSelectElement;
    expect(semesterSelect.value).toBe("4");
    fireEvent.change(semesterSelect, { target: { value: "6" } });
    expect(semesterSelect.value).toBe("6");

    const bioInput = screen.getByLabelText("Bio singkat") as HTMLTextAreaElement;
    fireEvent.change(bioInput, { target: { value: "Bio baru mahasiswa" } });

    fireEvent.click(screen.getByRole("button", { name: /Simpan perubahan/i }));

    await waitFor(() => expect(updateMock).toHaveBeenCalledTimes(1));
    expect(updateMock).toHaveBeenCalledWith({
      data: {
        username: "siti",
        bio: "Bio baru mahasiswa",
        study_program_id: "11111111-1111-4111-8111-111111111111",
        semester: 6,
        photo_url: null,
      },
    });
    expect(
      screen.getByText(/Perubahan profil tersimpan langsung tanpa perlu peninjauan/i),
    ).toBeTruthy();

    const programSelect = screen.getByLabelText("Program studi") as HTMLSelectElement;
    const optionTexts = Array.from(programSelect.options).map((option) => option.text);
    expect(optionTexts).toEqual(
      expect.arrayContaining([
        "Ilmu Hukum (S1)",
        "Magister Hukum (S2)",
        "Magister Kenotariatan (S2)",
      ]),
    );
    fireEvent.change(programSelect, {
      target: { value: "00000000-0000-4000-8000-000000000103" },
    });
    expect(programSelect.value).toBe("00000000-0000-4000-8000-000000000103");
  });

  it("menyinkronkan ulang form saat prop profil berubah dan menampilkan pratinjau instan saat memilih foto", () => {
    const createObjectUrlSpy = vi
      .spyOn(URL, "createObjectURL")
      .mockReturnValue("blob:http://localhost/preview-avatar");
    const revokeObjectUrlSpy = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});

    const initialProfile = {
      display_name: "Siti Rahmawati",
      username: "siti",
      nim: "22101010",
      nidn: null,
      study_program_id: "11111111-1111-4111-8111-111111111111",
      semester: 4,
      bio: "Bio awal",
      nim_verified: true,
      photo_url: "https://cdn.example.test/old.jpg",
    };

    const { rerender } = render(
      <ProfileEditor
        userId="22222222-2222-4222-8222-222222222222"
        role="student"
        profile={initialProfile}
        studyPrograms={[]}
      />,
    );

    const fileInput = screen.getByLabelText("Foto profil") as HTMLInputElement;
    const file = new File(["avatar"], "baru.png", { type: "image/png" });
    fireEvent.change(fileInput, { target: { files: [file] } });

    const img = screen.getByAltText("Foto profil") as HTMLImageElement;
    expect(img.getAttribute("src")).toBe("blob:http://localhost/preview-avatar");

    rerender(
      <ProfileEditor
        userId="22222222-2222-4222-8222-222222222222"
        role="student"
        profile={{
          ...initialProfile,
          username: "siti.baru",
          bio: "Bio terbaru dari loader",
          semester: 6,
          photo_url: "https://cdn.example.test/new.jpg",
        }}
        studyPrograms={[]}
      />,
    );

    expect((screen.getByLabelText("Username") as HTMLInputElement).value).toBe("siti.baru");
    expect((screen.getByLabelText("Bio singkat") as HTMLTextAreaElement).value).toBe(
      "Bio terbaru dari loader",
    );
    expect((screen.getByLabelText("Semester") as HTMLSelectElement).value).toBe("6");

    createObjectUrlSpy.mockRestore();
    revokeObjectUrlSpy.mockRestore();
  });
});
