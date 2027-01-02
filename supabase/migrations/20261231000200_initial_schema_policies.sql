-- Initial schema (3/3): grants and RLS policies.
-- auth.uid() is wrapped in a subselect so it is evaluated once per statement.

-- Grants -------------------------------------------------------------------

-- Definer helpers are not part of the API.
revoke execute on function public.handle_new_user(), public.set_registration_status(), public.promote_waitlist() from public, anon, authenticated;
revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- Profiles: anon has no access; users may only read and change their name.
-- role can only be changed by the project owner (SQL editor).
revoke all on table public.profiles from anon, authenticated;
grant select, update (full_name) on table public.profiles to authenticated;

-- Registrations are never updated by clients (status is owned by triggers).
revoke update on table public.registrations from anon, authenticated;

-- TRUNCATE bypasses RLS; clients never need it.
revoke truncate on table
  public.profiles,
  public.activities,
  public.registrations,
  public.books
from anon, authenticated;

-- Profiles -----------------------------------------------------------------

create policy profiles_select_own on public.profiles
  for select to authenticated
  using (id = (select auth.uid()));

create policy profiles_select_admin on public.profiles
  for select to authenticated
  using (public.is_admin());

create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- Activities ---------------------------------------------------------------

create policy activities_select_published on public.activities
  for select to anon, authenticated
  using (is_published);

create policy activities_select_admin on public.activities
  for select to authenticated
  using (public.is_admin());

create policy activities_insert_admin on public.activities
  for insert to authenticated
  with check (public.is_admin());

create policy activities_update_admin on public.activities
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy activities_delete_admin on public.activities
  for delete to authenticated
  using (public.is_admin());

-- Books --------------------------------------------------------------------

create policy books_select_all on public.books
  for select to anon, authenticated
  using (true);

create policy books_insert_admin on public.books
  for insert to authenticated
  with check (public.is_admin());

create policy books_update_admin on public.books
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy books_delete_admin on public.books
  for delete to authenticated
  using (public.is_admin());

-- Registrations ------------------------------------------------------------
-- No update policy: nobody updates a registration through the API.

create policy registrations_select_own_or_admin on public.registrations
  for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin());

-- Published only, with no admin exception.
create policy registrations_insert_own on public.registrations
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.activities a
      where a.id = activity_id and a.is_published
    )
  );

create policy registrations_delete_own on public.registrations
  for delete to authenticated
  using (user_id = (select auth.uid()));
