import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createPublicPortalClient: vi.fn(),
  listPublicLecturers: vi.fn(async () => ({ lecturers: [], error: null })),
  getBuiltinServices: vi.fn(async () => ({ services: [], error: null })),
  listPublicPartners: vi.fn(async () => ({ partners: [], error: null })),
}));

vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => ({
    inputValidator: () => ({
      handler: (fn: unknown) => fn,
    }),
    handler: (fn: unknown) => fn,
  }),
}));

vi.mock("./portal-data.server", () => ({
  createPublicPortalClient: mocks.createPublicPortalClient,
}));

vi.mock("./lecturer-public.functions", () => ({
  listPublicLecturers: mocks.listPublicLecturers,
}));

vi.mock("./builtin-services.functions", () => ({
  getBuiltinServices: mocks.getBuiltinServices,
}));

vi.mock("./partners.functions", () => ({
  listPublicPartners: mocks.listPublicPartners,
}));

vi.mock("./service-catalog-database", () => ({
  catalogClient: (client: unknown) => client,
}));

import { getPublicHomeContent } from "./public-content.functions";

function makeQuery(rows: unknown[]) {
  const result = { data: rows, error: null };
  const chain: Record<string, unknown> = {
    select: () => chain,
    eq: () => chain,
    lte: () => chain,
    gte: () => chain,
    lt: () => chain,
    in: () => chain,
    order: () => chain,
    limit: () => Promise.resolve(result),
    then: (resolve: (value: typeof result) => unknown) => Promise.resolve(result).then(resolve),
  };
  return chain;
}

describe("getPublicHomeContent agenda beranda", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("tetap mengembalikan agenda terbit yang sedang berlangsung atau baru berlalu di halaman utama", async () => {
    const agendaCalls: string[] = [];
    const now = Date.now();
    const ongoing = {
      id: "agenda-ongoing",
      title: "Seminar Hukum Nasional",
      slug: "seminar-hukum-nasional",
      description: "",
      location: "Aula FH",
      starts_at: new Date(now - 3600_000).toISOString(),
      ends_at: new Date(now + 3600_000).toISOString(),
      published_at: new Date(now - 7200_000).toISOString(),
    };
    const past = {
      id: "agenda-past",
      title: "Kuliah Umum",
      slug: "kuliah-umum",
      description: "",
      location: "Ruang Rapat",
      starts_at: new Date(now - 86_400_000).toISOString(),
      ends_at: null,
      published_at: new Date(now - 90_000_000).toISOString(),
    };

    mocks.createPublicPortalClient.mockReturnValue({
      from: (table: string) => {
        if (table !== "agendas") return makeQuery([]);
        let mode = "unknown";
        const query: Record<string, unknown> = {
          select: () => query,
          eq: () => query,
          lte: () => query,
          gte: () => {
            mode = "upcoming";
            agendaCalls.push("upcoming");
            return query;
          },
          lt: () => {
            mode = "recent";
            agendaCalls.push("recent");
            return query;
          },
          order: () => query,
          limit: () =>
            Promise.resolve({ data: mode === "upcoming" ? [] : [ongoing, past], error: null }),
        };
        return query;
      },
    });

    const result = await (
      getPublicHomeContent as unknown as () => Promise<{
        agendas: { id: string; title: string }[];
        error: string | null;
      }>
    )();

    expect(agendaCalls).toEqual(["upcoming", "recent"]);
    expect(result.error).toBeNull();
    expect(result.agendas.map((item) => item.id)).toEqual(["agenda-ongoing", "agenda-past"]);
  });
});
