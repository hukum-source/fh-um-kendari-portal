export type BadgeNavigator = {
  setAppBadge?: (count: number) => Promise<void>;
  clearAppBadge?: () => Promise<void>;
};

export const NOTIFICATION_CHANGED_EVENT = "fh-notifications-changed";

/** Unsupported platforms and denied badge permission must never break the portal. */
export async function updateAppBadge(target: BadgeNavigator, count: number): Promise<boolean> {
  try {
    if (count > 0 && Number.isFinite(count) && target.setAppBadge) {
      await target.setAppBadge(Math.floor(count));
      return true;
    }
    if (target.clearAppBadge) {
      await target.clearAppBadge();
      return true;
    }
    return false;
  } catch {
    return false;
  }
}
