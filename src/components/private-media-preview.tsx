import { useEffect } from "react";
import { useServerFn } from "@tanstack/react-start";
import { downloadPrivateFile } from "@/lib/private-files.functions";
import { getCachedPrivateImageUrl, loadPrivateImageUrl } from "@/lib/private-image-cache";
import { useAuthSession } from "@/lib/auth-session";

/** Private drafts stay visible to their authorized editors without duplicating public HTTP loads. */
export function PrivateMediaPreview() {
  const { session } = useAuthSession();
  const download = useServerFn(downloadPrivateFile);
  useEffect(() => {
    if (!session?.user) return;
    let live = true;
    const watched = new WeakSet<HTMLImageElement>();

    function resolvePrivateFallback(
      image: HTMLImageElement,
      storagePath: string,
      original: string,
    ) {
      void loadPrivateImageUrl("content-media", storagePath, download)
        .then((url) => {
          if (live && image.isConnected && image.src === original) {
            image.src = url;
          }
        })
        .catch(() => {
          /* Public images or inaccessible files keep their fallback behavior. */
        });
    }

    function update() {
      for (const image of document.querySelectorAll<HTMLImageElement>(
        "[data-dashboard-portal] img, .portal-dialog img",
      )) {
        if (watched.has(image)) continue;
        const currentSrc = image.getAttribute("src") ?? "";
        if (!currentSrc || currentSrc.startsWith("data:") || currentSrc.startsWith("blob:")) {
          continue;
        }
        let path: string;
        try {
          path = new URL(image.src, location.origin).pathname;
        } catch {
          continue;
        }
        const match =
          /^\/(?:api\/public\/)?media\/((news|pages|inline|banners|home)\/[a-f0-9-]{36}\.[a-z0-9]{2,5})$/.exec(
            path,
          );
        const storagePath = match?.[1];
        if (!storagePath) continue;

        watched.add(image);
        const original = image.src;
        const cached = getCachedPrivateImageUrl("content-media", storagePath);
        if (cached) {
          image.src = cached;
          continue;
        }

        if (image.complete && image.naturalWidth === 0) {
          resolvePrivateFallback(image, storagePath, original);
          continue;
        }

        image.addEventListener(
          "error",
          () => {
            if (live && image.isConnected && image.src === original) {
              resolvePrivateFallback(image, storagePath, original);
            }
          },
          { once: true },
        );
      }
    }

    const observer = new MutationObserver(update);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["src"],
    });
    update();
    return () => {
      live = false;
      observer.disconnect();
    };
  }, [session?.user.id, download]);
  return null;
}
