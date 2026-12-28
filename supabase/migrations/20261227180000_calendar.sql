-- My Orynin community calendar. Apply as postgres in Supabase SQL Editor.
-- Only new calendar tables/functions are created. Existing accounts, chat,
-- initiatives, analytics, policies and membership status are not changed.
begin;
create table if not exists orynin_private.calendar_editors (
  user_id uuid primary key references auth.users(id) on delete cascade
);
create table if not exists orynin_private.calendar_events (
  id uuid primary key default gen_random_uuid(),
  author_id uuid references auth.users(id) on delete set null,
  client_key uuid not null,
  event_date date not null check (event_date between date '2026-01-01' and date '2099-12-31'),
  event_time time without time zone,
  village text not null check(village in ('all','orynin','adamivka','dobrovillia','zalissia-pershe','kadyivtsi','kizia','niverka','novovolodymyrivka','paraivka','pidpylippia','podoliany','pryvorottia','ripyntsi','surzha','teklivka','chornokozyntsi','shustivtsi')),
  category text not null check(category in ('culture','community','education','memory','other')),
  title text not null check(char_length(btrim(title)) between 3 and 120),
  body text not null default '' check(char_length(body)<=1000),
  venue text not null default '' check(char_length(venue)<=160),
  status text not null default 'pending' check(status in ('pending','published','archived')),
  created_at timestamptz not null default now(),
  unique(author_id,client_key)
);
create index if not exists calendar_events_public_date on orynin_private.calendar_events(event_date,status);
alter table orynin_private.calendar_events enable row level security;
alter table orynin_private.calendar_editors enable row level security;
revoke all on orynin_private.calendar_events,orynin_private.calendar_editors from public,anon,authenticated;
create or replace function orynin_private.calendar_can_submit()
returns boolean language sql stable security definer set search_path='' as $$
  select auth.uid() is not null and exists(
    select 1 from public.orynin_profiles p where p.id=auth.uid() and p.membership='approved'
  );
$$;
create or replace function orynin_private.calendar_is_editor()
returns boolean language sql stable security definer set search_path='' as $$
  select orynin_private.calendar_can_submit() and (
    exists(select 1 from orynin_private.analytics_owner a where a.singleton and a.user_id=auth.uid())
    or exists(select 1 from orynin_private.calendar_editors a where a.user_id=auth.uid())
  );
$$;
revoke all on function orynin_private.calendar_can_submit(),orynin_private.calendar_is_editor() from public,anon,authenticated;
create or replace function public.orynin_calendar_list(p_start date,p_end date,p_scope text default 'public')
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  u uuid:=auth.uid();
  editor boolean:=orynin_private.calendar_is_editor();
  allowed boolean:=orynin_private.calendar_can_submit();
  rows jsonb;
begin
  if p_start is null or p_end is null or p_end<p_start or p_end-p_start>93 or p_start<date '2026-01-01' or p_end>date '2099-12-31' then
    raise exception 'invalid date interval' using errcode='22023';
  end if;
  if p_scope is null or p_scope not in ('public','mine','moderation') then raise exception 'invalid scope' using errcode='22023'; end if;
  if p_scope='moderation' and not editor then raise exception 'editor required' using errcode='42501'; end if;
  if p_scope='mine' and u is null then raise exception 'sign-in required' using errcode='42501'; end if;
  select coalesce(jsonb_agg(to_jsonb(q) order by q.date,q.event_time nulls first,q.id),'[]'::jsonb) into rows
  from (
    select e.id,e.event_date as date,e.event_time,e.village,e.category,e.title,e.body,e.venue,e.status
    from orynin_private.calendar_events e
    where e.event_date between p_start and p_end and (
      (p_scope='public' and e.status='published') or
      (p_scope='mine' and e.author_id=u) or
      (p_scope='moderation' and editor)
    )
    order by e.event_date,e.event_time nulls first,e.id
    limit 501
  ) q;
  return jsonb_build_object('items',rows,'signed_in',u is not null,'can_submit',allowed,'is_editor',editor);
end;
$$;
create or replace function public.orynin_calendar_submit(p_date date,p_time time without time zone,p_village text,p_category text,p_title text,p_body text,p_venue text,p_client_key uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); result uuid; editor boolean:=orynin_private.calendar_is_editor();
begin
  if not orynin_private.calendar_can_submit() then raise exception 'active profile required' using errcode='42501'; end if;
  if p_date is null or p_date<(now() at time zone 'Europe/Kyiv')::date or p_date>(now() at time zone 'Europe/Kyiv')::date+730 or p_client_key is null then
    raise exception 'invalid date or key' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(u::text,8629));
  select id into result from orynin_private.calendar_events where author_id=u and client_key=p_client_key;
  if result is not null then return result; end if;
  if (select count(*) from orynin_private.calendar_events where author_id=u and created_at>now()-interval '1 day')>=20 then
    raise exception 'daily submission limit' using errcode='P0001';
  end if;
  insert into orynin_private.calendar_events(author_id,client_key,event_date,event_time,village,category,title,body,venue,status)
  values(u,p_client_key,p_date,p_time,p_village,p_category,btrim(p_title),btrim(coalesce(p_body,'')),btrim(coalesce(p_venue,'')),case when editor then 'published' else 'pending' end)
  returning id into result;
  return result;
end;
$$;
create or replace function public.orynin_calendar_moderate(p_id uuid,p_expected text,p_status text)
returns uuid language plpgsql security definer set search_path='' as $$
declare result uuid;
begin
  if not orynin_private.calendar_is_editor() then raise exception 'editor required' using errcode='42501'; end if;
  if p_status is null or p_status not in ('published','archived') then raise exception 'invalid status' using errcode='22023'; end if;
  update orynin_private.calendar_events set status=p_status where id=p_id and status=p_expected returning id into result;
  if result is null then raise exception 'event changed; refresh' using errcode='40001'; end if;
  return result;
end;
$$;
revoke all on function public.orynin_calendar_list(date,date,text),public.orynin_calendar_submit(date,time without time zone,text,text,text,text,text,uuid),public.orynin_calendar_moderate(uuid,text,text) from public,anon,authenticated;
grant execute on function public.orynin_calendar_list(date,date,text) to anon,authenticated;
grant execute on function public.orynin_calendar_submit(date,time without time zone,text,text,text,text,text,uuid),public.orynin_calendar_moderate(uuid,text,text) to authenticated;
commit;
notify pgrst,'reload schema';
select 'Календар громади активовано' as status;
