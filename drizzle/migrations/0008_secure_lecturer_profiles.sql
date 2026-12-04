create or replace function public.can_review_lecturers()
returns boolean language sql stable security definer set search_path = public
as $$ select public.has_role((select auth.uid()), 'admin') or public.has_role((select auth.uid()), 'super_admin') $$;
revoke execute on function public.can_review_lecturers() from public, anon;
grant execute on function public.can_review_lecturers() to authenticated, service_role;

create policy "Public reads published lecturer profiles"
on public.lecturer_profiles for select to anon
using (status = 'published' and is_active);

create policy "Owners reviewers and public readers read lecturer profiles"
on public.lecturer_profiles for select to authenticated
using ((status = 'published' and is_active) or (select auth.uid()) = user_id or (select public.can_review_lecturers()));

create policy "Lecturers create own draft and admins create profiles"
on public.lecturer_profiles for insert to authenticated
with check (
  (select public.can_review_lecturers())
  or ((select auth.uid()) = user_id and (select public.has_role((select auth.uid()), 'lecturer')) and status = 'draft' and reviewed_by is null and published_at is null)
);

create policy "Lecturers edit own unpublished profiles and admins edit all"
on public.lecturer_profiles for update to authenticated
using ((select auth.uid()) = user_id or (select public.can_review_lecturers()))
with check (
  (select public.can_review_lecturers())
  or ((select auth.uid()) = user_id and status in ('draft','submitted') and reviewed_by is null and published_at is null)
);

create policy "Admins delete lecturer profiles"
on public.lecturer_profiles for delete to authenticated
using ((select public.can_review_lecturers()));