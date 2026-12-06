export type FilePayload = { base64: string; mime: string; filename: string };

export async function filePayload(blob: Blob, filename: string): Promise<FilePayload> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 8192)
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return { base64: btoa(binary), mime: blob.type || "application/octet-stream", filename };
}

export function payloadBlob(data: FilePayload) {
  return new Blob([Uint8Array.from(atob(data.base64), (c) => c.charCodeAt(0))], {
    type: data.mime,
  });
}
