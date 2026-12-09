export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1";
  };
  public: {
    Tables: {
      agendas: {
        Row: {
          created_at: string;
          created_by: string | null;
          description: string;
          ends_at: string | null;
          id: string;
          location: string;
          published_at: string | null;
          slug: string;
          starts_at: string;
          status: string;
          title: string;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          description?: string;
          ends_at?: string | null;
          id?: string;
          location?: string;
          published_at?: string | null;
          slug: string;
          starts_at: string;
          status?: string;
          title: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          description?: string;
          ends_at?: string | null;
          id?: string;
          location?: string;
          published_at?: string | null;
          slug?: string;
          starts_at?: string;
          status?: string;
          title?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      annotation_replies: {
        Row: {
          annotation_id: string;
          author_id: string;
          author_name: string;
          body: string;
          created_at: string;
          id: string;
        };
        ComputedFields: never;
        Insert: {
          annotation_id: string;
          author_id: string;
          author_name?: string;
          body: string;
          created_at?: string;
          id?: string;
        };
        Update: {
          annotation_id?: string;
          author_id?: string;
          author_name?: string;
          body?: string;
          created_at?: string;
          id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "annotation_replies_annotation_id_fkey";
            columns: ["annotation_id"];
            isOneToOne: false;
            referencedRelation: "document_annotations";
            referencedColumns: ["id"];
          },
        ];
      };
      announcements: {
        Row: {
          audience_roles: string[];
          body: string;
          created_at: string;
          created_by: string;
          id: string;
          published_at: string | null;
          status: string;
          title: string;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          audience_roles?: string[];
          body: string;
          created_at?: string;
          created_by: string;
          id?: string;
          published_at?: string | null;
          status?: string;
          title: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          audience_roles?: string[];
          body?: string;
          created_at?: string;
          created_by?: string;
          id?: string;
          published_at?: string | null;
          status?: string;
          title?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      audit_logs: {
        Row: {
          action: string;
          actor_id: string | null;
          created_at: string;
          entity: string;
          entity_id: string;
          id: number;
          summary: string;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          actor_id?: string | null;
          created_at?: string;
          entity: string;
          entity_id?: string;
          id?: never;
          summary?: string;
        };
        Update: {
          action?: string;
          actor_id?: string | null;
          created_at?: string;
          entity?: string;
          entity_id?: string;
          id?: never;
          summary?: string;
        };
        Relationships: [];
      };
      banners: {
        Row: {
          created_at: string;
          created_by: string | null;
          ends_at: string | null;
          frequency: string;
          id: string;
          image_url: string;
          link_url: string | null;
          placement: string;
          priority: number;
          published_at: string | null;
          starts_at: string | null;
          status: string;
          title: string;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          ends_at?: string | null;
          frequency?: string;
          id?: string;
          image_url: string;
          link_url?: string | null;
          placement: string;
          priority?: number;
          published_at?: string | null;
          starts_at?: string | null;
          status?: string;
          title: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          ends_at?: string | null;
          frequency?: string;
          id?: string;
          image_url?: string;
          link_url?: string | null;
          placement?: string;
          priority?: number;
          published_at?: string | null;
          starts_at?: string | null;
          status?: string;
          title?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      cms_pages: {
        Row: {
          body: string;
          cover_image_url: string | null;
          created_at: string;
          created_by: string | null;
          id: string;
          published_at: string | null;
          slug: string;
          status: string;
          summary: string;
          title: string;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          body?: string;
          cover_image_url?: string | null;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          published_at?: string | null;
          slug: string;
          status?: string;
          summary?: string;
          title: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          body?: string;
          cover_image_url?: string | null;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          published_at?: string | null;
          slug?: string;
          status?: string;
          summary?: string;
          title?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      dean_decisions: {
        Row: {
          approval_status: string;
          created_at: string;
          decided_by: string;
          decision_file_path: string | null;
          decision_kind: string;
          decision_number: string;
          effective_at: string;
          executed_at: string | null;
          executed_by: string | null;
          id: string;
          pembimbing_1_id: string | null;
          pembimbing_2_id: string | null;
          project_id: string;
          reason: string;
          repeat_stage: number | null;
        };
        ComputedFields: never;
        Insert: {
          approval_status?: string;
          created_at?: string;
          decided_by: string;
          decision_file_path?: string | null;
          decision_kind: string;
          decision_number?: string;
          effective_at?: string;
          executed_at?: string | null;
          executed_by?: string | null;
          id?: string;
          pembimbing_1_id?: string | null;
          pembimbing_2_id?: string | null;
          project_id: string;
          reason: string;
          repeat_stage?: number | null;
        };
        Update: {
          approval_status?: string;
          created_at?: string;
          decided_by?: string;
          decision_file_path?: string | null;
          decision_kind?: string;
          decision_number?: string;
          effective_at?: string;
          executed_at?: string | null;
          executed_by?: string | null;
          id?: string;
          pembimbing_1_id?: string | null;
          pembimbing_2_id?: string | null;
          project_id?: string;
          reason?: string;
          repeat_stage?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "dean_decisions_project_id_fkey";
            columns: ["project_id"];
            isOneToOne: false;
            referencedRelation: "guidance_projects";
            referencedColumns: ["id"];
          },
        ];
      };
      document_annotations: {
        Row: {
          author_id: string;
          author_name: string;
          comment: string;
          created_at: string;
          highlight_color: string;
          id: string;
          page_number: number;
          rects: NonNullable<Json>;
          selected_text: string;
          status: string;
          version_id: string;
        };
        ComputedFields: never;
        Insert: {
          author_id: string;
          author_name?: string;
          comment: string;
          created_at?: string;
          highlight_color?: string;
          id?: string;
          page_number: number;
          rects?: NonNullable<Json>;
          selected_text: string;
          status?: string;
          version_id: string;
        };
        Update: {
          author_id?: string;
          author_name?: string;
          comment?: string;
          created_at?: string;
          highlight_color?: string;
          id?: string;
          page_number?: number;
          rects?: NonNullable<Json>;
          selected_text?: string;
          status?: string;
          version_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "document_annotations_version_id_fkey";
            columns: ["version_id"];
            isOneToOne: false;
            referencedRelation: "guidance_document_versions";
            referencedColumns: ["id"];
          },
        ];
      };
      guidance_attachments: {
        Row: {
          created_at: string;
          file_name: string;
          file_path: string;
          file_size: number;
          id: string;
          mime_type: string;
          parent_id: string;
          parent_type: string;
          uploaded_by: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          file_name: string;
          file_path: string;
          file_size: number;
          id?: string;
          mime_type: string;
          parent_id: string;
          parent_type: string;
          uploaded_by: string;
        };
        Update: {
          created_at?: string;
          file_name?: string;
          file_path?: string;
          file_size?: number;
          id?: string;
          mime_type?: string;
          parent_id?: string;
          parent_type?: string;
          uploaded_by?: string;
        };
        Relationships: [];
      };
      guidance_chat_rooms: {
        Row: {
          created_at: string;
          id: string;
          project_id: string;
          stage_number: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          project_id: string;
          stage_number: number;
        };
        Update: {
          created_at?: string;
          id?: string;
          project_id?: string;
          stage_number?: number;
        };
        Relationships: [
          {
            foreignKeyName: "guidance_chat_rooms_project_id_fkey";
            columns: ["project_id"];
            isOneToOne: false;
            referencedRelation: "guidance_projects";
            referencedColumns: ["id"];
          },
        ];
      };
      guidance_document_versions: {
        Row: {
          created_at: string;
          document_id: string;
          file_name: string;
          file_path: string;
          file_size: number;
          id: string;
          mime_type: string;
          note: string;
          uploaded_by: string;
          version_number: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          document_id: string;
          file_name: string;
          file_path: string;
          file_size: number;
          id?: string;
          mime_type: string;
          note?: string;
          uploaded_by: string;
          version_number: number;
        };
        Update: {
          created_at?: string;
          document_id?: string;
          file_name?: string;
          file_path?: string;
          file_size?: number;
          id?: string;
          mime_type?: string;
          note?: string;
          uploaded_by?: string;
          version_number?: number;
        };
        Relationships: [
          {
            foreignKeyName: "guidance_document_versions_document_id_fkey";
            columns: ["document_id"];
            isOneToOne: false;
            referencedRelation: "guidance_documents";
            referencedColumns: ["id"];
          },
        ];
      };
      guidance_documents: {
        Row: {
          category: string;
          created_at: string;
          created_by: string;
          cycle: number;
          id: string;
          project_id: string;
          stage_number: number;
          title: string;
        };
        ComputedFields: never;
        Insert: {
          category?: string;
          created_at?: string;
          created_by: string;
          cycle?: number;
          id?: string;
          project_id: string;
          stage_number: number;
          title: string;
        };
        Update: {
          category?: string;
          created_at?: string;
          created_by?: string;
          cycle?: number;
          id?: string;
          project_id?: string;
          stage_number?: number;
          title?: string;
        };
        Relationships: [
          {
            foreignKeyName: "guidance_documents_project_id_fkey";
            columns: ["project_id"];
            isOneToOne: false;
            referencedRelation: "guidance_projects";
            referencedColumns: ["id"];
          },
        ];
      };
      guidance_messages: {
        Row: {
          assignment_id: string | null;
          attachment_name: string | null;
          attachment_path: string | null;
          body: string;
          created_at: string;
          id: string;
          read_by: NonNullable<Json>;
          room_id: string;
          sender_id: string;
          sender_name: string;
          sender_role_label: string;
        };
        ComputedFields: never;
        Insert: {
          assignment_id?: string | null;
          attachment_name?: string | null;
          attachment_path?: string | null;
          body?: string;
          created_at?: string;
          id?: string;
          read_by?: NonNullable<Json>;
          room_id: string;
          sender_id: string;
          sender_name?: string;
          sender_role_label?: string;
        };
        Update: {
          assignment_id?: string | null;
          attachment_name?: string | null;
          attachment_path?: string | null;
          body?: string;
          created_at?: string;
          id?: string;
          read_by?: NonNullable<Json>;
          room_id?: string;
          sender_id?: string;
          sender_name?: string;
          sender_role_label?: string;
        };
        Relationships: [
          {
            foreignKeyName: "guidance_messages_assignment_id_fkey";
            columns: ["assignment_id"];
            isOneToOne: false;
            referencedRelation: "supervisor_assignments";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "guidance_messages_room_id_fkey";
            columns: ["room_id"];
            isOneToOne: false;
            referencedRelation: "guidance_chat_rooms";
            referencedColumns: ["id"];
          },
        ];
      };
      guidance_number_sequences: {
        Row: {
          kind: string;
          next_number: number;
          year: number;
        };
        ComputedFields: never;
        Insert: {
          kind: string;
          next_number?: number;
          year: number;
        };
        Update: {
          kind?: string;
          next_number?: number;
          year?: number;
        };
        Relationships: [];
      };
      guidance_permissions: {
        Row: {
          created_at: string;
          granted_by: string | null;
          id: string;
          is_active: boolean;
          note: string;
          permission_type: string;
          updated_at: string;
          user_id: string;
          valid_from: string;
          valid_until: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          granted_by?: string | null;
          id?: string;
          is_active?: boolean;
          note?: string;
          permission_type?: string;
          updated_at?: string;
          user_id: string;
          valid_from?: string;
          valid_until?: string | null;
        };
        Update: {
          created_at?: string;
          granted_by?: string | null;
          id?: string;
          is_active?: boolean;
          note?: string;
          permission_type?: string;
          updated_at?: string;
          user_id?: string;
          valid_from?: string;
          valid_until?: string | null;
        };
        Relationships: [];
      };
      guidance_projects: {
        Row: {
          academic_year: string;
          created_at: string;
          document_type: string;
          id: string;
          status: string;
          student_id: string;
          study_program_id: string | null;
          title: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          academic_year?: string;
          created_at?: string;
          document_type: string;
          id?: string;
          status?: string;
          student_id: string;
          study_program_id?: string | null;
          title: string;
          updated_at?: string;
        };
        Update: {
          academic_year?: string;
          created_at?: string;
          document_type?: string;
          id?: string;
          status?: string;
          student_id?: string;
          study_program_id?: string | null;
          title?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "guidance_projects_study_program_id_fkey";
            columns: ["study_program_id"];
            isOneToOne: false;
            referencedRelation: "study_programs";
            referencedColumns: ["id"];
          },
        ];
      };
      guidance_report_signatures: {
        Row: {
          confirmed: boolean;
          confirmed_at: string | null;
          id: string;
          note: string;
          party_role: string;
          report_id: string;
          signer_name: string;
          signer_user_id: string;
        };
        ComputedFields: never;
        Insert: {
          confirmed?: boolean;
          confirmed_at?: string | null;
          id?: string;
          note?: string;
          party_role: string;
          report_id: string;
          signer_name?: string;
          signer_user_id: string;
        };
        Update: {
          confirmed?: boolean;
          confirmed_at?: string | null;
          id?: string;
          note?: string;
          party_role?: string;
          report_id?: string;
          signer_name?: string;
          signer_user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "guidance_report_signatures_report_id_fkey";
            columns: ["report_id"];
            isOneToOne: false;
            referencedRelation: "guidance_reports";
            referencedColumns: ["id"];
          },
        ];
      };
      guidance_reports: {
        Row: {
          admin_note: string;
          created_at: string;
          cycle: number | null;
          document_number: string;
          draft_file_path: string | null;
          id: string;
          issued_at: string | null;
          issued_by: string | null;
          project_id: string;
          report_type: string;
          signed_file_path: string | null;
          snapshot: NonNullable<Json>;
          stage_number: number | null;
          status: string;
          updated_at: string;
          verification_code: string;
          verified_at: string | null;
          verified_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          admin_note?: string;
          created_at?: string;
          cycle?: number | null;
          document_number: string;
          draft_file_path?: string | null;
          id?: string;
          issued_at?: string | null;
          issued_by?: string | null;
          project_id: string;
          report_type: string;
          signed_file_path?: string | null;
          snapshot?: NonNullable<Json>;
          stage_number?: number | null;
          status?: string;
          updated_at?: string;
          verification_code?: string;
          verified_at?: string | null;
          verified_by?: string | null;
        };
        Update: {
          admin_note?: string;
          created_at?: string;
          cycle?: number | null;
          document_number?: string;
          draft_file_path?: string | null;
          id?: string;
          issued_at?: string | null;
          issued_by?: string | null;
          project_id?: string;
          report_type?: string;
          signed_file_path?: string | null;
          snapshot?: NonNullable<Json>;
          stage_number?: number | null;
          status?: string;
          updated_at?: string;
          verification_code?: string;
          verified_at?: string | null;
          verified_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "guidance_reports_project_id_fkey";
            columns: ["project_id"];
            isOneToOne: false;
            referencedRelation: "guidance_projects";
            referencedColumns: ["id"];
          },
        ];
      };
      guidance_sessions: {
        Row: {
          created_at: string;
          cycle: number;
          document_version_id: string | null;
          id: string;
          notes: string;
          project_id: string;
          recorded_by: string;
          session_date: string;
          stage_number: number;
          topic: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          cycle?: number;
          document_version_id?: string | null;
          id?: string;
          notes?: string;
          project_id: string;
          recorded_by: string;
          session_date?: string;
          stage_number: number;
          topic: string;
        };
        Update: {
          created_at?: string;
          cycle?: number;
          document_version_id?: string | null;
          id?: string;
          notes?: string;
          project_id?: string;
          recorded_by?: string;
          session_date?: string;
          stage_number?: number;
          topic?: string;
        };
        Relationships: [
          {
            foreignKeyName: "guidance_sessions_document_version_id_fkey";
            columns: ["document_version_id"];
            isOneToOne: false;
            referencedRelation: "guidance_document_versions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "guidance_sessions_project_id_fkey";
            columns: ["project_id"];
            isOneToOne: false;
            referencedRelation: "guidance_projects";
            referencedColumns: ["id"];
          },
        ];
      };
      guidance_settings: {
        Row: {
          certificate_prefix: string;
          document_types: NonNullable<Json>;
          hide_nim_on_qr: boolean;
          id: string;
          max_file_mb: number;
          require_admin_check: boolean;
          stage1_report_prefix: string;
          stage2_report_prefix: string;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          certificate_prefix?: string;
          document_types?: NonNullable<Json>;
          hide_nim_on_qr?: boolean;
          id?: string;
          max_file_mb?: number;
          require_admin_check?: boolean;
          stage1_report_prefix?: string;
          stage2_report_prefix?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          certificate_prefix?: string;
          document_types?: NonNullable<Json>;
          hide_nim_on_qr?: boolean;
          id?: string;
          max_file_mb?: number;
          require_admin_check?: boolean;
          stage1_report_prefix?: string;
          stage2_report_prefix?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      guidance_stages: {
        Row: {
          created_at: string;
          cycle: number;
          id: string;
          project_id: string;
          stage_number: number;
          started_at: string | null;
          status: string;
          validated_at: string | null;
          validated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          cycle?: number;
          id?: string;
          project_id: string;
          stage_number: number;
          started_at?: string | null;
          status?: string;
          validated_at?: string | null;
          validated_by?: string | null;
        };
        Update: {
          created_at?: string;
          cycle?: number;
          id?: string;
          project_id?: string;
          stage_number?: number;
          started_at?: string | null;
          status?: string;
          validated_at?: string | null;
          validated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "guidance_stages_project_id_fkey";
            columns: ["project_id"];
            isOneToOne: false;
            referencedRelation: "guidance_projects";
            referencedColumns: ["id"];
          },
        ];
      };
      guidance_validations: {
        Row: {
          assignment_id: string | null;
          cycle: number;
          id: string;
          lecturer_id: string;
          project_id: string;
          result: string;
          stage_number: number;
          summary: string;
          validated_at: string;
        };
        ComputedFields: never;
        Insert: {
          assignment_id?: string | null;
          cycle?: number;
          id?: string;
          lecturer_id: string;
          project_id: string;
          result?: string;
          stage_number: number;
          summary?: string;
          validated_at?: string;
        };
        Update: {
          assignment_id?: string | null;
          cycle?: number;
          id?: string;
          lecturer_id?: string;
          project_id?: string;
          result?: string;
          stage_number?: number;
          summary?: string;
          validated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "guidance_validations_assignment_id_fkey";
            columns: ["assignment_id"];
            isOneToOne: false;
            referencedRelation: "supervisor_assignments";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "guidance_validations_project_id_fkey";
            columns: ["project_id"];
            isOneToOne: false;
            referencedRelation: "guidance_projects";
            referencedColumns: ["id"];
          },
        ];
      };
      home_content_items: {
        Row: {
          body: string;
          created_at: string;
          created_by: string | null;
          id: string;
          link_label: string;
          link_url: string | null;
          media_url: string | null;
          published_at: string | null;
          section: string;
          sort_order: number;
          status: string;
          subtitle: string;
          title: string;
          updated_at: string;
          updated_by: string | null;
          value: string;
        };
        ComputedFields: never;
        Insert: {
          body?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          link_label?: string;
          link_url?: string | null;
          media_url?: string | null;
          published_at?: string | null;
          section: string;
          sort_order?: number;
          status?: string;
          subtitle?: string;
          title: string;
          updated_at?: string;
          updated_by?: string | null;
          value?: string;
        };
        Update: {
          body?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          link_label?: string;
          link_url?: string | null;
          media_url?: string | null;
          published_at?: string | null;
          section?: string;
          sort_order?: number;
          status?: string;
          subtitle?: string;
          title?: string;
          updated_at?: string;
          updated_by?: string | null;
          value?: string;
        };
        Relationships: [];
      };
      inventory_item_histories: {
        Row: {
          changed_at: string;
          changed_by: string;
          changed_by_name: string;
          condition_after: string | null;
          condition_before: string | null;
          corrects_history_id: string | null;
          entry_kind: string;
          id: string;
          item_id: string;
          location_after: string;
          location_before: string;
          operational_after: string | null;
          operational_before: string | null;
          reason: string;
          unit_after_name: string;
          unit_before_name: string;
        };
        ComputedFields: never;
        Insert: {
          changed_at?: string;
          changed_by: string;
          changed_by_name?: string;
          condition_after?: string | null;
          condition_before?: string | null;
          corrects_history_id?: string | null;
          entry_kind?: string;
          id?: string;
          item_id: string;
          location_after?: string;
          location_before?: string;
          operational_after?: string | null;
          operational_before?: string | null;
          reason: string;
          unit_after_name?: string;
          unit_before_name?: string;
        };
        Update: {
          changed_at?: string;
          changed_by?: string;
          changed_by_name?: string;
          condition_after?: string | null;
          condition_before?: string | null;
          corrects_history_id?: string | null;
          entry_kind?: string;
          id?: string;
          item_id?: string;
          location_after?: string;
          location_before?: string;
          operational_after?: string | null;
          operational_before?: string | null;
          reason?: string;
          unit_after_name?: string;
          unit_before_name?: string;
        };
        Relationships: [
          {
            foreignKeyName: "inventory_item_histories_corrects_history_id_fkey";
            columns: ["corrects_history_id"];
            isOneToOne: false;
            referencedRelation: "inventory_item_histories";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "inventory_item_histories_item_id_fkey";
            columns: ["item_id"];
            isOneToOne: false;
            referencedRelation: "inventory_items";
            referencedColumns: ["id"];
          },
        ];
      };
      inventory_item_photos: {
        Row: {
          caption: string;
          created_at: string;
          documented_at: string;
          file_size: number;
          id: string;
          item_id: string;
          mime_type: string;
          side: string;
          storage_key: string;
          updated_at: string;
          uploaded_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          caption?: string;
          created_at?: string;
          documented_at?: string;
          file_size: number;
          id?: string;
          item_id: string;
          mime_type: string;
          side: string;
          storage_key: string;
          updated_at?: string;
          uploaded_by?: string | null;
        };
        Update: {
          caption?: string;
          created_at?: string;
          documented_at?: string;
          file_size?: number;
          id?: string;
          item_id?: string;
          mime_type?: string;
          side?: string;
          storage_key?: string;
          updated_at?: string;
          uploaded_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "inventory_item_photos_item_id_fkey";
            columns: ["item_id"];
            isOneToOne: false;
            referencedRelation: "inventory_items";
            referencedColumns: ["id"];
          },
        ];
      };
      inventory_items: {
        Row: {
          acquisition_cost: number | null;
          archive_reason: string;
          archived_at: string | null;
          archived_by: string | null;
          brand: string;
          building_name: string;
          category: string;
          condition: string;
          created_at: string;
          floor_name: string;
          funding_source: string;
          id: string;
          internal_notes: string;
          inventory_code: string;
          is_archived: boolean;
          model: string;
          name: string;
          operational_status: string;
          owner_unit_id: string;
          ownership_type: string;
          public_notes: string;
          public_token: string;
          purchase_date: string | null;
          purchase_year: number;
          recorded_at: string;
          recorded_by: string | null;
          recorded_by_name: string;
          responsible_name: string;
          room_id: string | null;
          room_name: string;
          serial_number: string;
          specifications: string;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          acquisition_cost?: number | null;
          archive_reason?: string;
          archived_at?: string | null;
          archived_by?: string | null;
          brand?: string;
          building_name?: string;
          category: string;
          condition: string;
          created_at?: string;
          floor_name?: string;
          funding_source?: string;
          id?: string;
          internal_notes?: string;
          inventory_code: string;
          is_archived?: boolean;
          model?: string;
          name: string;
          operational_status?: string;
          owner_unit_id: string;
          ownership_type: string;
          public_notes?: string;
          public_token?: string;
          purchase_date?: string | null;
          purchase_year: number;
          recorded_at?: string;
          recorded_by?: string | null;
          recorded_by_name?: string;
          responsible_name: string;
          room_id?: string | null;
          room_name?: string;
          serial_number?: string;
          specifications?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          acquisition_cost?: number | null;
          archive_reason?: string;
          archived_at?: string | null;
          archived_by?: string | null;
          brand?: string;
          building_name?: string;
          category?: string;
          condition?: string;
          created_at?: string;
          floor_name?: string;
          funding_source?: string;
          id?: string;
          internal_notes?: string;
          inventory_code?: string;
          is_archived?: boolean;
          model?: string;
          name?: string;
          operational_status?: string;
          owner_unit_id?: string;
          ownership_type?: string;
          public_notes?: string;
          public_token?: string;
          purchase_date?: string | null;
          purchase_year?: number;
          recorded_at?: string;
          recorded_by?: string | null;
          recorded_by_name?: string;
          responsible_name?: string;
          room_id?: string | null;
          room_name?: string;
          serial_number?: string;
          specifications?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "inventory_items_owner_unit_id_fkey";
            columns: ["owner_unit_id"];
            isOneToOne: false;
            referencedRelation: "inventory_units";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "inventory_items_room_id_fkey";
            columns: ["room_id"];
            isOneToOne: false;
            referencedRelation: "inventory_rooms";
            referencedColumns: ["id"];
          },
        ];
      };
      inventory_permissions: {
        Row: {
          created_at: string;
          granted_by: string | null;
          id: string;
          is_active: boolean;
          note: string;
          role: string;
          unit_id: string | null;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          granted_by?: string | null;
          id?: string;
          is_active?: boolean;
          note?: string;
          role: string;
          unit_id?: string | null;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          granted_by?: string | null;
          id?: string;
          is_active?: boolean;
          note?: string;
          role?: string;
          unit_id?: string | null;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "inventory_permissions_unit_id_fkey";
            columns: ["unit_id"];
            isOneToOne: false;
            referencedRelation: "inventory_units";
            referencedColumns: ["id"];
          },
        ];
      };
      inventory_rooms: {
        Row: {
          building: string;
          created_at: string;
          floor: string;
          id: string;
          is_active: boolean;
          room_name: string;
          unit_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          building: string;
          created_at?: string;
          floor?: string;
          id?: string;
          is_active?: boolean;
          room_name: string;
          unit_id: string;
          updated_at?: string;
        };
        Update: {
          building?: string;
          created_at?: string;
          floor?: string;
          id?: string;
          is_active?: boolean;
          room_name?: string;
          unit_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "inventory_rooms_unit_id_fkey";
            columns: ["unit_id"];
            isOneToOne: false;
            referencedRelation: "inventory_units";
            referencedColumns: ["id"];
          },
        ];
      };
      inventory_units: {
        Row: {
          code: string;
          created_at: string;
          id: string;
          is_active: boolean;
          name: string;
          unit_type: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          code: string;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          name: string;
          unit_type: string;
          updated_at?: string;
        };
        Update: {
          code?: string;
          created_at?: string;
          id?: string;
          is_active?: boolean;
          name?: string;
          unit_type?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      lecturer_academic_entries: {
        Row: {
          category: string;
          created_at: string;
          details: NonNullable<Json>;
          evidence_path: string | null;
          id: string;
          lecturer_id: string;
          public_url: string | null;
          published_at: string | null;
          review_note: string;
          reviewed_at: string | null;
          reviewed_by: string | null;
          status: string;
          submitted_at: string | null;
          title: string;
          updated_at: string;
          year: number | null;
        };
        ComputedFields: never;
        Insert: {
          category: string;
          created_at?: string;
          details?: NonNullable<Json>;
          evidence_path?: string | null;
          id?: string;
          lecturer_id: string;
          public_url?: string | null;
          published_at?: string | null;
          review_note?: string;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          status?: string;
          submitted_at?: string | null;
          title: string;
          updated_at?: string;
          year?: number | null;
        };
        Update: {
          category?: string;
          created_at?: string;
          details?: NonNullable<Json>;
          evidence_path?: string | null;
          id?: string;
          lecturer_id?: string;
          public_url?: string | null;
          published_at?: string | null;
          review_note?: string;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          status?: string;
          submitted_at?: string | null;
          title?: string;
          updated_at?: string;
          year?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "lecturer_academic_entries_lecturer_id_fkey";
            columns: ["lecturer_id"];
            isOneToOne: false;
            referencedRelation: "lecturer_profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "lecturer_academic_entries_reviewed_by_fkey";
            columns: ["reviewed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["user_id"];
          },
        ];
      };
      lecturer_profiles: {
        Row: {
          academic_rank: string;
          biography: string;
          created_at: string;
          expertise: string;
          full_name: string;
          google_scholar_url: string | null;
          id: string;
          is_active: boolean;
          nidn: string | null;
          orcid_url: string | null;
          photo_url: string | null;
          published_at: string | null;
          review_note: string;
          reviewed_at: string | null;
          reviewed_by: string | null;
          scopus_url: string | null;
          sinta_url: string | null;
          slug: string;
          status: string;
          study_program_id: string | null;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          academic_rank?: string;
          biography?: string;
          created_at?: string;
          expertise?: string;
          full_name: string;
          google_scholar_url?: string | null;
          id?: string;
          is_active?: boolean;
          nidn?: string | null;
          orcid_url?: string | null;
          photo_url?: string | null;
          published_at?: string | null;
          review_note?: string;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          scopus_url?: string | null;
          sinta_url?: string | null;
          slug: string;
          status?: string;
          study_program_id?: string | null;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          academic_rank?: string;
          biography?: string;
          created_at?: string;
          expertise?: string;
          full_name?: string;
          google_scholar_url?: string | null;
          id?: string;
          is_active?: boolean;
          nidn?: string | null;
          orcid_url?: string | null;
          photo_url?: string | null;
          published_at?: string | null;
          review_note?: string;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          scopus_url?: string | null;
          sinta_url?: string | null;
          slug?: string;
          status?: string;
          study_program_id?: string | null;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "lecturer_profiles_reviewed_by_fkey";
            columns: ["reviewed_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["user_id"];
          },
          {
            foreignKeyName: "lecturer_profiles_study_program_id_fkey";
            columns: ["study_program_id"];
            isOneToOne: false;
            referencedRelation: "study_programs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "lecturer_profiles_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: true;
            referencedRelation: "profiles";
            referencedColumns: ["user_id"];
          },
        ];
      };
      letter_events: {
        Row: {
          actor_id: string | null;
          created_at: string;
          event_type: string;
          id: string;
          letter_id: string;
          note: string;
        };
        ComputedFields: never;
        Insert: {
          actor_id?: string | null;
          created_at?: string;
          event_type: string;
          id?: string;
          letter_id: string;
          note?: string;
        };
        Update: {
          actor_id?: string | null;
          created_at?: string;
          event_type?: string;
          id?: string;
          letter_id?: string;
          note?: string;
        };
        Relationships: [
          {
            foreignKeyName: "letter_events_letter_id_fkey";
            columns: ["letter_id"];
            isOneToOne: false;
            referencedRelation: "letters";
            referencedColumns: ["id"];
          },
        ];
      };
      letter_template_versions: {
        Row: {
          archived_at: string | null;
          created_at: string;
          fields: NonNullable<Json>;
          file_path: string;
          id: string;
          inspection: NonNullable<Json>;
          is_active: boolean;
          letter_type: string;
          name: string;
          notes: string;
          original_filename: string;
          template_id: string | null;
          uploaded_by: string | null;
          uploaded_by_name: string;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          archived_at?: string | null;
          created_at?: string;
          fields?: NonNullable<Json>;
          file_path: string;
          id?: string;
          inspection?: NonNullable<Json>;
          is_active?: boolean;
          letter_type?: string;
          name: string;
          notes?: string;
          original_filename?: string;
          template_id?: string | null;
          uploaded_by?: string | null;
          uploaded_by_name?: string;
          version?: number;
        };
        Update: {
          archived_at?: string | null;
          created_at?: string;
          fields?: NonNullable<Json>;
          file_path?: string;
          id?: string;
          inspection?: NonNullable<Json>;
          is_active?: boolean;
          letter_type?: string;
          name?: string;
          notes?: string;
          original_filename?: string;
          template_id?: string | null;
          uploaded_by?: string | null;
          uploaded_by_name?: string;
          version?: number;
        };
        Relationships: [];
      };
      letter_templates: {
        Row: {
          created_at: string;
          created_by: string | null;
          fields: NonNullable<Json>;
          file_path: string;
          id: string;
          is_active: boolean;
          letter_type: string;
          name: string;
          updated_at: string;
          uploaded_by_name: string;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          fields?: NonNullable<Json>;
          file_path: string;
          id?: string;
          is_active?: boolean;
          letter_type?: string;
          name: string;
          updated_at?: string;
          uploaded_by_name?: string;
          version?: number;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          fields?: NonNullable<Json>;
          file_path?: string;
          id?: string;
          is_active?: boolean;
          letter_type?: string;
          name?: string;
          updated_at?: string;
          uploaded_by_name?: string;
          version?: number;
        };
        Relationships: [];
      };
      letters: {
        Row: {
          body: string;
          code: string;
          created_at: string;
          created_by: string | null;
          direction: string;
          disposition_note: string;
          document_url: string;
          id: string;
          issued_at: string | null;
          letter_number: string;
          letter_type: string;
          received_at: string | null;
          recipient_identifier: string;
          recipient_name: string;
          signer_name: string;
          signer_title: string;
          status: string;
          subject: string;
          template_data: NonNullable<Json>;
          template_id: string | null;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          body?: string;
          code?: string;
          created_at?: string;
          created_by?: string | null;
          direction?: string;
          disposition_note?: string;
          document_url?: string;
          id?: string;
          issued_at?: string | null;
          letter_number: string;
          letter_type: string;
          received_at?: string | null;
          recipient_identifier?: string;
          recipient_name?: string;
          signer_name?: string;
          signer_title?: string;
          status?: string;
          subject: string;
          template_data?: NonNullable<Json>;
          template_id?: string | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          body?: string;
          code?: string;
          created_at?: string;
          created_by?: string | null;
          direction?: string;
          disposition_note?: string;
          document_url?: string;
          id?: string;
          issued_at?: string | null;
          letter_number?: string;
          letter_type?: string;
          received_at?: string | null;
          recipient_identifier?: string;
          recipient_name?: string;
          signer_name?: string;
          signer_title?: string;
          status?: string;
          subject?: string;
          template_data?: NonNullable<Json>;
          template_id?: string | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "letters_template_id_fkey";
            columns: ["template_id"];
            isOneToOne: false;
            referencedRelation: "letter_templates";
            referencedColumns: ["id"];
          },
        ];
      };
      login_attempts: {
        Row: {
          attempted_at: string;
          id: number;
          identifier_hash: string;
        };
        ComputedFields: never;
        Insert: {
          attempted_at?: string;
          id?: never;
          identifier_hash: string;
        };
        Update: {
          attempted_at?: string;
          id?: never;
          identifier_hash?: string;
        };
        Relationships: [];
      };
      navigation_items: {
        Row: {
          created_at: string;
          id: string;
          is_active: boolean;
          is_visible: boolean;
          label: string;
          page_slug: string | null;
          parent_id: string | null;
          sort_order: number;
          target_type: string;
          target_url: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          is_active?: boolean;
          is_visible?: boolean;
          label: string;
          page_slug?: string | null;
          parent_id?: string | null;
          sort_order?: number;
          target_type?: string;
          target_url?: string | null;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          is_active?: boolean;
          is_visible?: boolean;
          label?: string;
          page_slug?: string | null;
          parent_id?: string | null;
          sort_order?: number;
          target_type?: string;
          target_url?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "navigation_items_parent_id_fkey";
            columns: ["parent_id"];
            isOneToOne: false;
            referencedRelation: "navigation_items";
            referencedColumns: ["id"];
          },
        ];
      };
      news_posts: {
        Row: {
          author_name: string;
          body: string;
          category: string;
          cover_caption: string;
          cover_image_url: string | null;
          created_at: string;
          created_by: string | null;
          id: string;
          published_at: string | null;
          slug: string;
          status: string;
          summary: string;
          tags: string[];
          title: string;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          author_name?: string;
          body?: string;
          category?: string;
          cover_caption?: string;
          cover_image_url?: string | null;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          published_at?: string | null;
          slug: string;
          status?: string;
          summary?: string;
          tags?: string[];
          title: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          author_name?: string;
          body?: string;
          category?: string;
          cover_caption?: string;
          cover_image_url?: string | null;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          published_at?: string | null;
          slug?: string;
          status?: string;
          summary?: string;
          tags?: string[];
          title?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      notifications: {
        Row: {
          announcement_id: string | null;
          body: string;
          created_at: string;
          href: string;
          id: string;
          notification_type: string;
          read_at: string | null;
          recipient_id: string;
          title: string;
        };
        ComputedFields: never;
        Insert: {
          announcement_id?: string | null;
          body?: string;
          created_at?: string;
          href?: string;
          id?: string;
          notification_type?: string;
          read_at?: string | null;
          recipient_id: string;
          title: string;
        };
        Update: {
          announcement_id?: string | null;
          body?: string;
          created_at?: string;
          href?: string;
          id?: string;
          notification_type?: string;
          read_at?: string | null;
          recipient_id?: string;
          title?: string;
        };
        Relationships: [
          {
            foreignKeyName: "notifications_announcement_id_fkey";
            columns: ["announcement_id"];
            isOneToOne: false;
            referencedRelation: "announcements";
            referencedColumns: ["id"];
          },
        ];
      };
      opinion_posts: {
        Row: {
          author_name: string;
          author_role: string;
          body: string;
          cover_image_url: string | null;
          created_at: string;
          created_by: string | null;
          id: string;
          published_at: string | null;
          slug: string;
          status: string;
          summary: string;
          title: string;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          author_name: string;
          author_role?: string;
          body?: string;
          cover_image_url?: string | null;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          published_at?: string | null;
          slug: string;
          status?: string;
          summary?: string;
          title: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          author_name?: string;
          author_role?: string;
          body?: string;
          cover_image_url?: string | null;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          published_at?: string | null;
          slug?: string;
          status?: string;
          summary?: string;
          title?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      page_views: {
        Row: {
          country: string;
          created_at: string;
          id: number;
          path: string;
          visitor_hash: string;
        };
        ComputedFields: never;
        Insert: {
          country?: string;
          created_at?: string;
          id?: never;
          path: string;
          visitor_hash: string;
        };
        Update: {
          country?: string;
          created_at?: string;
          id?: never;
          path?: string;
          visitor_hash?: string;
        };
        Relationships: [];
      };
      partners: {
        Row: {
          agreement_number: string;
          category: string;
          contact_email: string;
          contact_person: string;
          contact_phone: string;
          cooperation_type: string;
          created_at: string;
          created_by: string;
          description: string;
          end_date: string | null;
          id: string;
          logo_url: string;
          name: string;
          notes: string;
          sk_document_url: string;
          start_date: string | null;
          status: string;
          updated_at: string;
          updated_by: string | null;
          website_url: string;
        };
        ComputedFields: never;
        Insert: {
          agreement_number?: string;
          category?: string;
          contact_email?: string;
          contact_person?: string;
          contact_phone?: string;
          cooperation_type?: string;
          created_at?: string;
          created_by: string;
          description?: string;
          end_date?: string | null;
          id?: string;
          logo_url?: string;
          name: string;
          notes?: string;
          sk_document_url?: string;
          start_date?: string | null;
          status?: string;
          updated_at?: string;
          updated_by?: string | null;
          website_url?: string;
        };
        Update: {
          agreement_number?: string;
          category?: string;
          contact_email?: string;
          contact_person?: string;
          contact_phone?: string;
          cooperation_type?: string;
          created_at?: string;
          created_by?: string;
          description?: string;
          end_date?: string | null;
          id?: string;
          logo_url?: string;
          name?: string;
          notes?: string;
          sk_document_url?: string;
          start_date?: string | null;
          status?: string;
          updated_at?: string;
          updated_by?: string | null;
          website_url?: string;
        };
        Relationships: [];
      };
      portal_settings: {
        Row: {
          is_public: boolean;
          key: string;
          updated_at: string;
          updated_by: string | null;
          value: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          is_public?: boolean;
          key: string;
          updated_at?: string;
          updated_by?: string | null;
          value?: NonNullable<Json>;
        };
        Update: {
          is_public?: boolean;
          key?: string;
          updated_at?: string;
          updated_by?: string | null;
          value?: NonNullable<Json>;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          bio: string;
          created_at: string;
          display_name: string;
          nidn: string | null;
          nim: string | null;
          nim_verified: boolean;
          photo_url: string | null;
          study_program_id: string | null;
          updated_at: string;
          user_id: string;
          username: string | null;
        };
        ComputedFields: never;
        Insert: {
          bio?: string;
          created_at?: string;
          display_name?: string;
          nidn?: string | null;
          nim?: string | null;
          nim_verified?: boolean;
          photo_url?: string | null;
          study_program_id?: string | null;
          updated_at?: string;
          user_id: string;
          username?: string | null;
        };
        Update: {
          bio?: string;
          created_at?: string;
          display_name?: string;
          nidn?: string | null;
          nim?: string | null;
          nim_verified?: boolean;
          photo_url?: string | null;
          study_program_id?: string | null;
          updated_at?: string;
          user_id?: string;
          username?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "profiles_study_program_id_fkey";
            columns: ["study_program_id"];
            isOneToOne: false;
            referencedRelation: "study_programs";
            referencedColumns: ["id"];
          },
        ];
      };
      service_catalog: {
        Row: {
          created_at: string;
          created_by: string | null;
          description: string;
          fields: NonNullable<Json>;
          icon: string;
          id: string;
          is_published: boolean;
          slug: string;
          title: string;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          description?: string;
          fields?: NonNullable<Json>;
          icon?: string;
          id?: string;
          is_published?: boolean;
          slug: string;
          title: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          description?: string;
          fields?: NonNullable<Json>;
          icon?: string;
          id?: string;
          is_published?: boolean;
          slug?: string;
          title?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      service_catalog_submissions: {
        Row: {
          admin_note: string;
          answers: NonNullable<Json>;
          code: string;
          created_at: string;
          fields_snapshot: NonNullable<Json>;
          id: string;
          result_file_path: string | null;
          result_template_id: string | null;
          service_id: string;
          service_slug: string;
          service_title: string;
          status: string;
          student_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          admin_note?: string;
          answers?: NonNullable<Json>;
          code?: string;
          created_at?: string;
          fields_snapshot?: NonNullable<Json>;
          id?: string;
          result_file_path?: string | null;
          result_template_id?: string | null;
          service_id: string;
          service_slug: string;
          service_title: string;
          status?: string;
          student_id: string;
          updated_at?: string;
        };
        Update: {
          admin_note?: string;
          answers?: NonNullable<Json>;
          code?: string;
          created_at?: string;
          fields_snapshot?: NonNullable<Json>;
          id?: string;
          result_file_path?: string | null;
          result_template_id?: string | null;
          service_id?: string;
          service_slug?: string;
          service_title?: string;
          status?: string;
          student_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "service_catalog_submissions_result_template_id_fkey";
            columns: ["result_template_id"];
            isOneToOne: false;
            referencedRelation: "letter_templates";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "service_catalog_submissions_service_id_fkey";
            columns: ["service_id"];
            isOneToOne: false;
            referencedRelation: "service_catalog";
            referencedColumns: ["id"];
          },
        ];
      };
      service_request_events: {
        Row: {
          actor_id: string | null;
          created_at: string;
          id: string;
          note: string;
          request_id: string;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          actor_id?: string | null;
          created_at?: string;
          id?: string;
          note?: string;
          request_id: string;
          status: string;
        };
        Update: {
          actor_id?: string | null;
          created_at?: string;
          id?: string;
          note?: string;
          request_id?: string;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "service_request_events_request_id_fkey";
            columns: ["request_id"];
            isOneToOne: false;
            referencedRelation: "service_requests";
            referencedColumns: ["id"];
          },
        ];
      };
      service_requests: {
        Row: {
          admin_note: string;
          archived_at: string | null;
          archived_by: string | null;
          code: string;
          created_at: string;
          details: NonNullable<Json>;
          file_path: string | null;
          id: string;
          result_file_path: string | null;
          result_template_id: string | null;
          result_value: string;
          reviewed_at: string | null;
          reviewed_by: string | null;
          service: string;
          status: string;
          student_id: string;
          title: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          admin_note?: string;
          archived_at?: string | null;
          archived_by?: string | null;
          code?: string;
          created_at?: string;
          details?: NonNullable<Json>;
          file_path?: string | null;
          id?: string;
          result_file_path?: string | null;
          result_template_id?: string | null;
          result_value?: string;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          service: string;
          status?: string;
          student_id: string;
          title: string;
          updated_at?: string;
        };
        Update: {
          admin_note?: string;
          archived_at?: string | null;
          archived_by?: string | null;
          code?: string;
          created_at?: string;
          details?: NonNullable<Json>;
          file_path?: string | null;
          id?: string;
          result_file_path?: string | null;
          result_template_id?: string | null;
          result_value?: string;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          service?: string;
          status?: string;
          student_id?: string;
          title?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "service_requests_result_template_id_fkey";
            columns: ["result_template_id"];
            isOneToOne: false;
            referencedRelation: "letter_templates";
            referencedColumns: ["id"];
          },
        ];
      };
      student_letters: {
        Row: {
          admin_note: string;
          answers: NonNullable<Json>;
          created_at: string;
          file_path: string;
          id: string;
          issuance_mode: string;
          issued_at: string | null;
          letter_number: string;
          pdf_path: string;
          reviewed_at: string | null;
          reviewed_by: string | null;
          status: string;
          template_id: string | null;
          template_name: string;
          template_snapshot: NonNullable<Json>;
          template_version: number | null;
          template_version_id: string | null;
          updated_at: string;
          user_id: string;
          verification_code: string | null;
        };
        ComputedFields: never;
        Insert: {
          admin_note?: string;
          answers?: NonNullable<Json>;
          created_at?: string;
          file_path: string;
          id?: string;
          issuance_mode?: string;
          issued_at?: string | null;
          letter_number: string;
          pdf_path?: string;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          status?: string;
          template_id?: string | null;
          template_name: string;
          template_snapshot?: NonNullable<Json>;
          template_version?: number | null;
          template_version_id?: string | null;
          updated_at?: string;
          user_id: string;
          verification_code?: string | null;
        };
        Update: {
          admin_note?: string;
          answers?: NonNullable<Json>;
          created_at?: string;
          file_path?: string;
          id?: string;
          issuance_mode?: string;
          issued_at?: string | null;
          letter_number?: string;
          pdf_path?: string;
          reviewed_at?: string | null;
          reviewed_by?: string | null;
          status?: string;
          template_id?: string | null;
          template_name?: string;
          template_snapshot?: NonNullable<Json>;
          template_version?: number | null;
          template_version_id?: string | null;
          updated_at?: string;
          user_id?: string;
          verification_code?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "student_letters_template_id_fkey";
            columns: ["template_id"];
            isOneToOne: false;
            referencedRelation: "letter_templates";
            referencedColumns: ["id"];
          },
        ];
      };
      study_programs: {
        Row: {
          created_at: string;
          degree: string;
          id: string;
          is_active: boolean;
          name: string;
          sort_order: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          degree: string;
          id?: string;
          is_active?: boolean;
          name: string;
          sort_order?: number;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          degree?: string;
          id?: string;
          is_active?: boolean;
          name?: string;
          sort_order?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      supervisor_assignments: {
        Row: {
          created_at: string;
          decision_id: string;
          effective_from: string;
          effective_to: string | null;
          id: string;
          is_active: boolean;
          lecturer_id: string;
          project_id: string;
          stage_number: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          decision_id: string;
          effective_from?: string;
          effective_to?: string | null;
          id?: string;
          is_active?: boolean;
          lecturer_id: string;
          project_id: string;
          stage_number: number;
        };
        Update: {
          created_at?: string;
          decision_id?: string;
          effective_from?: string;
          effective_to?: string | null;
          id?: string;
          is_active?: boolean;
          lecturer_id?: string;
          project_id?: string;
          stage_number?: number;
        };
        Relationships: [
          {
            foreignKeyName: "supervisor_assignments_decision_id_fkey";
            columns: ["decision_id"];
            isOneToOne: false;
            referencedRelation: "dean_decisions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "supervisor_assignments_project_id_fkey";
            columns: ["project_id"];
            isOneToOne: false;
            referencedRelation: "guidance_projects";
            referencedColumns: ["id"];
          },
        ];
      };
      tendik_profiles: {
        Row: {
          bio: string;
          career_records: NonNullable<Json>;
          created_at: string;
          education: string;
          full_name: string;
          id: string;
          is_published: boolean;
          photo_url: string | null;
          position: string;
          slug: string;
          unit: string;
          updated_at: string;
          user_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          bio?: string;
          career_records?: NonNullable<Json>;
          created_at?: string;
          education?: string;
          full_name: string;
          id?: string;
          is_published?: boolean;
          photo_url?: string | null;
          position?: string;
          slug: string;
          unit?: string;
          updated_at?: string;
          user_id?: string | null;
        };
        Update: {
          bio?: string;
          career_records?: NonNullable<Json>;
          created_at?: string;
          education?: string;
          full_name?: string;
          id?: string;
          is_published?: boolean;
          photo_url?: string | null;
          position?: string;
          slug?: string;
          unit?: string;
          updated_at?: string;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "tendik_profiles_user_id_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["user_id"];
          },
        ];
      };
      user_roles: {
        Row: {
          created_at: string;
          id: string;
          role: Database["public"]["Enums"]["app_role"];
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          role: Database["public"]["Enums"]["app_role"];
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          role?: Database["public"]["Enums"]["app_role"];
          user_id?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      allocate_next_letter_number: {
        Args: { _now?: string; _scheme_id: string };
        Returns: string | null;
      };
      allow_login_attempt: {
        Args: { _identifier_hash: string };
        Returns: boolean;
      };
      backup_table_columns: { Args: { _table: string }; Returns: string[] };
      can_review_lecturers: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      cancel_guidance_decision: {
        Args: { _decision_id: string; _reason: string };
        Returns: boolean;
      };
      confirm_guidance_signature: {
        Args: { _note: string; _party: string; _report_id: string };
        Returns: boolean;
      };
      delete_guidance_session: {
        Args: { _session_id: string };
        Returns: boolean;
      };
      ensure_tendik_role_profile: {
        Args: { _user_id: string };
        Returns: undefined;
      };
      execute_guidance_decision: {
        Args: { _decision_id: string };
        Returns: boolean;
      };
      get_public_inventory_photo: {
        Args: { _photo_id: string; _token: string };
        Returns: {
          mime_type: string;
          storage_key: string;
        }[];
      };
      guidance_enabled: { Args: Record<PropertyKey, never>; Returns: boolean };
      guidance_next_number: {
        Args: { _kind: string; _prefix: string };
        Returns: string;
      };
      guidance_project_admin_action: {
        Args: { _action: string; _project_id: string };
        Returns: string;
      };
      guidance_readiness: { Args: Record<PropertyKey, never>; Returns: boolean };
      guidance_snapshot: { Args: { _project: string }; Returns: Json };
      guidance_stage_reader: {
        Args: { _created: string; _project: string; _stage: number };
        Returns: boolean;
      };
      guidance_stage_unlocked: {
        Args: { _project_id: string; _stage: number };
        Returns: boolean;
      };
      guidance_stage_writer: {
        Args: { _project: string; _stage: number };
        Returns: boolean;
      };
      guidance_storage_can_read: {
        Args: { _created: string; _name: string };
        Returns: boolean;
      };
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"];
          _user_id: string;
        };
        Returns: boolean;
      };
      inventory_can_read_unit: { Args: { _unit_id: string }; Returns: boolean };
      inventory_can_write_unit: {
        Args: { _unit_id: string; _user_id: string };
        Returns: boolean;
      };
      inventory_has_access: { Args: { _user_id: string }; Returns: boolean };
      inventory_is_admin: { Args: { _user_id: string }; Returns: boolean };
      is_active_guidance_supervisor: {
        Args: { _project_id: string; _stage: number; _user_id: string };
        Returns: boolean;
      };
      is_guidance_dean: { Args: { _user_id: string }; Returns: boolean };
      is_guidance_participant: {
        Args: { _project_id: string; _user_id: string };
        Returns: boolean;
      };
      is_guidance_supervisor: {
        Args: { _project_id: string; _stage?: number; _user_id: string };
        Returns: boolean;
      };
      mutate_inventory_item: {
        Args: { _changes: Json; _item_id: string; _reason: string };
        Returns: {
          acquisition_cost: number | null;
          archive_reason: string;
          archived_at: string | null;
          archived_by: string | null;
          brand: string;
          building_name: string;
          category: string;
          condition: string;
          created_at: string;
          floor_name: string;
          funding_source: string;
          id: string;
          internal_notes: string;
          inventory_code: string;
          is_archived: boolean;
          model: string;
          name: string;
          operational_status: string;
          owner_unit_id: string;
          ownership_type: string;
          public_notes: string;
          public_token: string;
          purchase_date: string | null;
          purchase_year: number;
          recorded_at: string;
          recorded_by: string | null;
          recorded_by_name: string;
          responsible_name: string;
          room_id: string | null;
          room_name: string;
          serial_number: string;
          specifications: string;
          updated_at: string;
          updated_by: string | null;
        };
        SetofOptions: {
          from: "*";
          to: "inventory_items";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      process_guidance_certificate: {
        Args: { _action: string; _data?: Json; _report_id: string };
        Returns: {
          admin_note: string;
          created_at: string;
          cycle: number | null;
          document_number: string;
          draft_file_path: string | null;
          id: string;
          issued_at: string | null;
          issued_by: string | null;
          project_id: string;
          report_type: string;
          signed_file_path: string | null;
          snapshot: NonNullable<Json>;
          stage_number: number | null;
          status: string;
          updated_at: string;
          verification_code: string;
          verified_at: string | null;
          verified_by: string | null;
        };
        SetofOptions: {
          from: "*";
          to: "guidance_reports";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      request_guidance_certificate: {
        Args: { _project_id: string };
        Returns: {
          admin_note: string;
          created_at: string;
          cycle: number | null;
          document_number: string;
          draft_file_path: string | null;
          id: string;
          issued_at: string | null;
          issued_by: string | null;
          project_id: string;
          report_type: string;
          signed_file_path: string | null;
          snapshot: NonNullable<Json>;
          stage_number: number | null;
          status: string;
          updated_at: string;
          verification_code: string;
          verified_at: string | null;
          verified_by: string | null;
        };
        SetofOptions: {
          from: "*";
          to: "guidance_reports";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      revoke_guidance_report: {
        Args: { _reason: string; _report_id: string };
        Returns: boolean;
      };
      traffic_summary: {
        Args: Record<PropertyKey, never>;
        Returns: {
          online: number;
          today: number;
          today_views: number;
          total: number;
        }[];
      };
      validate_guidance_stage: {
        Args: { _project_id: string; _stage: number; _summary: string };
        Returns: {
          admin_note: string;
          created_at: string;
          cycle: number | null;
          document_number: string;
          draft_file_path: string | null;
          id: string;
          issued_at: string | null;
          issued_by: string | null;
          project_id: string;
          report_type: string;
          signed_file_path: string | null;
          snapshot: NonNullable<Json>;
          stage_number: number | null;
          status: string;
          updated_at: string;
          verification_code: string;
          verified_at: string | null;
          verified_by: string | null;
        };
        SetofOptions: {
          from: "*";
          to: "guidance_reports";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      verify_guidance_report: {
        Args: { _code: string };
        Returns: {
          document_number: string;
          issued_at: string;
          pembimbing_1_name: string;
          pembimbing_2_name: string;
          report_type: string;
          signatures: Json;
          status: string;
          student_name: string;
          student_nim: string;
          study_program: string;
          thesis_title: string;
          verified_at: string;
        }[];
      };
      verify_inventory_item: { Args: { _token: string }; Returns: Json };
      verify_letter: {
        Args: { _code: string };
        Returns: {
          issued_at: string;
          letter_number: string;
          letter_type: string;
          recipient_name: string;
          signer_name: string;
          signer_title: string;
          status: string;
          subject: string;
        }[];
      };
      withdraw_guidance_project: {
        Args: { _project_id: string };
        Returns: boolean;
      };
    };
    Enums: {
      app_role: "super_admin" | "admin" | "lecturer" | "student" | "tendik";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema["CompositeTypes"] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      app_role: ["super_admin", "admin", "lecturer", "student", "tendik"],
    },
  },
} as const;
