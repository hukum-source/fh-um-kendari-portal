import { useEffect } from "react";
import { useServerFn } from "@tanstack/react-start";
import { downloadPrivateFile } from "@/lib/private-files.functions";
import { useAuthSession } from "@/lib/auth-session";

/** Private drafts stay visible to their authorized editors without public links. */
export function PrivateMediaPreview() {
  const { session } = useAuthSession();
  const download = useServerFn(downloadPrivateFile);
  useEffect(() => {
    if (!session?.user) return;
    let live = true;
    const pending = new WeakSet<HTMLImageElement>();
    function update() {
      for (const image of document.querySelectorAll<HTMLImageElement>(
        "[data-dashboard-portal] img, .portal-dialog img",
      )) {
        if (pending.has(image)) continue;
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
        pending.add(image);
        const original = image.src;
        void download({ data: { bucket: "content-media", path: storagePath } })
          .then((file) => {
            if (live && image.isConnected && image.src === original)
              image.src = `data:${file.mime};base64,${file.base64}`;
          })
          .catch(() => {
            /* Public images can still use the visibility-checked media route. */
          });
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
