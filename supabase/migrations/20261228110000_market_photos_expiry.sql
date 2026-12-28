-- My Orynin marketplace: date ranges, optional compressed photographs and automatic public expiry.
-- Existing listings, accounts and other sections remain unchanged. Legacy entries without dates remain visible until edited.
-- Dates are inclusive and evaluated in Europe/Kyiv. Future offers are visible with the planned dates.
begin;
do $preflight$
begin
 if to_regclass('orynin_private.market_listings') is null or to_regprocedure('public.orynin_market_list(text,text,text,text,integer)') is null then
  raise exception 'Apply the original marketplace migration first';
 end if;
end $preflight$;

alter table orynin_private.market_listings
 add column if not exists valid_from date,
 add column if not exists valid_until date,
 add column if not exists photo_jpegs bytea[] not null default array[]::bytea[];
alter table orynin_private.market_listings add column if not exists photo_count integer generated always as (cardinality(photo_jpegs)) stored;
alter table orynin_private.market_listings drop constraint if exists market_valid_range;
alter table orynin_private.market_listings add constraint market_valid_range check(
 (valid_from is null and valid_until is null) or
 (valid_from is not null and valid_until is not null and isfinite(valid_from) and isfinite(valid_until) and valid_from<=valid_until)
);
alter table orynin_private.market_listings drop constraint if exists market_photo_count;
alter table orynin_private.market_listings add constraint market_photo_count check(photo_count between 0 and 3);
create index if not exists market_listings_expiry on orynin_private.market_listings(valid_until) where status='published';

create or replace function orynin_private.market_today()
returns date language sql stable set search_path='' as $$
 select (now() at time zone 'Europe/Kyiv')::date
$$;

create or replace function orynin_private.market_public_visible(p_status text,p_membership text,p_until date,p_today date)
returns boolean language sql immutable set search_path='' as $$
 select coalesce(p_status='published' and p_membership='approved' and (p_until is null or p_until>=p_today),false)
$$;

create or replace function orynin_private.market_check_dates(p_from date,p_until date)
returns void language plpgsql stable set search_path='' as $$
begin
 if p_from is null or p_until is null or not isfinite(p_from) or not isfinite(p_until)
  or p_from>p_until or p_until<orynin_private.market_today() then
  raise exception 'Invalid listing dates' using errcode='22023';
 end if;
end $$;

-- All photos are compressed to JPEG before submission. Limit 3, 150 KiB decoded each.
-- Validate sizes, encoding and JPEG markers independently of the browser.
create or replace function orynin_private.market_decode_photos(p_photos text[])
returns bytea[] language plpgsql immutable set search_path='' as $$
declare
 raw text; jpg bytea; n integer; result bytea[]:=array[]::bytea[];
begin
 if p_photos is null or cardinality(p_photos)>3 then
  raise exception 'Too many or invalid photos' using errcode='22023';
 end if;
 if cardinality(p_photos)=0 then return result; end if;
 if array_ndims(p_photos) is distinct from 1 or array_position(p_photos,null) is not null then
  raise exception 'Invalid photos' using errcode='22023';
 end if;
 foreach raw in array p_photos loop
  if char_length(raw)>204800 or raw !~ '^[A-Za-z0-9+/]+={0,2}$' then
   raise exception 'Invalid photo format or size' using errcode='22023';
  end if;
  jpg:=decode(raw,'base64'); n:=octet_length(jpg);
  if n<4 or n>153600 then raise exception 'Invalid photo size' using errcode='22023'; end if;
  if get_byte(jpg,0)<>255 or get_byte(jpg,1)<>216 or get_byte(jpg,n-2)<>255 or get_byte(jpg,n-1)<>217 then
   raise exception 'Invalid JPEG' using errcode='22023';
  end if;
  result:=array_append(result,jpg);
 end loop;
 return result;
end $$;
revoke all on function orynin_private.market_today(),orynin_private.market_public_visible(text,text,date,date),
  orynin_private.market_check_dates(date,date),orynin_private.market_decode_photos(text[]) from public,anon,authenticated;
revoke all on table orynin_private.market_listings from public,anon,authenticated;

