import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { translatePublicBatch } from "./translation.server";

export const translatePublic = createServerFn({ method: "POST" })
  .inputValidator((input: string[]) =>
    z
      .array(z.string().min(1).max(900))
      .min(1)
      .max(24)
      .refine((lines) => lines.join("\n").length <= 1000)
      .parse(input),
  )
  .handler(({ data }) => translatePublicBatch(data));
