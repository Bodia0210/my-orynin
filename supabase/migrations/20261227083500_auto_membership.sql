-- My Orynin: auto-activate NEW profiles after email confirmation.
-- Apply in the project's SQL Editor as postgres. Existing profiles, roles and messages are unchanged.
begin;
do $preflight$
begin
  if not exists (
    select 1 from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relname='orynin_profiles' and c.relrowsecurity
  ) then raise exception 'Expected profile RLS is missing'; end if;
  if not exists (
    select 1 from pg_catalog.pg_policies
    where schemaname='public' and tablename='orynin_profiles'
      and policyname='orynin_profiles_insert' and cmd='INSERT'
  ) or exists (
    select 1 from pg_catalog.pg_policies
    where schemaname='public' and tablename='orynin_profiles'
      and cmd in ('INSERT','ALL') and policyname<>'orynin_profiles_insert'
  ) then raise exception 'Unexpected profile insert policy; review before migration'; end if;
  if pg_catalog.has_column_privilege('authenticated','public.orynin_profiles','membership','INSERT')
    or pg_catalog.has_column_privilege('authenticated','public.orynin_profiles','membership','UPDATE')
    or pg_catalog.has_table_privilege('authenticated','public.orynin_profiles','DELETE')
    or pg_catalog.has_column_privilege('anon','public.orynin_profiles','membership','INSERT')
    or pg_catalog.has_column_privilege('anon','public.orynin_profiles','membership','UPDATE')
    or pg_catalog.has_table_privilege('anon','public.orynin_profiles','DELETE')
  then raise exception 'Unexpected profile moderation privileges; review before migration'; end if;
end $preflight$;

-- Only the caller's email confirmation is disclosed. Never trust client metadata.
create or replace function orynin_private.has_confirmed_member_email()
returns boolean language sql stable security definer set search_path='' as $$
  select exists (
    select 1 from auth.users u
    where u.id=(select auth.uid())
      and u.email is not null and u.email_confirmed_at is not null
  );
$$;
revoke all on function orynin_private.has_confirmed_member_email() from public, anon, authenticated;
grant execute on function orynin_private.has_confirmed_member_email() to authenticated;

alter table public.orynin_profiles alter column membership set default 'approved';
alter policy orynin_profiles_insert on public.orynin_profiles to authenticated
  with check (
    id=(select auth.uid())
    and membership='approved'
    and (select orynin_private.has_confirmed_member_email())
  );

-- Queue future completed registrations (never export emails or names).
-- Remove stale notifications for registrations already resolved before this change.
update orynin_private.member_mail_queue m set sent_at=now()
from public.orynin_profiles p
where p.id=m.profile_id and p.membership<>'pending' and m.sent_at is null;
create or replace function orynin_private.enqueue_member_mail()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.membership in ('pending','approved') then
    insert into orynin_private.member_mail_queue(profile_id) values(new.id)
      on conflict(profile_id) do nothing;
  end if;
  return new;
end $$;
revoke all on function orynin_private.enqueue_member_mail() from public,anon,authenticated;
create or replace function public.orynin_member_mail_poll(p_token text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  perform orynin_private.require_member_mail_token(p_token);
  return (select coalesce(jsonb_agg(q.id order by q.queued_at,q.id),'[]'::jsonb)
    from (select m.id,m.queued_at from orynin_private.member_mail_queue m
      join public.orynin_profiles p on p.id=m.profile_id
      where m.sent_at is null and p.membership in ('pending','approved')
      order by m.queued_at,m.id limit 20) q);
end $$;
revoke all on function public.orynin_member_mail_poll(text) from public,anon,authenticated;
grant execute on function public.orynin_member_mail_poll(text) to anon;

-- Verify confirmation helper fails closed and only returns caller's own status.
do $verify$
declare own uuid;
begin
  select user_id into strict own from orynin_private.analytics_owner where singleton;
  perform pg_catalog.set_config('request.jwt.claim.sub','',true);
  perform pg_catalog.set_config('request.jwt.claims','{}',true);
  if orynin_private.has_confirmed_member_email() then raise exception 'Unauthenticated confirmation check failed'; end if;
  perform pg_catalog.set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
  if orynin_private.has_confirmed_member_email() then raise exception 'Unknown user confirmation check failed'; end if;
  perform pg_catalog.set_config('request.jwt.claim.sub',own::text,true);
  if not orynin_private.has_confirmed_member_email() then raise exception 'Owner confirmation check failed'; end if;
  perform pg_catalog.set_config('request.jwt.claim.sub','',true);
  if pg_catalog.has_column_privilege('authenticated','public.orynin_profiles','membership','UPDATE')
     or pg_catalog.has_column_privilege('authenticated','public.orynin_profiles','membership','INSERT')
  then raise exception 'Membership column must not be writable by users'; end if;
end $verify$;
notify pgrst,'reload schema';
commit;
select 'Автоматичну реєстрацію активовано' as status,
  (select count(*) from public.orynin_profiles where membership='approved') as approved,
  (select count(*) from public.orynin_profiles where membership='pending') as pending,
  (select count(*) from public.orynin_profiles where membership='suspended') as suspended;