create or replace function public.orynin_market_list(p_scope text default 'public',p_category text default 'all',p_village text default 'all',p_query text default '',p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
  u uuid:=auth.uid();
  allowed boolean:=orynin_private.market_can_publish();
  admin boolean:=orynin_private.market_is_admin();
  keyword text:=btrim(coalesce(p_query,''));
  rows jsonb;
  today date:=orynin_private.market_today();
begin
  if p_scope is null or p_scope not in ('public','mine','archive','moderation')
      or p_category is null or p_category not in ('all','goods','food','services','jobs','housing','other')
      or p_village is null or p_offset is null or p_offset<0 or p_offset>5000 or char_length(keyword)>120 then
    raise exception 'Invalid list filters' using errcode='22023';
  end if;
  if p_village<>'all' then perform orynin_private.market_villages(array[p_village]); end if;
  if p_scope in ('mine','archive') and u is null then raise exception 'Sign in required' using errcode='42501'; end if;
  if p_scope='moderation' and not admin then raise exception 'Owner required' using errcode='42501'; end if;
  select coalesce(jsonb_agg(to_jsonb(q) order by q.created_at desc,q.id desc),'[]'::jsonb) into rows
  from (
    select l.id,l.category,l.title,l.price,l.body,l.contact,l.village_ids,case when l.status='published' and l.valid_until<today then 'expired' else l.status end as status,l.version,l.created_at,l.updated_at,
      l.valid_from,l.valid_until,l.photo_count,
      p.display_name as author_name, coalesce(l.author_id=u,false) as is_mine,
      case when p_scope='moderation' then p.membership='approved' else null end as author_active
    from orynin_private.market_listings l join public.orynin_profiles p on p.id=l.author_id
    where (
      (p_scope='public' and orynin_private.market_public_visible(l.status,p.membership::text,l.valid_until,today))
      or (p_scope='mine' and l.author_id=u and l.status='published' and (l.valid_until is null or l.valid_until>=today))
      or (p_scope='archive' and l.author_id=u and (l.status<>'published' or l.valid_until<today))
      or (p_scope='moderation' and admin)
    )
    and (p_category='all' or l.category=p_category)
    and (p_village='all' or l.village_ids @> array['all']::text[] or l.village_ids @> array[p_village])
    and (keyword='' or strpos(lower(l.title),lower(keyword))>0 or strpos(lower(l.body),lower(keyword))>0)
    order by l.created_at desc,l.id desc limit 21 offset p_offset
  ) q;
  return jsonb_build_object('items',rows,'signed_in',u is not null,'can_publish',allowed,'is_admin',admin,'market_version',2,'today',today);
end $$;


-- Separate photo RPC avoids loading image bytes with every list/search.
-- No public access to expired, withdrawn, hidden or suspended-author listings.
create or replace function public.orynin_market_photos(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare photos bytea[]; result jsonb;
begin
 select l.photo_jpegs into photos from orynin_private.market_listings l
 join public.orynin_profiles p on p.id=l.author_id
 where l.id=p_id and (
  orynin_private.market_public_visible(l.status,p.membership::text,l.valid_until,orynin_private.market_today())
  or l.author_id=auth.uid() or orynin_private.market_is_admin()
 );
 if not found then raise exception 'Listing unavailable' using errcode='42501'; end if;
 select coalesce(jsonb_agg(replace(encode(jpg,'base64'),chr(10),'') order by ord),'[]'::jsonb)
 into result from unnest(photos) with ordinality a(jpg,ord);
 return result;
end $$;

create or replace function public.orynin_market_create_v2(p_category text,p_title text,p_price text,p_body text,p_contact text,p_villages text[],p_client_key uuid,p_valid_from date,p_valid_until date,p_photos text[])
returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); result uuid; vs text[]; pics bytea[];
begin
 if not orynin_private.market_can_publish() then raise exception 'Active confirmed profile required' using errcode='42501'; end if;
 if p_client_key is null then raise exception 'Missing client key' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtextextended(u::text,917483));
 select id into result from orynin_private.market_listings where author_id=u and client_key=p_client_key;
 if result is not null then return result; end if;
 perform orynin_private.market_check_dates(p_valid_from,p_valid_until);
 vs:=orynin_private.market_villages(p_villages);
 pics:=orynin_private.market_decode_photos(p_photos);
 if (select count(*) from orynin_private.market_listings where author_id=u and created_at>=now()-interval '1 day')>=10
   or (select count(*) from orynin_private.market_listings where author_id=u and status='published'
       and (valid_until is null or valid_until>=orynin_private.market_today()))>=50 then
  raise exception 'Listing limit reached' using errcode='P0001';
 end if;
 insert into orynin_private.market_listings(author_id,client_key,category,title,price,body,contact,village_ids,valid_from,valid_until,photo_jpegs)
 values(u,p_client_key,p_category,btrim(p_title),btrim(coalesce(p_price,'')),btrim(p_body),btrim(coalesce(p_contact,'')),vs,p_valid_from,p_valid_until,pics)
 returning id into result;
 return result;
end $$;

