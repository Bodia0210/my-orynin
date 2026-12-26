-- My Orynin / Community pilot. Apply once to an empty Supabase project.
-- No personal data, project credentials or test users are included.
begin;

create schema if not exists orynin_private;
revoke all on schema orynin_private from public, anon, authenticated;
grant usage on schema orynin_private to authenticated;

create table public.orynin_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 2 and 80),
  membership text not null default 'pending'
    check (membership in ('pending', 'approved', 'suspended')),
  created_at timestamptz not null default now()
);

create table public.orynin_messages (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.orynin_profiles(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  hidden boolean not null default false,
  created_at timestamptz not null default now()
);
create index orynin_messages_recent_idx on public.orynin_messages (created_at desc, id desc)
  where not hidden;
create index orynin_messages_author_idx on public.orynin_messages(author_id);

alter table public.orynin_profiles enable row level security;
alter table public.orynin_messages enable row level security;
revoke all on table public.orynin_profiles, public.orynin_messages from public, anon, authenticated;

-- Only the database administrator may approve/suspend a membership or hide a message.
grant select on public.orynin_profiles, public.orynin_messages to authenticated;
grant insert (id, display_name) on public.orynin_profiles to authenticated;
grant update (display_name) on public.orynin_profiles to authenticated;
grant insert (author_id, body) on public.orynin_messages to authenticated;

-- No recursion through the profile policy; the helper reveals only caller's own membership.
create function orynin_private.is_approved_member()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.orynin_profiles p
    where p.id = (select auth.uid()) and p.membership = 'approved'
  );
$$;
revoke all on function orynin_private.is_approved_member() from public, anon, authenticated;
grant execute on function orynin_private.is_approved_member() to authenticated;

create policy orynin_profiles_select on public.orynin_profiles
for select to authenticated
using (id = (select auth.uid()) or
       (membership = 'approved' and (select orynin_private.is_approved_member())));

create policy orynin_profiles_insert on public.orynin_profiles
for insert to authenticated
with check (id = (select auth.uid()) and membership = 'pending');

create policy orynin_profiles_update on public.orynin_profiles
for update to authenticated
using (id = (select auth.uid()))
with check (id = (select auth.uid()));

create policy orynin_messages_select on public.orynin_messages
for select to authenticated
using (not hidden and (select orynin_private.is_approved_member()));

create policy orynin_messages_insert on public.orynin_messages
for insert to authenticated
with check (
  author_id = (select auth.uid())
  and not hidden
  and (select orynin_private.is_approved_member())
);

-- Pilot will poll the message list; realtime activation can be tested later.
commit;
