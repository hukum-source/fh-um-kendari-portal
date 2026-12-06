import { act, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { recordMock, summaryMock, analyticsMock } = vi.hoisted(() => ({
  recordMock: vi.fn(),
  summaryMock: vi.fn(),
  analyticsMock: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
  useLocation: () => "/",
}));

vi.mock("@tanstack/react-start", () => ({
  useServerFn: (fn: unknown) => {
    if (fn === recordPageView) return recordMock;
    if (fn === getTrafficSummary) return summaryMock;
    if (fn === getVisitorAnalytics) return analyticsMock;
    return vi.fn();
  },
}));

vi.mock("@/lib/traffic.functions", () => ({
  recordPageView: Symbol("recordPageView"),
  getTrafficSummary: Symbol("getTrafficSummary"),
  getVisitorAnalytics: Symbol("getVisitorAnalytics"),
}));

import { getTrafficSummary, getVisitorAnalytics, recordPageView } from "@/lib/traffic.functions";
import { TrafficWidget } from "./traffic-widget";
import { VisitorAnalytics } from "./visitor-analytics";

describe("polling statistik pengunjung real time setiap 10 detik", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    recordMock.mockReset().mockResolvedValue({ ok: true });
    summaryMock.mockReset().mockResolvedValue({
      online: 4,
      today: 12,
      total: 1000,
      startingTotal: 900,
      todayViews: 30,
      countries: [{ code: "ID", visitors: 9200 }],
      available: true,
    });
    analyticsMock.mockReset().mockResolvedValue({
      available: true,
      totalViews: 500,
      totalVisitors: 1000,
      measuredVisitors: 100,
      startingTotal: 900,
      todayViews: 20,
      todayVisitors: 10,
      online: 5,
      daily: [{ date: "2026-12-05", label: "05 Des", views: 20, visitors: 10 }],
      topPages: [],
      countries: [],
      truncated: false,
    });
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("memuat ulang TrafficWidget setiap 10 detik dan berhenti saat dilepas", async () => {
    const { unmount } = render(<TrafficWidget />);
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(summaryMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(summaryMock).toHaveBeenCalledTimes(2);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
      await vi.advanceTimersByTimeAsync(10_000);
    });
    expect(summaryMock).toHaveBeenCalledTimes(4);

    unmount();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(20_000);
    });
    expect(summaryMock).toHaveBeenCalledTimes(4);
  });

  it("memuat ulang VisitorAnalytics di dashboard setiap 10 detik", async () => {
    const initial = {
      available: true as const,
      totalViews: 495,
      totalVisitors: 999,
      measuredVisitors: 99,
      startingTotal: 30243 as const,
      todayViews: 19,
      todayVisitors: 9,
      online: 3,
      daily: [{ date: "2026-12-05", label: "05 Des", views: 19, visitors: 9 }],
      topPages: [],
      countries: [],
      truncated: false,
    };
    const { unmount, getByText } = render(<VisitorAnalytics data={initial} />);
    expect(analyticsMock).toHaveBeenCalledTimes(0);

    await act(async () => {
      vi.advanceTimersByTime(10_000);
      await Promise.resolve();
    });
    expect(analyticsMock).toHaveBeenCalledTimes(1);
    expect(getByText("500")).toBeTruthy();

    await act(async () => {
      vi.advanceTimersByTime(10_000);
      await Promise.resolve();
    });
    expect(analyticsMock).toHaveBeenCalledTimes(2);

    unmount();
  });

  it("membatasi negara pengunjung publik maksimal 6 negara sedangkan dashboard admin menampilkan semua negara", async () => {
    const manyCountries = [
      "ID",
      "SE",
      "MY",
      "SG",
      "US",
      "JP",
      "AU",
      "GB",
      "DE",
      "FR",
      "NL",
      "SA",
      "AE",
      "KR",
      "CN",
      "IN",
      "TH",
      "VN",
      "PH",
      "BN",
      "TR",
      "EG",
      "CA",
      "BR",
    ].map((code, idx) => ({ code, visitors: 100 - idx }));

    summaryMock.mockResolvedValueOnce({
      online: 2,
      today: 5,
      total: 1000,
      startingTotal: 900,
      todayViews: 10,
      countries: manyCountries,
      available: true,
    });

    const {
      container,
      getByText: getWidgetText,
      queryByText: queryWidgetText,
      unmount: unmountWidget,
    } = render(<TrafficWidget />);
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(container.querySelectorAll("ul li")).toHaveLength(6);
    expect(getWidgetText("INDO").closest("li")?.getAttribute("title")).toBe("Indonesia");
    expect(getWidgetText("SWED").closest("li")?.getAttribute("title")).toBe("Swedia");
    expect(queryWidgetText("AUST")).toBeNull();
    unmountWidget();

    const {
      container: dashContainer,
      getByText,
      unmount: unmountDash,
    } = render(
      <VisitorAnalytics
        data={{
          available: true,
          totalViews: 500,
          totalVisitors: 1000,
          measuredVisitors: 100,
          startingTotal: 30243,
          todayViews: 20,
          todayVisitors: 10,
          online: 5,
          daily: [{ date: "2026-12-05", label: "05 Des", views: 20, visitors: 10 }],
          topPages: [],
          countries: manyCountries,
          truncated: false,
        }}
      />,
    );
    expect(getByText("24 negara")).toBeTruthy();
    expect(dashContainer.querySelectorAll("ol li")).toHaveLength(manyCountries.length);
    expect(getByText("INDO").getAttribute("title")).toBe("Indonesia");
    expect(getByText("SWED").getAttribute("title")).toBe("Swedia");
    expect(getByText("(BR)")).toBeTruthy();
    unmountDash();
  });
});
