-- Run once in the my-orynin Supabase SQL Editor as postgres.
-- No existing account, email, membership, profile or statistic is changed.
begin;
do $$
begin
  if (select count(*) from orynin_private.analytics_owner where singleton) <> 1 then
    raise exception 'Activate the owner analytics panel first';
  end if;
end $$;

create or replace function orynin_private.require_member_owner()
returns void language plpgsql stable security definer set search_path='' as $$
begin
  if auth.uid() is null or not exists (
    select 1 from orynin_private.analytics_owner where singleton and user_id=auth.uid()
  ) then raise exception 'Owner access required' using errcode='42501'; end if;
end $$;
revoke all on function orynin_private.require_member_owner() from public,anon,authenticated;

create or replace function public.orynin_owner_members(p_scope text default 'all',p_query text default '',p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
  perform orynin_private.require_member_owner();
  if p_scope is null or p_scope not in ('all','pending','approved','suspended','incomplete','unconfirmed')
    or p_query is null or char_length(p_query)>120 or p_offset is null or p_offset<0 or p_offset>1000000
  then raise exception 'Invalid member search' using errcode='22023'; end if;
  with members as (
    select u.id, u.email, p.display_name, u.created_at, u.email_confirmed_at,
      case when u.raw_user_meta_data->>'orynin_village' in
        ('orynin','adamivka','dobrovillia','zalissia-pershe','kadyivtsi','kizia','niverka','novovolodymyrivka','paraivka','pidpylippia','podoliany','pryvorottia','ripyntsi','surzha','teklivka','chornokozyntsi','shustivtsi','outside')
        then u.raw_user_meta_data->>'orynin_village' else null end as village,
      case when p.membership is not null then p.membership::text
        when u.email_confirmed_at is null then 'unconfirmed' else 'incomplete' end as status,
      (u.id=auth.uid() or exists(select 1 from orynin_private.initiative_admins a where a.user_id=u.id)) as protected_account
    from auth.users u left join public.orynin_profiles p on p.id=u.id
  ), filtered as (
    select * from members where (p_scope='all' or status=p_scope)
      and (btrim(p_query)='' or strpos(lower(coalesce(email,'')),lower(btrim(p_query)))>0
        or strpos(lower(coalesce(display_name,'')),lower(btrim(p_query)))>0)
  ), page as (
    select * from filtered order by case status when 'pending' then 0 when 'incomplete' then 1 when 'unconfirmed' then 2 else 3 end,created_at desc,id
    offset p_offset limit 31
  )
  select coalesce(jsonb_agg(to_jsonb(page) order by case status when 'pending' then 0 when 'incomplete' then 1 when 'unconfirmed' then 2 else 3 end,created_at desc,id),'[]'::jsonb) into result from page;
  return result;
end $$;
revoke all on function public.orynin_owner_members(text,text,integer) from public,anon,authenticated;
grant execute on function public.orynin_owner_members(text,text,integer) to authenticated;

create or replace function public.orynin_owner_moderate_member(p_id uuid,p_expected text,p_status text)
returns text language plpgsql security definer set search_path='' as $$
declare current_status text;
begin
  perform orynin_private.require_member_owner();
  if p_id is null or p_id=auth.uid() or exists(select 1 from orynin_private.initiative_admins a where a.user_id=p_id) then
    raise exception 'Protected account' using errcode='42501'; end if;
  if p_expected is null or p_status is null
    or not ((p_expected='pending' and p_status in ('approved','suspended'))
      or (p_expected='approved' and p_status='suspended')
      or (p_expected='suspended' and p_status='approved'))
  then raise exception 'Invalid moderation' using errcode='22023'; end if;
  if p_status='approved' and not exists(select 1 from auth.users u where u.id=p_id and u.email_confirmed_at is not null) then
    raise exception 'Email must be confirmed first' using errcode='22023'; end if;
  select membership::text into current_status from public.orynin_profiles where id=p_id for update;
  if not found or current_status is distinct from p_expected then
    raise exception 'Status changed; refresh and retry' using errcode='40001'; end if;
  -- Literal assignments work with either a text or enum membership column.
  if p_status='approved' then
    update public.orynin_profiles set membership='approved' where id=p_id;
  else
    update public.orynin_profiles set membership='suspended' where id=p_id;
  end if;
  return p_status;
end $$;
revoke all on function public.orynin_owner_moderate_member(uuid,text,text) from public,anon,authenticated;
grant execute on function public.orynin_owner_moderate_member(uuid,text,text) to authenticated;

-- Queue only a pending membership request, not every signup or incomplete profile.
-- No email address, name or account identifier leaves Supabase via the notification RPC.
create table if not exists orynin_private.member_mail_queue (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid unique references public.orynin_profiles(id) on delete cascade,
  queued_at timestamptz not null default now(),
  sent_at timestamptz
);
create table if not exists orynin_private.member_mail_config (
  singleton boolean primary key default true check(singleton),
  token_hash text not null check(token_hash ~ '^[0-9a-f]{64}$')
);
alter table orynin_private.member_mail_queue enable row level security;
alter table orynin_private.member_mail_config enable row level security;
revoke all on orynin_private.member_mail_queue,orynin_private.member_mail_config from public,anon,authenticated;
create or replace function orynin_private.enqueue_member_mail()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  if new.membership='pending' then
    insert into orynin_private.member_mail_queue(profile_id) values(new.id)
      on conflict(profile_id) do nothing;
  end if;
  return new;
end $$;
revoke all on function orynin_private.enqueue_member_mail() from public,anon,authenticated;
drop trigger if exists orynin_member_mail_enqueue on public.orynin_profiles;
create trigger orynin_member_mail_enqueue after insert on public.orynin_profiles
  for each row execute function orynin_private.enqueue_member_mail();
insert into orynin_private.member_mail_queue(profile_id)
  select id from public.orynin_profiles where membership='pending' on conflict(profile_id) do nothing;

create or replace function orynin_private.require_member_mail_token(p_token text)
returns void language plpgsql stable security definer set search_path='' as $$
begin
  if p_token is null or length(p_token)<>64 or p_token !~ '^[0-9a-f]{64}$'
    or not exists(select 1 from orynin_private.member_mail_config c where singleton
      and c.token_hash=pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p_token,'UTF8')),'hex'))
  then raise exception 'Not allowed' using errcode='42501'; end if;
