import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { getMock, readMock, deleteMock } = vi.hoisted(() => ({
  getMock: vi.fn(),
  readMock: vi.fn(),
  deleteMock: vi.fn(),
}));

vi.mock("@/lib/announcements.functions", () => ({
  getMyNotifications: getMock,
  markNotificationRead: readMock,
  deleteReadNotifications: deleteMock,
}));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    channel: () => ({
      on: () => ({
        subscribe: () => ({}),
      }),
    }),
    removeChannel: vi.fn(),
  },
}));

import { NotificationBell } from "./notification-bell";

const idUnread = "11111111-1111-4111-8111-111111111111";
const idReadA = "22222222-2222-4222-8222-222222222222";
const idReadB = "33333333-3333-4333-8333-333333333333";

describe("NotificationBell penghapusan notifikasi terbaca", () => {
  beforeEach(() => {
    getMock.mockReset().mockResolvedValue({
      notifications: [
        {
          id: idUnread,
          title: "Belum Dibaca",
          body: "Pesan baru",
          href: "/dashboard",
          read_at: null,
          created_at: "2026-12-06T01:00:00.000Z",
        },
        {
          id: idReadA,
          title: "Terbaca A",
          body: "Sudah dibaca A",
          href: "/dashboard",
          read_at: "2026-12-06T01:01:00.000Z",
          created_at: "2026-12-06T01:00:00.000Z",
        },
        {
          id: idReadB,
          title: "Terbaca B",
          body: "Sudah dibaca B",
          href: "/dashboard",
          read_at: "2026-12-06T01:02:00.000Z",
          created_at: "2026-12-06T01:00:00.000Z",
        },
      ],
    });
    readMock.mockReset().mockResolvedValue({ saved: true });
    deleteMock.mockReset().mockResolvedValue({ deletedIds: [idReadA, idReadB] });
  });

  it("hanya mengizinkan hapus untuk notifikasi terbaca serta mendukung hapus massal", async () => {
    render(<NotificationBell userId="44444444-4444-4444-8444-444444444444" />);

    const bell = await screen.findByRole("button", { name: /Notifikasi, 1 belum dibaca/i });
    fireEvent.click(bell);

    await screen.findByText("Belum Dibaca");
    expect(screen.queryByRole("button", { name: "Hapus notifikasi Belum Dibaca" })).toBeNull();
    expect(screen.getByRole("button", { name: "Hapus notifikasi Terbaca A" })).toBeTruthy();

    fireEvent.click(screen.getByLabelText("Pilih semua terbaca (2)"));
    fireEvent.click(screen.getByRole("button", { name: "Hapus (2)" }));

    await waitFor(() =>
      expect(deleteMock).toHaveBeenCalledWith({
        data: { ids: [idReadA, idReadB] },
      }),
    );
    expect(screen.queryByText("Terbaca A")).toBeNull();
    expect(screen.queryByText("Terbaca B")).toBeNull();
    expect(screen.getByText("Belum Dibaca")).toBeTruthy();
  });
});
