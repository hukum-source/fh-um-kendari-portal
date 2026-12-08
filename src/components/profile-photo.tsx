import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { UserRound } from "lucide-react";
import { downloadPrivateFile } from "@/lib/private-files.functions";
import { getCachedPrivateImageUrl, loadPrivateImageUrl } from "@/lib/private-image-cache";
import { isPrivateProfilePhoto, profilePhotoSource } from "@/lib/profile-photo";

export function ProfilePhoto({
  src,
  alt,
  className,
}: {
  src: string | null | undefined;
  alt: string;
  className: string;
}) {
  const download = useServerFn(downloadPrivateFile);
  const cachedPrivateUrl = isPrivateProfilePhoto(src)
    ? getCachedPrivateImageUrl("lecturer-photos", src)
    : null;
  const [privatePhoto, setPrivatePhoto] = useState<{ path: string; url: string } | null>(() =>
    isPrivateProfilePhoto(src) && cachedPrivateUrl ? { path: src, url: cachedPrivateUrl } : null,
  );
  useEffect(() => {
    if (!isPrivateProfilePhoto(src)) return;
    const hit = getCachedPrivateImageUrl("lecturer-photos", src);
    if (hit) {
      setPrivatePhoto({ path: src, url: hit });
      return;
    }
    let active = true;
    void loadPrivateImageUrl("lecturer-photos", src, download)
      .then((url) => {
        if (active) setPrivatePhoto({ path: src, url });
      })
      .catch(() => {
        if (active) setPrivatePhoto(null);
      });
    return () => {
      active = false;
    };
  }, [src, download]);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const url = isPrivateProfilePhoto(src)
    ? privatePhoto?.path === src
      ? privatePhoto.url
      : cachedPrivateUrl
    : profilePhotoSource(src);
  return url && failedUrl !== url ? (
    <img
      key={url}
      src={url}
      alt={alt}
      loading="lazy"
      decoding="async"
      onError={() => setFailedUrl(url)}
      className={className}
    />
  ) : (
    <span aria-label={alt} className={className}>
      <UserRound aria-hidden="true" className="size-full p-4 text-muted-foreground" />
    </span>
  );
}
