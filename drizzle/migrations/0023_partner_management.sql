-- Partner and institutional cooperation management.
CREATE TABLE public.partners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 200),
  category text NOT NULL DEFAULT 'institution' CHECK (category IN ('institution','government','industry','community','education','other')),
  cooperation_type text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  logo_url text NOT NULL DEFAULT '' CHECK (logo_url = '' OR logo_url ~ '^https://'),
  website_url text NOT NULL DEFAULT '' CHECK (website_url = '' OR website_url ~ '^https://'),
  contact_person text NOT NULL DEFAULT '',
  contact_email text NOT NULL DEFAULT '',
  contact_phone text NOT NULL DEFAULT '',
  agreement_number text NOT NULL DEFAULT '',
  start_date date,
  end_date date,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive','expired')),
  notes text NOT NULL DEFAULT '',
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (end_date IS NULL OR start_date IS NULL OR end_date >= start_date),
  CHECK (contact_email = '' OR contact_email ~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$')
);
CREATE INDEX partners_status_name_idx ON public.partners (status, name);
CREATE INDEX partners_end_date_idx ON public.partners (end_date) WHERE end_date IS NOT NULL;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.partners TO authenticated;
GRANT ALL ON public.partners TO service_role;
ALTER TABLE public.partners ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Staff read partners" ON public.partners FOR SELECT TO authenticated
USING (
  (select public.has_role((select auth.uid()),'admin')) OR
  (select public.has_role((select auth.uid()),'super_admin')) OR
  (select EXISTS (SELECT 1 FROM public.user_roles ur_t WHERE ur_t.user_id = (select auth.uid()) AND ur_t.role::text = 'tendik'))
);
CREATE POLICY "Staff create partners" ON public.partners FOR INSERT TO authenticated
WITH CHECK (
  created_by = (select auth.uid()) AND (
    (select public.has_role((select auth.uid()),'admin')) OR
    (select public.has_role((select auth.uid()),'super_admin')) OR
    (select EXISTS (SELECT 1 FROM public.user_roles ur_t WHERE ur_t.user_id = (select auth.uid()) AND ur_t.role::text = 'tendik'))
  )
);
CREATE POLICY "Staff update partners" ON public.partners FOR UPDATE TO authenticated
USING (
  (select public.has_role((select auth.uid()),'admin')) OR
  (select public.has_role((select auth.uid()),'super_admin')) OR
  (select EXISTS (SELECT 1 FROM public.user_roles ur_t WHERE ur_t.user_id = (select auth.uid()) AND ur_t.role::text = 'tendik'))
)
WITH CHECK (
  (select public.has_role((select auth.uid()),'admin')) OR
  (select public.has_role((select auth.uid()),'super_admin')) OR
  (select EXISTS (SELECT 1 FROM public.user_roles ur_t WHERE ur_t.user_id = (select auth.uid()) AND ur_t.role::text = 'tendik'))
);
CREATE POLICY "Staff delete partners" ON public.partners FOR DELETE TO authenticated
USING (
  (select public.has_role((select auth.uid()),'admin')) OR
  (select public.has_role((select auth.uid()),'super_admin')) OR
  (select EXISTS (SELECT 1 FROM public.user_roles ur_t WHERE ur_t.user_id = (select auth.uid()) AND ur_t.role::text = 'tendik'))
);