end $$;
revoke all on function orynin_private.require_member_mail_token(text) from public,anon,authenticated;
create or replace function public.orynin_member_mail_poll(p_token text)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  perform orynin_private.require_member_mail_token(p_token);
  return (select coalesce(jsonb_agg(q.id order by q.queued_at,q.id),'[]'::jsonb)
    from (select m.id,m.queued_at from orynin_private.member_mail_queue m
      join public.orynin_profiles p on p.id=m.profile_id
      where m.sent_at is null and p.membership='pending'
      order by m.queued_at,m.id limit 20) q);
end $$;
create or replace function public.orynin_member_mail_ack(p_token text,p_ids uuid[])
returns integer language plpgsql security definer set search_path='' as $$
declare n integer;
begin
  perform orynin_private.require_member_mail_token(p_token);
  if p_ids is null or cardinality(p_ids) not between 1 and 20 then
    raise exception 'Invalid batch' using errcode='22023'; end if;
  update orynin_private.member_mail_queue set sent_at=now() where id=any(p_ids) and sent_at is null;
  get diagnostics n=row_count; return n;
end $$;
revoke all on function public.orynin_member_mail_poll(text),public.orynin_member_mail_ack(text,uuid[]) from public,anon,authenticated;
grant execute on function public.orynin_member_mail_poll(text),public.orynin_member_mail_ack(text,uuid[]) to anon;

-- Fail closed: anonymous, random authenticated and valid owner are tested.
do $verify$
declare own uuid; other uuid := gen_random_uuid(); rows jsonb;
begin
  select user_id into strict own from orynin_private.analytics_owner where singleton;
  perform set_config('request.jwt.claim.sub','',true);
  perform set_config('request.jwt.claims','{}',true);
  begin
    perform public.orynin_owner_members('all','',0);
    raise exception 'Security check failed: anonymous access';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',other::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',other)::text,true);
  begin
    perform public.orynin_owner_members('all','',0);
    raise exception 'Security check failed: non-owner list';
  exception when insufficient_privilege then null; end;
  begin
    perform public.orynin_owner_moderate_member(own,'approved','suspended');
    raise exception 'Security check failed: non-owner update';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',own::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',own)::text,true);
  rows:=public.orynin_owner_members('all','',0);
  if jsonb_typeof(rows) is distinct from 'array' then raise exception 'Owner list failed'; end if;
  begin
    perform public.orynin_owner_moderate_member(own,'approved','suspended');
    raise exception 'Security check failed: owner can block self';
  exception when insufficient_privilege then null; end;
  begin
    perform public.orynin_member_mail_poll(repeat('0',64));
    raise exception 'Security check failed: invalid mail token';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub','',true);
  perform set_config('request.jwt.claims','{}',true);
end $verify$;
notify pgrst,'reload schema';
commit;
select 'Керування користувачами активовано' as status,
  (select count(*) from auth.users) as accounts,
  (select count(*) from public.orynin_profiles where membership='pending') as pending_requests,
  (select count(*) from orynin_private.member_mail_config) as email_configured;
