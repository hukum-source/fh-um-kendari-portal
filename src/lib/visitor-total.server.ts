import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";

// Capture the existing counter once, so historical visits are not added twice.
export const startingTotal = 30_243;
const key = "traffic_total_origin_30243";

export async function visitorTotal(
  db: SupabaseClient<Database>,
  measured: number,
) {
  if (!Number.isSafeInteger(measured) || measured < 0)
    throw Error("Jumlah pengunjung tidak valid.");
  async function read() {
    const { data, error } = await db
      .from("portal_settings")
      .select("value")
      .eq("key", key)
      .maybeSingle();
    if (error) throw Error("Angka awal pengunjung belum dapat dibaca.");
    return data?.value;
  }
  let origin = await read();
  if (origin === undefined) {
    const { error } = await db
      .from("portal_settings")
      .insert({ key, value: measured, is_public: false });
    // Concurrent first requests must use the same origin. Never overwrite it.
    if (error && error.code !== "23505")
      throw Error("Angka awal pengunjung belum dapat disimpan.");
    origin = error ? await read() : measured;
  }
  if (
    typeof origin !== "number" ||
    !Number.isSafeInteger(origin) ||
    origin < 0
  ) {
    throw Error("Angka awal pengunjung tidak valid.");
  }
  return startingTotal + Math.max(0, measured - origin);
}
