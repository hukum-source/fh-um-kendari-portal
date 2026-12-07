import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

const { save } = vi.hoisted(() => ({ save: vi.fn() }));
vi.mock("@/hooks/use-saving-server-fn", () => ({ useSavingServerFn: () => save }));
vi.mock("@tanstack/react-start", () => ({ useServerFn: () => vi.fn() }));
vi.mock("@/lib/accounts.functions", () => ({
  createPortalAccount: vi.fn(),
  importPortalAccounts: vi.fn(),
  setPortalAccountRole: vi.fn(),
  deletePortalAccount: vi.fn(),
  listPortalAccounts: vi.fn(),
  resetPortalAccountPassword: vi.fn(),
  updatePortalAccount: vi.fn(),
}));
import { AccountsManager } from "./accounts-manager";

const account = {
  id: "00000000-0000-4000-8000-000000000001",
  email: "uji@example.invalid",
  emailConfirmed: true,
  displayName: "[CONTOH] Uji Peran",
  username: null,
  nim: null,
  nidn: null,
  roles: ["super_admin"] as Array<"super_admin">,
};
beforeEach(() => {
  save.mockReset();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});
it("mengubah peran melalui Aksi akun dan mempertahankan pembacaan hasil", async () => {
  save.mockResolvedValue({ saved: true });
  render(
    <AccountsManager
      initialData={{ accounts: [account], currentUserId: account.id, limited: false }}
    />,
  );
  fireEvent.keyDown(screen.getByRole("button", { name: `Aksi untuk ${account.displayName}` }), {
    key: "ArrowDown",
  });
  fireEvent.click(await screen.findByRole("menuitem", { name: "Atur peran" }));
  const dialog = await screen.findByRole("dialog");
  fireEvent.click(
    within(dialog).getByRole("switch", { name: `Admin untuk ${account.displayName}` }),
  );
  await waitFor(() =>
    expect(save).toHaveBeenCalledWith({
      data: { userId: account.id, role: "admin", enabled: true },
    }),
  );
  await waitFor(() =>
    expect(
      within(dialog).getByRole("switch", { name: `Admin untuk ${account.displayName}` }),
    ).toBeChecked(),
  );
});
it("membuat akun manual dengan kata sandi awal dan peran yang dipilih", async () => {
  save.mockResolvedValue({
    account: {
      ...account,
      id: "00000000-0000-4000-8000-000000000002",
      nim: "2026001",
      nidn: "00112233",
      roles: ["admin"],
    },
  });
  render(
    <AccountsManager
      initialData={{ accounts: [account], currentUserId: account.id, limited: false }}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Tambah akun" }));
  const dialog = await screen.findByRole("dialog");
  fireEvent.change(within(dialog).getByLabelText("Nama lengkap"), {
    target: { value: "[CONTOH] Akun Baru" },
  });
  fireEvent.change(within(dialog).getByLabelText("Email"), {
    target: { value: "baru@example.invalid" },
  });
  fireEvent.change(within(dialog).getByLabelText("NIM"), { target: { value: "2026001" } });
  fireEvent.click(within(dialog).getByRole("checkbox", { name: "Dosen" }));
  fireEvent.change(within(dialog).getByLabelText("NIDN"), { target: { value: "00112233" } });
  fireEvent.change(within(dialog).getByLabelText("Kata sandi sementara"), {
    target: { value: "Awal-uji-123" },
  });
  fireEvent.click(within(dialog).getByRole("checkbox", { name: /^Admin$/ }));
  fireEvent.change(within(dialog).getByLabelText("Username"), { target: { value: "admin.uji" } });
  fireEvent.click(within(dialog).getByRole("button", { name: "Buat akun" }));
  await waitFor(() =>
    expect(save).toHaveBeenCalledWith({
      data: {
        displayName: "[CONTOH] Akun Baru",
        email: "baru@example.invalid",
        nim: "2026001",
        nidn: "00112233",
        username: "admin.uji",
        password: "Awal-uji-123",
        roles: ["student", "lecturer", "admin"],
      },
    }),
  );
  expect(await screen.findByText("2026001")).toBeVisible();
});
it("mengonfirmasi status akun otomatis setelah reset kata sandi", async () => {
  save.mockResolvedValue({ done: "set", emailConfirmed: true });
  const pendingAccount = { ...account, emailConfirmed: false };
  render(
    <AccountsManager
      initialData={{ accounts: [pendingAccount], currentUserId: pendingAccount.id, limited: false }}
    />,
  );
  expect(screen.getByText("Menunggu")).toBeVisible();
  fireEvent.keyDown(
    screen.getByRole("button", { name: `Aksi untuk ${pendingAccount.displayName}` }),
    { key: "ArrowDown" },
  );
  fireEvent.click(await screen.findByRole("menuitem", { name: "Reset kata sandi" }));
  const dialog = await screen.findByRole("dialog");
  fireEvent.change(within(dialog).getByLabelText("Atau atur kata sandi baru"), {
    target: { value: "SandiBaru-123" },
  });
  fireEvent.click(within(dialog).getByRole("button", { name: "Simpan kata sandi" }));
  await waitFor(() =>
    expect(save).toHaveBeenCalledWith({
      data: { mode: "set", userId: pendingAccount.id, password: "SandiBaru-123" },
    }),
  );
  expect(await screen.findByText("Terkonfirmasi")).toBeVisible();
  expect(screen.queryByText("Menunggu")).toBeNull();
});

it("mengimpor banyak akun pengguna melalui file CSV", async () => {
  save.mockResolvedValue({
    created: [
      {
        id: "00000000-0000-4000-8000-000000000003",
        email: "impor1@example.invalid",
        emailConfirmed: true,
        displayName: "[CONTOH] Impor Satu",
        username: null,
        nim: "2026999",
        nidn: null,
        roles: ["student"],
      },
    ],
    failed: [],
  });
  render(
    <AccountsManager
      initialData={{ accounts: [account], currentUserId: account.id, limited: false }}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Impor Excel / CSV" }));
  const dialog = await screen.findByRole("dialog");
  const fileInput = within(dialog).getByLabelText("Pilih berkas Excel (.xlsx) atau CSV (.csv)");
  const csvFile = new File(
    [
      "Nama Lengkap,Email,Peran,NIM,Kata Sandi\n[CONTOH] Impor Satu,impor1@example.invalid,Mahasiswa,2026999,Awal1234",
    ],
    "akun.csv",
    { type: "text/csv" },
  );
  Object.defineProperty(csvFile, "text", {
    value: async () =>
      "Nama Lengkap,Email,Peran,NIM,Kata Sandi\n[CONTOH] Impor Satu,impor1@example.invalid,Mahasiswa,2026999,Awal1234",
  });
  fireEvent.change(fileInput, { target: { files: [csvFile] } });

  await within(dialog).findByText("Siap impor");
  fireEvent.click(within(dialog).getByRole("button", { name: /Impor 1 akun/i }));

  await waitFor(() =>
    expect(save).toHaveBeenCalledWith({
      data: {
        accounts: [
          {
            displayName: "[CONTOH] Impor Satu",
            email: "impor1@example.invalid",
            nim: "2026999",
            nidn: null,
            username: null,
            password: "Awal1234",
            roles: ["student"],
          },
        ],
      },
    }),
  );
  expect(await screen.findByText("[CONTOH] Impor Satu")).toBeVisible();
});

it("mengimpor akun mahasiswa via CSV tanpa kolom email menggunakan NIM", async () => {
  save.mockResolvedValue({
    created: [
      {
        id: "00000000-0000-4000-8000-000000000004",
        email: "nim.2026777@noemail.fhumk.local",
        emailConfirmed: true,
        displayName: "[CONTOH] Tanpa Email",
        username: null,
        nim: "2026777",
        nidn: null,
        roles: ["student"],
      },
    ],
    failed: [],
  });
  render(
    <AccountsManager
      initialData={{ accounts: [account], currentUserId: account.id, limited: false }}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Impor Excel / CSV" }));
  const dialog = await screen.findByRole("dialog");
  const fileInput = within(dialog).getByLabelText("Pilih berkas Excel (.xlsx) atau CSV (.csv)");
  const csvBody =
    "Nama Lengkap,Peran,NIM,Kata Sandi\n[CONTOH] Tanpa Email,Mahasiswa,2026777,Awal1234";
  const csvFile = new File([csvBody], "mahasiswa.csv", { type: "text/csv" });
  Object.defineProperty(csvFile, "text", { value: async () => csvBody });
  fireEvent.change(fileInput, { target: { files: [csvFile] } });

  await within(dialog).findByText("Tanpa email (login via NIM/ID)");
  fireEvent.click(within(dialog).getByRole("button", { name: /Impor 1 akun/i }));

  await waitFor(() =>
    expect(save).toHaveBeenCalledWith({
      data: {
        accounts: [
          {
            displayName: "[CONTOH] Tanpa Email",
            email: null,
            nim: "2026777",
            nidn: null,
            username: null,
            password: "Awal1234",
            roles: ["student"],
          },
        ],
      },
    }),
  );
  expect(await screen.findByText("[CONTOH] Tanpa Email")).toBeVisible();
  expect(screen.getByText("Tanpa email (login NIM/ID)")).toBeVisible();
});
