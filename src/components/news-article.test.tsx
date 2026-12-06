import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { NewsArticle } from "./news-article";

describe("NewsArticle share and copy link", () => {
  it("renders copy link, Facebook, Twitter, and WhatsApp share actions on news detail", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });

    const shareUrl = "https://fh.umkendari.ac.id/berita/seminar-hukum";
    render(
      <NewsArticle
        news={{
          title: "Seminar Hukum Nasional",
          summary: "Ringkasan seminar",
          body: "<p>Isi berita lengkap</p>",
          cover_image_url: null,
          published_at: "2026-12-06T00:00:00.000Z",
        }}
        shareUrl={shareUrl}
        emptyBody="Kosong"
      />,
    );

    const copyBtn = screen.getByRole("button", { name: /Salin link/i });
    fireEvent.click(copyBtn);
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(shareUrl));
    expect(screen.getByRole("button", { name: /Tautan disalin/i })).toBeTruthy();

    const fb = screen.getByRole("link", { name: /Bagikan ke Facebook/i });
    expect(fb.getAttribute("href")).toBe(
      `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`,
    );

    const tw = screen.getByRole("link", { name: /Bagikan ke Twitter/i });
    expect(tw.getAttribute("href")).toBe(
      `https://twitter.com/intent/tweet?url=${encodeURIComponent(shareUrl)}&text=${encodeURIComponent("Seminar Hukum Nasional")}`,
    );

    const wa = screen.getByRole("link", { name: /Bagikan ke WhatsApp/i });
    expect(wa.getAttribute("href")).toBe(
      `https://wa.me/?text=${encodeURIComponent(`Seminar Hukum Nasional — ${shareUrl}`)}`,
    );
  });
});