create or replace function public.orynin_market_edit_v2(p_id uuid,p_expected integer,p_category text,p_title text,p_price text,p_body text,p_contact text,p_villages text[],p_valid_from date,p_valid_until date,p_photos text[])
returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); result uuid; vs text[]; pics bytea[]; prior_until date;
begin
 if not orynin_private.market_can_publish() then raise exception 'Active confirmed profile required' using errcode='42501'; end if;
 perform orynin_private.market_check_dates(p_valid_from,p_valid_until);
 vs:=orynin_private.market_villages(p_villages);
 if p_photos is not null then pics:=orynin_private.market_decode_photos(p_photos); end if;
 perform pg_advisory_xact_lock(hashtextextended(u::text,917483));
 select valid_until into prior_until from orynin_private.market_listings
 where id=p_id and author_id=u and status='published' and version=p_expected for update;
 if not found then raise exception 'Listing unavailable, changed or not yours' using errcode='42501'; end if;
 if prior_until<orynin_private.market_today() and
   (select count(*) from orynin_private.market_listings where author_id=u and status='published'
       and (valid_until is null or valid_until>=orynin_private.market_today()))>=50 then
  raise exception 'Listing limit reached' using errcode='P0001';
 end if;
 update orynin_private.market_listings set category=p_category,title=btrim(p_title),price=btrim(coalesce(p_price,'')),
 body=btrim(p_body),contact=btrim(coalesce(p_contact,'')),village_ids=vs,valid_from=p_valid_from,valid_until=p_valid_until,
 photo_jpegs=coalesce(pics,photo_jpegs),version=version+1,updated_at=now()
 where id=p_id and author_id=u and status='published' and version=p_expected returning id into result;
 if result is null then raise exception 'Listing unavailable, changed or not yours' using errcode='42501'; end if;
 return result;
end $$;

-- Prevent cached old clients from bypassing dates. The prior read and moderation RPCs remain compatible.
revoke all on function public.orynin_market_create(text,text,text,text,text,text[],uuid),
 public.orynin_market_edit(uuid,integer,text,text,text,text,text,text[]) from public,anon,authenticated;
revoke all on function public.orynin_market_list(text,text,text,text,integer),public.orynin_market_photos(uuid),
 public.orynin_market_create_v2(text,text,text,text,text,text[],uuid,date,date,text[]),
 public.orynin_market_edit_v2(uuid,integer,text,text,text,text,text,text[],date,date,text[]) from public,anon,authenticated;
grant execute on function public.orynin_market_list(text,text,text,text,integer),public.orynin_market_photos(uuid) to anon,authenticated;
grant execute on function public.orynin_market_create_v2(text,text,text,text,text,text[],uuid,date,date,text[]),
 public.orynin_market_edit_v2(uuid,integer,text,text,text,text,text,text[],date,date,text[]) to authenticated;

-- Test boundaries and privileges before commit, without adding test listings.
do $verify$
begin
 if not orynin_private.market_public_visible('published','approved',date '2027-01-02',date '2027-01-02')
 or orynin_private.market_public_visible('published','approved',date '2027-01-02',date '2027-01-03')
 or orynin_private.market_public_visible('hidden','approved',null,date '2027-01-02')
 or orynin_private.market_public_visible('published','suspended',null,date '2027-01-02')
 or not orynin_private.market_public_visible('published','approved',null,date '2027-01-02')
 then raise exception 'Expiry or access check failed'; end if;
 if cardinality(orynin_private.market_decode_photos(array[]::text[]))<>0
 or cardinality(orynin_private.market_decode_photos(array['/9j/2Q==']))<>1
 then raise exception 'Photo validation failed'; end if;
 begin
  perform orynin_private.market_decode_photos(array['bm90LWpwZWc=']);
  raise exception 'Non-JPEG accepted';
 exception when sqlstate '22023' then null; end;
 begin
  perform orynin_private.market_check_dates(orynin_private.market_today()+1,orynin_private.market_today());
  raise exception 'Reversed dates accepted';
 exception when sqlstate '22023' then null; end;
 if not has_function_privilege('anon','public.orynin_market_list(text,text,text,text,integer)','EXECUTE')
 or not has_function_privilege('anon','public.orynin_market_photos(uuid)','EXECUTE')
 or has_function_privilege('anon','public.orynin_market_create_v2(text,text,text,text,text,text[],uuid,date,date,text[])','EXECUTE')
 or has_function_privilege('anon','public.orynin_market_edit_v2(uuid,integer,text,text,text,text,text,text[],date,date,text[])','EXECUTE')
 or has_function_privilege('authenticated','public.orynin_market_create(text,text,text,text,text,text[],uuid)','EXECUTE')
 or has_function_privilege('authenticated','public.orynin_market_edit(uuid,integer,text,text,text,text,text,text[])','EXECUTE')
 or has_table_privilege('anon','orynin_private.market_listings','SELECT')
 or has_table_privilege('authenticated','orynin_private.market_listings','SELECT')
 or has_table_privilege('authenticated','orynin_private.market_listings','INSERT')
 or has_table_privilege('authenticated','orynin_private.market_listings','UPDATE')
 or has_table_privilege('authenticated','orynin_private.market_listings','DELETE')
 then raise exception 'Marketplace permissions check failed'; end if;
 perform set_config('request.jwt.claim.sub','',true);
 perform set_config('request.jwt.claims','{}',true);
 if (public.orynin_market_list()->>'market_version')::integer<>2 then raise exception 'List upgrade check failed'; end if;
end $verify$;
notify pgrst,'reload schema';
commit;
select 'Фото та термін дії оголошень активовано' as status, count(*) as existing_listings from orynin_private.market_listings;
