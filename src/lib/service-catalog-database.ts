import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/integrations/supabase/types";

// Keep pending migration types separate from the generated live schema.
type Catalog = {
  id: string;
  slug: string;
  title: string;
  description: string;
  icon: string;
  fields: Json;
  is_published: boolean;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
};
type Submission = {
  id: string;
  code: string;
  service_id: string;
  service_slug: string;
  service_title: string;
  student_id: string;
  answers: Json;
  fields_snapshot: Json;
  status: string;
  admin_note: string;
  created_at: string;
  updated_at: string;
  result_file_path: string | null;
  result_template_id: string | null;
};
type Table<Row, Required extends keyof Row> = {
  Row: Row;
  Insert: Partial<Row> & Pick<Row, Required>;
  Update: Partial<Row>;
  Relationships: [];
};
type CatalogDatabase = Omit<Database, "public"> & {
  public: Omit<Database["public"], "Tables"> & {
    Tables: Database["public"]["Tables"] & {
      service_catalog: Table<Catalog, "slug" | "title">;
      service_catalog_submissions: Table<
        Submission,
        "service_id" | "service_slug" | "service_title" | "student_id"
      >;
    };
  };
};
export function catalogClient(client: SupabaseClient<Database>) {
  return client as unknown as SupabaseClient<CatalogDatabase>;
}
