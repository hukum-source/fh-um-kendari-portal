import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/integrations/supabase/types";

export type SuketLetterTemplateRow = {
  id: string;
  name: string;
  file_path: string;
  fields: Json;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  letter_category: string;
  version_number: number;
  file_name: string;
  is_active: boolean;
  archived_at: string | null;
  uploaded_by_name: string;
  placeholder_diagnostics: Json;
};

export type SuketStudentLetterRow = {
  id: string;
  user_id: string;
  letter_number: string;
  request_code: string;
  template_id: string | null;
  template_name: string;
  template_version: number | null;
  template_file_path: string;
  issuance_mode: "automatic" | "admin_verification";
  answers: Json;
  file_path: string;
  pdf_file_path: string;
  purpose: string;
  semester: string;
  academic_year: string;
  student_snapshot: Json;
  signer_snapshot: Json;
  attachment_path: string | null;
  verification_code: string;
  status: "submitted" | "in_review" | "revision" | "approved" | "rejected";
  admin_note: string;
  issued_at: string | null;
  issued_by: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
};

export type SuketStudentLetterEventRow = {
  id: string;
  letter_id: string;
  actor_id: string | null;
  actor_name: string;
  status: string;
  note: string;
  metadata: Json;
  created_at: string;
};

type TableDef<Row, Required extends keyof Row> = {
  Row: Row;
  Insert: Partial<Row> & Pick<Row, Required>;
  Update: Partial<Row>;
  Relationships: [];
};

export type SuketDatabase = Omit<Database, "public"> & {
  public: Omit<Database["public"], "Tables" | "Functions"> & {
    Tables: Database["public"]["Tables"] & {
      letter_templates: TableDef<SuketLetterTemplateRow, "name" | "file_path">;
      student_letters: TableDef<
        SuketStudentLetterRow,
        "user_id" | "letter_number" | "template_name" | "file_path"
      >;
      student_letter_events: TableDef<SuketStudentLetterEventRow, "letter_id" | "status">;
    };
    Functions: Database["public"]["Functions"] & {
      allocate_outgoing_letter_number: {
        Args: {
          _scheme_id: string;
          _actor_id?: string | null;
          _problem_code?: string | null;
          _echelon_code?: string | null;
          _now?: string;
        };
        Returns: Json;
      };
    };
  };
};

export function suketClient(client: SupabaseClient<Database>) {
  return client as unknown as SupabaseClient<SuketDatabase>;
}
