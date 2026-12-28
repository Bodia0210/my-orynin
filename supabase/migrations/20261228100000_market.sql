-- My Orynin: public marketplace with shared, authenticated publications.
-- Apply once in the project's Supabase SQL Editor as postgres.
-- No changes to existing members, chat, initiatives, calendar or analytics.
begin;
do $preflight$
begin
  if to_regclass('public.orynin_profiles') is null or to_regclass('orynin_private.analytics_owner') is null then
    raise exception 'Existing community profiles and owner configuration are required';
  end if;
  if not exists(select 1 from orynin_private.analytics_owner where singleton) then
    raise exception 'Community owner is not configured';
  end if;
end $preflight$;

-- Canonical service area: ["all"] or a distinct subset of the 17 village IDs.
create or replace function orynin_private.market_villages(p_ids text[])
returns text[] language plpgsql immutable set search_path='' as $$
declare
  allowed constant text[]:=array['orynin','adamivka','dobrovillia','zalissia-pershe','kadyivtsi','kizia','niverka','novovolodymyrivka','paraivka','pidpylippia','podoliany','pryvorottia','ripyntsi','surzha','teklivka','chornokozyntsi','shustivtsi'];
  cleaned text[];
begin
  if p_ids is null or array_ndims(p_ids) is distinct from 1 or cardinality(p_ids) not between 1 and 17
      or array_position(p_ids,null) is not null then
    raise exception 'Choose at least one valid village' using errcode='22023';
  end if;
  if p_ids=array['all']::text[] then return p_ids; end if;
  if not (p_ids <@ allowed) then raise exception 'Unknown village' using errcode='22023'; end if;
  select array_agg(v order by ord) into cleaned from unnest(allowed) with ordinality a(v,ord) where v=any(p_ids);
  if cardinality(cleaned)<>cardinality(p_ids) then raise exception 'Duplicate village' using errcode='22023'; end if;
  if cardinality(cleaned)=17 then return array['all']::text[]; end if;
  return cleaned;
end $$;

