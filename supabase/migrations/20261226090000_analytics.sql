-- Privacy-conscious daily traffic counters for My Orynin.
-- Apply manually in Supabase SQL Editor as project owner. No public stats read access.
begin;
create schema if not exists orynin_private;
create table if not exists orynin_private.analytics_browsers (
  visit_date date not null,
  browser_id uuid not null,
  views integer not null check (views between 1 and 120),
  primary key (visit_date, browser_id)
);
create table if not exists orynin_private.analytics_daily (
  visit_date date primary key,
  unique_browsers bigint not null default 0,
  pageviews bigint not null default 0
);
create table if not exists orynin_private.analytics_pages (
  visit_date date not null,
  page text not null check (page in ('home','history','community','market','education','projects','events','library','chat')),
  pageviews bigint not null default 0,
  primary key (visit_date, page)
);
alter table orynin_private.analytics_browsers enable row level security;
alter table orynin_private.analytics_daily enable row level security;
alter table orynin_private.analytics_pages enable row level security;
revoke all on table orynin_private.analytics_browsers, orynin_private.analytics_daily, orynin_private.analytics_pages from public, anon, authenticated;

create or replace function public.orynin_record_visit(p_browser uuid, p_page text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_day date := (now() at time zone 'Europe/Kyiv')::date;
  v_count integer;
begin
  if p_browser is null or p_page is null or p_page not in
    ('home','history','community','market','education','projects','events','library','chat')
    then return; end if;

  -- Keep only recent random IDs. Aggregates are retained without identifying tokens.
  delete from orynin_private.analytics_browsers where visit_date < v_day - 1;

  -- Limit a single browser token to 120 counted views/day; this is not bot-proof.
  insert into orynin_private.analytics_browsers as b (visit_date,browser_id,views)
    values (v_day,p_browser,1)
    on conflict (visit_date,browser_id) do update set views=b.views+1
    where b.views < 120
    returning views into v_count;
  if not found then return; end if;

  insert into orynin_private.analytics_daily as d (visit_date,unique_browsers,pageviews)
    values (v_day,case when v_count=1 then 1 else 0 end,1)
    on conflict (visit_date) do update
    set unique_browsers=d.unique_browsers+excluded.unique_browsers,
        pageviews=d.pageviews+1;

  insert into orynin_private.analytics_pages as p (visit_date,page,pageviews)
    values (v_day,p_page,1)
    on conflict (visit_date,page) do update set pageviews=p.pageviews+1;
end;
$$;
revoke all on function public.orynin_record_visit(uuid,text) from public, anon, authenticated;
grant execute on function public.orynin_record_visit(uuid,text) to anon, authenticated;
notify pgrst, 'reload schema';
commit;
