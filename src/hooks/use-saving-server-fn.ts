import { useCallback } from "react";
import { useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { notifyPortalUpdated } from "@/hooks/use-realtime-news";

/**
 * useServerFn for writes: after a successful call it invalidates the router so every
 * loader (dashboard sections, public pages) refetches and saved changes stay visible
 * when the user switches sections or navigates back, while notifying other open tabs.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function useSavingServerFn<T extends (...args: any[]) => Promise<any>>(fn: T): T {
  const call = useServerFn(fn);
  const router = useRouter();
  return useCallback(
    (async (...args: Parameters<T>) => {
      const result = await call(...args);
      await router.invalidate();
      notifyPortalUpdated({ scope: "mutation", skipSameTab: true });
      return result;
    }) as T,
    [call, router],
  );
}