create table if not exists orynin_private.market_listings (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.orynin_profiles(id) on delete cascade,
  client_key uuid not null,
  category text not null check(category in ('goods','food','services','jobs','housing','other')),
  title text not null check(char_length(btrim(title)) between 3 and 120),
  price text not null default '' check(char_length(price)<=80),
  body text not null check(char_length(btrim(body)) between 3 and 2000),
  contact text not null default '' check(char_length(contact)<=160),
  village_ids text[] not null check(village_ids=orynin_private.market_villages(village_ids)),
  status text not null default 'published' check(status in ('published','withdrawn','hidden')),
  version integer not null default 1 check(version>0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(author_id,client_key)
);
create index if not exists market_listings_public on orynin_private.market_listings(created_at desc,id desc) where status='published';
create index if not exists market_listings_author on orynin_private.market_listings(author_id,created_at desc);
create index if not exists market_listings_villages on orynin_private.market_listings using gin(village_ids);
alter table orynin_private.market_listings enable row level security;
revoke all on table orynin_private.market_listings from public,anon,authenticated;
revoke all on function orynin_private.market_villages(text[]) from public,anon,authenticated;

create or replace function orynin_private.market_can_publish()
returns boolean language sql stable security definer set search_path='' as $$
  select exists(
    select 1 from public.orynin_profiles p join auth.users u on u.id=p.id
    where p.id=auth.uid() and p.membership='approved' and u.email_confirmed_at is not null
  );
$$;
create or replace function orynin_private.market_is_admin()
returns boolean language sql stable security definer set search_path='' as $$
  select orynin_private.market_can_publish() and exists(
    select 1 from orynin_private.analytics_owner a where a.singleton and a.user_id=auth.uid()
  );
$$;
revoke all on function orynin_private.market_can_publish(),orynin_private.market_is_admin() from public,anon,authenticated;

-- No author account IDs, email addresses or private profile details are returned.
-- An optional contact is supplied explicitly by the author for public display.
create or replace function public.orynin_market_list(p_scope text default 'public',p_category text default 'all',p_village text default 'all',p_query text default '',p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  u uuid:=auth.uid();
  allowed boolean:=orynin_private.market_can_publish();
  admin boolean:=orynin_private.market_is_admin();
  keyword text:=btrim(coalesce(p_query,''));
  rows jsonb;
begin
  if p_scope is null or p_scope not in ('public','mine','moderation')
      or p_category is null or p_category not in ('all','goods','food','services','jobs','housing','other')
      or p_village is null or p_offset is null or p_offset<0 or p_offset>5000 or char_length(keyword)>120 then
    raise exception 'Invalid list filters' using errcode='22023';
  end if;
  if p_village<>'all' then perform orynin_private.market_villages(array[p_village]); end if;
  if p_scope='mine' and u is null then raise exception 'Sign in required' using errcode='42501'; end if;
  if p_scope='moderation' and not admin then raise exception 'Owner required' using errcode='42501'; end if;
  select coalesce(jsonb_agg(to_jsonb(q) order by q.created_at desc,q.id desc),'[]'::jsonb) into rows
  from (
    select l.id,l.category,l.title,l.price,l.body,l.contact,l.village_ids,l.status,l.version,l.created_at,l.updated_at,
      p.display_name as author_name, coalesce(l.author_id=u,false) as is_mine,
      case when p_scope='moderation' then p.membership='approved' else null end as author_active
    from orynin_private.market_listings l join public.orynin_profiles p on p.id=l.author_id
    where (
      (p_scope='public' and l.status='published' and p.membership='approved')
      or (p_scope='mine' and l.author_id=u)
      or (p_scope='moderation' and admin)
    )
    and (p_category='all' or l.category=p_category)
    and (p_village='all' or l.village_ids @> array['all']::text[] or l.village_ids @> array[p_village])
    and (keyword='' or strpos(lower(l.title),lower(keyword))>0 or strpos(lower(l.body),lower(keyword))>0)
    order by l.created_at desc,l.id desc limit 21 offset p_offset
  ) q;
  return jsonb_build_object('items',rows,'signed_in',u is not null,'can_publish',allowed,'is_admin',admin);
end $$;

create or replace function public.orynin_market_create(p_category text,p_title text,p_price text,p_body text,p_contact text,p_villages text[],p_client_key uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); result uuid; village_ids text[];
begin
  if not orynin_private.market_can_publish() then raise exception 'Active confirmed profile required' using errcode='42501'; end if;
  if p_client_key is null then raise exception 'Missing client key' using errcode='22023'; end if;
  village_ids:=orynin_private.market_villages(p_villages);
  perform pg_advisory_xact_lock(hashtextextended(u::text,917483));
  select id into result from orynin_private.market_listings where author_id=u and client_key=p_client_key;
  if result is not null then return result; end if;
  if (select count(*) from orynin_private.market_listings where author_id=u and created_at>=now()-interval '1 day')>=10
    or (select count(*) from orynin_private.market_listings where author_id=u and status='published')>=50 then
    raise exception 'Listing limit reached' using errcode='P0001';
  end if;
  insert into orynin_private.market_listings(author_id,client_key,category,title,price,body,contact,village_ids)
    values(u,p_client_key,p_category,btrim(p_title),btrim(coalesce(p_price,'')),btrim(p_body),btrim(coalesce(p_contact,'')),village_ids)
    returning id into result;
  return result;
end $$;

create or replace function public.orynin_market_edit(p_id uuid,p_expected integer,p_category text,p_title text,p_price text,p_body text,p_contact text,p_villages text[])
returns uuid language plpgsql security definer set search_path='' as $$
declare result uuid; vs text[];
begin
  if not orynin_private.market_can_publish() then raise exception 'Active confirmed profile required' using errcode='42501'; end if;
  vs:=orynin_private.market_villages(p_villages);
  update orynin_private.market_listings set category=p_category,title=btrim(p_title),price=btrim(coalesce(p_price,'')),
    body=btrim(p_body),contact=btrim(coalesce(p_contact,'')),village_ids=vs,version=version+1,updated_at=now()
    where id=p_id and author_id=auth.uid() and status='published' and version=p_expected returning id into result;
  if result is null then raise exception 'Listing unavailable, changed or not yours' using errcode='42501'; end if;
  return result;
end $$;

-- Withdrawn and moderated listings are never exposed in the public feed.
-- Ordinary users cannot undo moderator actions; the owner can restore hidden listings.
create or replace function public.orynin_market_change_status(p_id uuid,p_expected integer,p_action text)
returns uuid language plpgsql security definer set search_path='' as $$
declare result uuid;
begin
  if not orynin_private.market_can_publish() then raise exception 'Active confirmed profile required' using errcode='42501'; end if;
  if p_action='withdraw' then
    update orynin_private.market_listings set status='withdrawn',version=version+1,updated_at=now()
      where id=p_id and author_id=auth.uid() and status='published' and version=p_expected returning id into result;
  elsif p_action='hide' and orynin_private.market_is_admin() then
    update orynin_private.market_listings set status='hidden',version=version+1,updated_at=now()
      where id=p_id and status='published' and version=p_expected returning id into result;
  elsif p_action='restore' and orynin_private.market_is_admin() then
    update orynin_private.market_listings set status='published',version=version+1,updated_at=now()
      where id=p_id and status='hidden' and version=p_expected returning id into result;
  else raise exception 'Action not permitted' using errcode='42501';
  end if;
  if result is null then raise exception 'Listing unavailable or changed' using errcode='40001'; end if;
  return result;
end $$;
revoke all on function public.orynin_market_list(text,text,text,text,integer),
  public.orynin_market_create(text,text,text,text,text,text[],uuid),
  public.orynin_market_edit(uuid,integer,text,text,text,text,text,text[]),
  public.orynin_market_change_status(uuid,integer,text) from public,anon,authenticated;
grant execute on function public.orynin_market_list(text,text,text,text,integer) to anon,authenticated;
grant execute on function public.orynin_market_create(text,text,text,text,text,text[],uuid),
  public.orynin_market_edit(uuid,integer,text,text,text,text,text,text[]),
  public.orynin_market_change_status(uuid,integer,text) to authenticated;

-- Fail closed; verify public reading and restricted writes before committing.
do $verify$
begin
  if not pg_catalog.has_function_privilege('anon','public.orynin_market_list(text,text,text,text,integer)','EXECUTE')
    or pg_catalog.has_function_privilege('anon','public.orynin_market_create(text,text,text,text,text,text[],uuid)','EXECUTE')
    or pg_catalog.has_function_privilege('anon','public.orynin_market_edit(uuid,integer,text,text,text,text,text,text[])','EXECUTE')
    or pg_catalog.has_function_privilege('anon','public.orynin_market_change_status(uuid,integer,text)','EXECUTE')
    or pg_catalog.has_table_privilege('anon','orynin_private.market_listings','SELECT')
    or pg_catalog.has_table_privilege('authenticated','orynin_private.market_listings','SELECT')
    or pg_catalog.has_table_privilege('authenticated','orynin_private.market_listings','INSERT')
    or pg_catalog.has_table_privilege('authenticated','orynin_private.market_listings','UPDATE')
    or pg_catalog.has_table_privilege('authenticated','orynin_private.market_listings','DELETE') then
      raise exception 'Marketplace permissions check failed';
  end if;
  if orynin_private.market_villages(array['kizia','orynin'])<>array['orynin','kizia'] or
     orynin_private.market_villages(array['all'])<>array['all'] then
    raise exception 'Village normalization failed';
  end if;
  begin
    perform orynin_private.market_villages(array['all','orynin']);
    raise exception 'Unexpected mixed all-villages selection';
  exception when sqlstate '22023' then null; end;
  perform pg_catalog.set_config('request.jwt.claim.sub','',true);
  perform pg_catalog.set_config('request.jwt.claims','{}',true);
  if orynin_private.market_can_publish() or orynin_private.market_is_admin() then raise exception 'Anonymous permission check failed'; end if;
  if (public.orynin_market_list()->>'signed_in')::boolean then raise exception 'Anonymous market list failed'; end if;
end $verify$;
notify pgrst,'reload schema';
commit;
select 'Спільний ринок активовано' as status,
       (select count(*) from orynin_private.market_listings where status='published') as published;
