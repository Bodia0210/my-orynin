-- Owner-only analytics. No account identifiers or secret keys in this file.
-- Apply as postgres. Owner enrollment is deliberately separate.
begin;
create table if not exists orynin_private.analytics_owner (
  singleton boolean primary key default true check (singleton),
  user_id uuid not null unique references auth.users(id) on delete cascade
);
alter table orynin_private.analytics_owner enable row level security;
revoke all on orynin_private.analytics_owner from public,anon,authenticated;

create table if not exists orynin_private.analytics_villages (
  visit_date date not null,
  village text not null check (village in ('orynin','adamivka','dobrovillia','zalissia-pershe','kadyivtsi','kizia','niverka','novovolodymyrivka','paraivka','pidpylippia','podoliany','pryvorottia','ripyntsi','surzha','teklivka','chornokozyntsi','shustivtsi')),
  pageviews bigint not null default 0,
  primary key (visit_date,village)
);
alter table orynin_private.analytics_villages enable row level security;
revoke all on orynin_private.analytics_villages from public,anon,authenticated;

-- Village views also count ONCE under community and once in the daily totals.
-- Preserve the old recording RPC and its existing data. Same browser-day cap.
create or replace function public.orynin_record_village_visit(p_browser uuid, p_village text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_day date := (now() at time zone 'Europe/Kyiv')::date; v_count integer;
begin
  if p_browser is null or p_village is null or p_village not in
    ('orynin','adamivka','dobrovillia','zalissia-pershe','kadyivtsi','kizia','niverka','novovolodymyrivka','paraivka','pidpylippia','podoliany','pryvorottia','ripyntsi','surzha','teklivka','chornokozyntsi','shustivtsi')
  then return; end if;
  delete from orynin_private.analytics_browsers where visit_date < v_day - 1;
  insert into orynin_private.analytics_browsers as b (visit_date,browser_id,views)
    values(v_day,p_browser,1)
    on conflict (visit_date,browser_id) do update set views=b.views+1
    where b.views<120 returning views into v_count;
  if not found then return; end if;
  insert into orynin_private.analytics_daily as d (visit_date,unique_browsers,pageviews)
    values(v_day,case when v_count=1 then 1 else 0 end,1)
    on conflict (visit_date) do update set unique_browsers=d.unique_browsers+excluded.unique_browsers,pageviews=d.pageviews+1;
  insert into orynin_private.analytics_pages as p (visit_date,page,pageviews)
    values(v_day,'community',1) on conflict(visit_date,page) do update set pageviews=p.pageviews+1;
  insert into orynin_private.analytics_villages as v (visit_date,village,pageviews)
    values(v_day,p_village,1) on conflict(visit_date,village) do update set pageviews=v.pageviews+1;
end; $$;
revoke all on function public.orynin_record_village_visit(uuid,text) from public,anon,authenticated;
grant execute on function public.orynin_record_village_visit(uuid,text) to anon,authenticated;

-- Only the designated owner can read. No author IDs, email addresses or raw identifiers returned.
create or replace function orynin_private.owner_analytics_report(p_days integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_end date := (now() at time zone 'Europe/Kyiv')::date; v_start date;
begin
  if auth.uid() is null or not exists (
    select 1 from orynin_private.analytics_owner where singleton and user_id=auth.uid()
  ) then raise exception 'Owner access required' using errcode='42501'; end if;
  if p_days is null or p_days not in (1,7,30,365) then
    raise exception 'Invalid reporting period' using errcode='22023';
  end if;
  v_start := v_end-(p_days-1);
  return jsonb_build_object(
    'start_date',v_start,'end_date',v_end,
    'first_date',(select min(visit_date) from orynin_private.analytics_daily),
    'browser_days',(select coalesce(sum(unique_browsers),0) from orynin_private.analytics_daily where visit_date between v_start and v_end),
    'pageviews',(select coalesce(sum(pageviews),0) from orynin_private.analytics_daily where visit_date between v_start and v_end),
    'daily',(select coalesce(jsonb_agg(to_jsonb(x) order by x.visit_date),'[]'::jsonb)
      from (select v_start + days.n as visit_date,coalesce(d.unique_browsers,0) as browsers,coalesce(d.pageviews,0) as pageviews
        from generate_series(0,p_days-1) as days(n) left join orynin_private.analytics_daily d on d.visit_date=v_start+days.n) x),
    'sections',(select coalesce(jsonb_agg(to_jsonb(x) order by x.pageviews desc,x.page),'[]'::jsonb)
      from (select p.page,sum(p.pageviews) as pageviews from orynin_private.analytics_pages p
        where p.visit_date between v_start and v_end group by p.page) x),
    'villages',(select coalesce(jsonb_agg(to_jsonb(x) order by x.pageviews desc,x.village),'[]'::jsonb)
      from (select v.village,sum(v.pageviews) as pageviews from orynin_private.analytics_villages v
        where v.visit_date between v_start and v_end group by v.village) x),
    'registered',(select count(*) from auth.users),
    'approved_members',(select count(*) from public.orynin_profiles where membership='approved'),
    'pending_members',(select count(*) from public.orynin_profiles where membership='pending'),
    'pending_initiatives',(select count(*) from orynin_private.initiatives where status='pending'),
    'initiative_titles',(select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc),'[]'::jsonb)
      from (select title,created_at from orynin_private.initiatives where status='pending' order by created_at desc,id desc limit 20) x)
  );
end; $$;
revoke all on function orynin_private.owner_analytics_report(integer) from public,anon,authenticated;
grant usage on schema orynin_private to authenticated;
grant execute on function orynin_private.owner_analytics_report(integer) to authenticated;
-- Invoker wrapper; only the private function can read the protected tables and it checks auth.uid().
create or replace function public.orynin_owner_analytics(p_days integer default 7)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select orynin_private.owner_analytics_report(p_days)
$$;
revoke all on function public.orynin_owner_analytics(integer) from public,anon,authenticated;
grant execute on function public.orynin_owner_analytics(integer) to authenticated;
notify pgrst, 'reload schema';
commit;
