import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Tables } from "@/integrations/supabase/types";

const { listAdminNewsMock, setNewsStatusMock, deleteNewsPostMock, invalidateMock, navigateMock } =
  vi.hoisted(() => ({
    listAdminNewsMock: vi.fn(),
    setNewsStatusMock: vi.fn(),
    deleteNewsPostMock: vi.fn(),
    invalidateMock: vi.fn(),
    navigateMock: vi.fn(),
  }));

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to }: { children: React.ReactNode; to: string }) => (
    <a href={to}>{children}</a>
  ),
  useNavigate: () => navigateMock,
  useRouter: () => ({ invalidate: invalidateMock }),
}));

vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) => fn,
}));

vi.mock("@/lib/news-agenda.functions", () => ({
  listAdminNews: listAdminNewsMock,
  setNewsStatus: setNewsStatusMock,
  deleteNewsPost: deleteNewsPostMock,
}));

vi.mock("@/lib/home-content.functions", () => ({
  saveHomeContentItem: vi.fn(),
}));

import { notifyNewsUpdated } from "@/hooks/use-realtime-news";
import { NewsManager } from "./news-manager";

type NewsRow = Tables<"news_posts">;

function makeNews(overrides: Partial<NewsRow> = {}): NewsRow {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    title: "Berita Draf Awal",
    slug: "berita-draf-awal",
    summary: "Ringkasan awal",
    body: "<p>Isi awal</p>",
    cover_image_url: null,
    cover_caption: "",
    author_name: "Humas",
    category: "Akademik",
    tags: [],
    status: "draft",
    published_at: null,
    created_at: "2026-12-06T00:00:00.000Z",
    updated_at: "2026-12-06T00:00:00.000Z",
    created_by: null,
    updated_by: null,
    ...overrides,
  };
}

describe("NewsManager real-time news sync", () => {
  beforeEach(() => {
    listAdminNewsMock.mockReset();
    setNewsStatusMock.mockReset();
    deleteNewsPostMock.mockReset();
    invalidateMock.mockReset().mockResolvedValue(undefined);
    navigateMock.mockReset();
  });

  it("syncs immediately when initialNews prop updates with created or edited articles", () => {
    const first = makeNews();
    const onNewsChange = vi.fn();
    const { rerender } = render(
      <NewsManager
        initialNews={[first]}
        homeItems={[]}
        onItemsChange={vi.fn()}
        onNewsChange={onNewsChange}
      />,
    );

    expect(screen.getByText("Berita Draf Awal")).toBeTruthy();

    const created = makeNews({
      id: "22222222-2222-4222-8222-222222222222",
      title: "Berita Baru Terbit",
      slug: "berita-baru-terbit",
      status: "published",
      published_at: "2026-12-06T01:00:00.000Z",
    });

    rerender(
      <NewsManager
        initialNews={[created, { ...first, title: "Berita Draf Diperbarui" }]}
        homeItems={[]}
        onItemsChange={vi.fn()}
        onNewsChange={onNewsChange}
      />,
    );

    expect(screen.getByText("Berita Baru Terbit")).toBeTruthy();
    expect(screen.getByText("Berita Draf Diperbarui")).toBeTruthy();
  });

  it("publishes a draft directly in real time and broadcasts update", async () => {
    const draft = makeNews();
    const published = makeNews({
      status: "published",
      published_at: "2026-12-06T02:00:00.000Z",
      updated_at: "2026-12-06T02:00:00.000Z",
    });
    setNewsStatusMock.mockResolvedValue(published);
    listAdminNewsMock.mockResolvedValue([published]);
    const onNewsChange = vi.fn();
    const eventListener = vi.fn();
    window.addEventListener("fh:news-updated", eventListener);

    render(
      <NewsManager
        initialNews={[draft]}
        homeItems={[]}
        onItemsChange={vi.fn()}
        onNewsChange={onNewsChange}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Terbitkan/i }));

    await waitFor(() =>
      expect(setNewsStatusMock).toHaveBeenCalledWith({
        data: { id: draft.id, status: "published" },
      }),
    );
    expect(onNewsChange).toHaveBeenCalledWith([published]);
    expect(
      screen.getByText(/Berita diterbitkan dan langsung tayang secara real time/i),
    ).toBeTruthy();
    expect(eventListener).toHaveBeenCalled();

    window.removeEventListener("fh:news-updated", eventListener);
  });

  it("refreshes the news list automatically when receiving a real-time news event", async () => {
    const initial = makeNews();
    const updatedFromServer = makeNews({
      id: "33333333-3333-4333-8333-333333333333",
      title: "Berita Real-Time Dari Tab Lain",
      slug: "berita-realtime-dari-tab-lain",
      status: "published",
      published_at: "2026-12-06T03:00:00.000Z",
    });
    listAdminNewsMock
      .mockResolvedValueOnce([initial])
      .mockResolvedValueOnce([updatedFromServer, initial]);
    const onNewsChange = vi.fn();

    render(
      <NewsManager
        initialNews={[initial]}
        homeItems={[]}
        onItemsChange={vi.fn()}
        onNewsChange={onNewsChange}
      />,
    );

    act(() => {
      notifyNewsUpdated({ action: "published", id: updatedFromServer.id });
    });

    await waitFor(() => expect(screen.getByText("Berita Real-Time Dari Tab Lain")).toBeTruthy());
    expect(onNewsChange).toHaveBeenCalledWith([updatedFromServer, initial]);
  });
});
