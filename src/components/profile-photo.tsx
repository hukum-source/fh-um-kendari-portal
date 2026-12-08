import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { UserRound } from "lucide-react";
import { downloadPrivateFile } from "@/lib/private-files.functions";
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
  const [failedSource, setFailedSource] = useState<string | null>(null);
  const [privatePhoto, setPrivatePhoto] = useState<{ path: string; url: string } | null>(null);
  useEffect(() => {
    if (!isPrivateProfilePhoto(src)) return;
    let active = true;
    void download({ data: { bucket: "lecturer-photos", path: src } })
      .then((file) => {
        if (active) setPrivatePhoto({ path: src, url: `data:${file.mime};base64,${file.base64}` });
      })
      .catch(() => {
        if (active) setPrivatePhoto(null);
      });
    return () => {
      active = false;
    };
  }, [src, download]);
  const url = isPrivateProfilePhoto(src)
    ? privatePhoto?.path === src
      ? privatePhoto.url
      : null
    : profilePhotoSource(src);
  return url && failedSource !== url ? (
    <img key={url} src={url} alt={alt} decoding="async" onLoad={() => setFailedSource(null)} onError={() => setFailedSource(url)} className={className} />
  ) : (
    <span aria-label={alt} className={className}>
      <UserRound aria-hidden="true" className="size-full p-4 text-muted-foreground" />
    </span>
  );
}
