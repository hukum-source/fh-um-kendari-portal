import { beforeEach, expect, it, vi } from "vitest";

const { upload } = vi.hoisted(() => ({ upload: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { storage: { from: () => ({ upload }) } },
}));

import { uploadContentImage } from "./content-media";

beforeEach(() => {
  upload.mockReset();
  upload.mockResolvedValue({ error: null });
});

it("mengunggah gambar logo asli tanpa konversi atau penambahan latar", async () => {
  const original = new File([new Uint8Array([137, 80, 78, 71, 0, 255])], "logo.png", {
    type: "image/png",
  });
  await uploadContentImage(original, "home");
  expect(upload).toHaveBeenCalledWith(expect.stringMatching(/^home\/.*\.png$/), original, {
    contentType: "image/png",
  });
  expect(upload.mock.calls[0]?.[1]).toBe(original);
});
