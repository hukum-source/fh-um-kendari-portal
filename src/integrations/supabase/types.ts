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
      letter_templates: {
        Row: {
          created_at: string;
          created_by: string | null;
          fields: NonNullable<Json>;
          file_path: string;
          id: string;
          name: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          fields?: NonNullable<Json>;
          file_path: string;
          id?: string;
          name: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          fields?: NonNullable<Json>;
          file_path?: string;
          id?: string;
          name?: string;
          updated_at?: string;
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
          letter_number: string;
          status: string;
          template_id: string | null;
          template_name: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          admin_note?: string;
          answers?: NonNullable<Json>;
          created_at?: string;
          file_path: string;
          id?: string;
          letter_number: string;
          status?: string;
          template_id?: string | null;
          template_name: string;
          user_id: string;
        };
        Update: {
          admin_note?: string;
          answers?: NonNullable<Json>;
          created_at?: string;
          file_path?: string;
          id?: string;
          letter_number?: string;
          status?: string;
          template_id?: string | null;
          template_name?: string;
          user_id?: string;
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
      allow_login_attempt: {
        Args: { _identifier_hash: string };
        Returns: boolean;
      };
      backup_table_columns: { Args: { _table: string }; Returns: string[] };
      can_review_lecturers: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      ensure_tendik_role_profile: {
        Args: { _user_id: string };
        Returns: undefined;
      };
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"];
          _user_id: string;
        };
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
