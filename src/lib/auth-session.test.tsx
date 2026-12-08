import { act, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { AuthChangeEvent, Session } from "@supabase/supabase-js";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  listener: null as ((event: AuthChangeEvent, session: Session | null) => void) | null,
  getSession: vi.fn(), invalidate: vi.fn(), clearCache: vi.fn(),
}));
vi.mock("@tanstack/react-router", () => ({
  useRouter: () => router,
  useRouterState: () => "/dashboard",
}));
const router = { invalidate: mocks.invalidate, clearCache: mocks.clearCache };
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { auth: {
    onAuthStateChange: (listener: typeof mocks.listener) => {
      mocks.listener = listener;
      return { data: { subscription: { unsubscribe: vi.fn() } } };
    },
    getSession: mocks.getSession,
    mfa: { getAuthenticatorAssuranceLevel: vi.fn().mockResolvedValue({ data: { currentLevel: "aal1", nextLevel: "aal1" }, error: null }) },
  } },
}));
import { AuthSessionProvider, useAuthSession } from "./auth-session";

function session(id: string): Session {
  return { access_token: "fake-test-token", refresh_token: "fake-test-refresh", expires_in: 3600, token_type: "bearer", user: { id, aud: "authenticated", app_metadata: {}, user_metadata: {}, created_at: "2026-12-08T00:00:00Z" } };
}
function AccountView() {
  const { session: current } = useAuthSession();
  const [firstOwner] = useState(current?.user.id ?? "none");
  return <output data-testid="account">{current?.user.id ?? "none"}:{firstOwner}</output>;
}
function mount() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><AuthSessionProvider><AccountView /></AuthSessionProvider></QueryClientProvider>);
  return client;
}
async function emit(event: AuthChangeEvent, next: Session | null) {
  await act(async () => { mocks.listener?.(event, next); });
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.listener = null;
  mocks.getSession.mockResolvedValue({ data: { session: session("account-a") } });
  mocks.invalidate.mockResolvedValue(undefined);
});
describe("Pergantian akun tidak menampilkan cache akun lama", () => {
  it("langsung menyembunyikan akun lama dan membersihkan cache sebelum menampilkan akun baru", async () => {
    let finish: (() => void) | undefined;
    mocks.invalidate.mockImplementation(() => new Promise<void>((resolve) => { finish = resolve; }));
    const client = mount();
    await waitFor(() => expect(screen.getByTestId("account").textContent).toBe("account-a:account-a"));
    client.setQueryData(["private-records"], { owner: "account-a" });
    const cancel = vi.spyOn(client, "cancelQueries");
    await emit("SIGNED_IN", session("account-b"));
    expect(screen.queryByTestId("account")).toBeNull();
    expect(cancel).toHaveBeenCalled();
    expect(client.getQueryData(["private-records"])).toBeUndefined();
    expect(mocks.clearCache).toHaveBeenCalledTimes(1);
    await act(async () => { finish?.(); });
    await waitFor(() => expect(screen.getByTestId("account").textContent).toBe("account-b:account-b"));
  });
  it("keluar akun membuang cache privat dan state tampilan", async () => {
    const client = mount();
    await screen.findByTestId("account");
    client.setQueryData(["private-records"], "account-a");
    await emit("SIGNED_OUT", null);
    await waitFor(() => expect(screen.getByTestId("account").textContent).toBe("none:none"));
    expect(client.getQueryData(["private-records"])).toBeUndefined();
  });
  it("pembaruan token akun yang sama tidak memuat ulang semua modul", async () => {
    mount();
    await screen.findByTestId("account");
    await emit("TOKEN_REFRESHED", session("account-a"));
    expect(mocks.invalidate).not.toHaveBeenCalled();
    expect(mocks.clearCache).not.toHaveBeenCalled();
  });
  it("pembacaan sesi awal yang terlambat tidak mengembalikan akun sebelumnya", async () => {
    let finish: ((value: { data: { session: Session } }) => void) | undefined;
    mocks.getSession.mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    mount();
    await emit("SIGNED_IN", session("account-b"));
    await act(async () => { finish?.({ data: { session: session("account-a") } }); });
    expect(screen.getByTestId("account").textContent).toBe("account-b:account-b");
  });
});