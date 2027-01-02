-- Initial schema (2/3): security definer helpers and triggers.
-- Every function pins search_path = '' and uses schema-qualified names.

-- Creates the profile of every new auth user (Google sends full_name or name).
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name')
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Runs as owner so policies can call it without recursing into profiles RLS.
create function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin'
  );
$$;

-- Assigns status and created_at server-side, ignoring any client-sent value
-- (created_at drives waitlist order, so a client must not backdate it).
-- Locking the activity row serializes concurrent sign-ups for the last slot.
create function public.set_registration_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_max int;
  v_confirmed int;
begin
  new.created_at := now();

  select a.max_slots into v_max
  from public.activities a
  where a.id = new.activity_id
  for update;

  -- A missing activity is left to the foreign key to reject.
  if not found or v_max is null then
    new.status := 'confirmed';
    return new;
  end if;

  select count(*) into v_confirmed
  from public.registrations r
  where r.activity_id = new.activity_id and r.status = 'confirmed';

  new.status := case when v_confirmed < v_max then 'confirmed' else 'waitlist' end;
  return new;
end;
$$;

create trigger registrations_set_status
  before insert on public.registrations
  for each row execute function public.set_registration_status();

-- Promotes the oldest waitlist row when a confirmed row frees a slot.
create function public.promote_waitlist()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_max int;
  v_confirmed int;
  v_next uuid;
begin
  if old.status <> 'confirmed' then
    return old;
  end if;

  select a.max_slots into v_max
  from public.activities a
  where a.id = old.activity_id
  for update;

  -- The activity itself is being deleted (cascade): nothing to promote.
  if not found then
    return old;
  end if;

  if v_max is not null then
    select count(*) into v_confirmed
    from public.registrations r
    where r.activity_id = old.activity_id and r.status = 'confirmed';

    if v_confirmed >= v_max then
      return old;
    end if;
  end if;

  -- Waitlist deletes do not take the activity lock, so the candidate is
  -- row-locked and rows being deleted concurrently are skipped.
  select r.id into v_next
  from public.registrations r
  where r.activity_id = old.activity_id and r.status = 'waitlist'
  order by r.created_at, r.id
  limit 1
  for update skip locked;

  if v_next is not null then
    update public.registrations set status = 'confirmed' where id = v_next;
  end if;

  return old;
end;
$$;

create trigger registrations_promote_waitlist
  after delete on public.registrations
  for each row execute function public.promote_waitlist();
