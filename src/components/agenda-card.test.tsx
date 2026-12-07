import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { AgendaCard } from "./agenda-card";

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    children,
    to,
    params,
    ...rest
  }: {
    children: ReactNode;
    to: string;
    params?: Record<string, string>;
    [key: string]: unknown;
  }) => {
    const href = params?.["slug"] ? to.replace("$slug", params["slug"]) : to;
    return (
      <a href={href} {...rest}>
        {children}
      </a>
    );
  },
}));

describe("AgendaCard", () => {
  it("renders separated compact agenda card with WITA badge, title, location, date, and detail link", () => {
    render(
      <AgendaCard
        item={{
          id: "agenda-1",
          slug: "milad-umk-2026",
          title: "Milad Universitas Muhammadiyah Kendari",
          starts_at: "2026-08-01T01:00:00.000Z",
          location: "Universitas Muhammadiyah Kendari",
        }}
      />,
    );

    const link = screen.getByRole("link", {
      name: /Milad Universitas Muhammadiyah Kendari/i,
    });
    expect(link.getAttribute("href")).toBe("/agenda/milad-umk-2026");
    expect(screen.getByText("1")).toBeTruthy();
    expect(screen.getByText("AGU 2026")).toBeTruthy();
    expect(screen.getByText("Universitas Muhammadiyah Kendari")).toBeTruthy();
    expect(screen.getByText("1 Agustus 2026")).toBeTruthy();
  });

  it("shows fallback dash when location is null", () => {
    render(
      <AgendaCard
        item={{
          id: "agenda-2",
          slug: "rapat-senat",
          title: "Rapat Senat Fakultas Hukum",
          starts_at: "2025-01-06T02:00:00.000Z",
          location: null,
        }}
      />,
    );

    expect(screen.getByText("6")).toBeTruthy();
    expect(screen.getByText("JAN 2025")).toBeTruthy();
    expect(screen.getByText("—")).toBeTruthy();
  });
});
