-- My Orynin: ride offers, passenger requests and seat reservations.
-- Run once in Supabase SQL Editor as postgres. Existing tables are unchanged.
begin;
create table if not exists orynin_private.ride_listings(
 id uuid primary key default gen_random_uuid(), author_id uuid not null references public.orynin_profiles(id) on delete cascade,
 client_key uuid not null, kind text not null check(kind in ('offer','request')),
 origin text not null check(char_length(origin) between 2 and 100),
 destination text not null check(char_length(destination) between 2 and 100),
 villages text[] not null check(cardinality(villages) between 1 and 17 and not ('all'=any(villages))),
 departure_at timestamptz not null, capacity integer not null check(capacity between 1 and 12),
 cost text not null check(cost in ('free','fuel','negotiable')),
 contact text not null check(char_length(contact) between 2 and 160),
 notes text not null default '' check(char_length(notes)<=700),
 return_info text not null default '' check(char_length(return_info)<=160),
 status text not null default 'published' check(status in ('published','withdrawn','hidden')),
 created_at timestamptz not null default now(), unique(author_id,client_key)
);
create table if not exists orynin_private.ride_reservations(
 id uuid primary key default gen_random_uuid(),
 ride_id uuid not null references orynin_private.ride_listings(id) on delete cascade,
 passenger_id uuid not null references public.orynin_profiles(id) on delete cascade,
 seats integer not null check(seats between 1 and 12),
 contact text not null check(char_length(contact) between 2 and 160),
 status text not null default 'reserved' check(status in ('reserved','cancelled')),
 created_at timestamptz not null default now(), unique(ride_id,passenger_id)
);
alter table orynin_private.ride_listings enable row level security;
alter table orynin_private.ride_reservations enable row level security;
revoke all on orynin_private.ride_listings,orynin_private.ride_reservations from public,anon,authenticated;
create index if not exists ride_departure_idx on orynin_private.ride_listings(status,departure_at);
create index if not exists ride_passenger_idx on orynin_private.ride_reservations(passenger_id);
create or replace function public.orynin_ride_list(p_scope text default 'public',p_kind text default 'all',p_village text default 'all',p_query text default '',p_id uuid default null,p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=auth.uid(); allowed boolean:=orynin_private.market_can_publish(); admin boolean:=orynin_private.market_is_admin(); rows jsonb;
begin
 if p_scope is null or p_scope not in ('public','mine','booked','moderation') or p_kind is null or p_kind not in ('all','offer','request') or p_village is null or p_offset is null or p_offset<0 or p_offset>5000 or char_length(coalesce(p_query,''))>120 then raise exception 'Invalid filters'; end if;
 if p_village<>'all' then perform orynin_private.market_villages(array[p_village]); end if;
 if p_scope in ('mine','booked') and not allowed then raise exception 'Active profile required' using errcode='42501'; end if;
 if p_scope='moderation' and not admin then raise exception 'Owner required' using errcode='42501'; end if;
 select coalesce(jsonb_agg(to_jsonb(q) order by q.departure_at,q.id),'[]'::jsonb) into rows from (
 select l.id,l.kind,l.origin,l.destination,l.villages,l.departure_at,l.capacity,l.cost,l.notes,l.return_info,
 case when l.status='published' and l.departure_at<=now() then 'expired' else l.status end as status,
 case when allowed then l.contact else null end as contact,
 p.display_name as author_name,coalesce(l.author_id=u,false) as is_mine,
 greatest(0,l.capacity-coalesce((select sum(b.seats) from orynin_private.ride_reservations b where b.ride_id=l.id and b.status='reserved'),0)) as available,
 (select jsonb_build_object('id',b.id,'seats',b.seats,'status',b.status) from orynin_private.ride_reservations b where b.ride_id=l.id and b.passenger_id=u) as my_booking,
 case when l.author_id=u and allowed then (select coalesce(jsonb_agg(jsonb_build_object('id',b.id,'seats',b.seats,'contact',b.contact,'name',bp.display_name) order by b.created_at),'[]'::jsonb) from orynin_private.ride_reservations b join public.orynin_profiles bp on bp.id=b.passenger_id where b.ride_id=l.id and b.status='reserved') else '[]'::jsonb end as bookings
 from orynin_private.ride_listings l join public.orynin_profiles p on p.id=l.author_id
 where ((p_scope='public' and l.status='published' and l.departure_at>now() and p.membership='approved')
 or (p_scope='mine' and l.author_id=u)
 or (p_scope='booked' and exists(select 1 from orynin_private.ride_reservations b where b.ride_id=l.id and b.passenger_id=u))
 or (p_scope='moderation' and admin))
 and (p_kind='all' or l.kind=p_kind) and (p_village='all' or p_village=any(l.villages))
 and (p_id is null or l.id=p_id)
 and (coalesce(p_query,'')='' or strpos(lower(l.origin||' '||l.destination||' '||l.notes),lower(p_query))>0)
 order by l.departure_at,l.id limit 31 offset p_offset
 ) q;
 return jsonb_build_object('items',rows,'signed_in',u is not null,'can_publish',allowed,'is_admin',admin);
end $$;

create or replace function public.orynin_ride_create(p_client_key uuid,p_kind text,p_origin text,p_destination text,p_villages text[],p_day date,p_time time,p_capacity integer,p_cost text,p_contact text,p_notes text,p_return text)
returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); v text; dep timestamptz; result uuid;
begin
 if not orynin_private.market_can_publish() then raise exception 'Active profile required' using errcode='42501'; end if;
 if p_client_key is null or p_villages is null or cardinality(p_villages) not between 1 and 17 or array_position(p_villages,null) is not null or 'all'=any(p_villages) or cardinality(p_villages)<>(select count(distinct x) from unnest(p_villages) x) then raise exception 'Invalid villages'; end if;
 foreach v in array p_villages loop perform orynin_private.market_villages(array[v]); end loop;
 dep:=(p_day+p_time) at time zone 'Europe/Kyiv';
 if dep is null or dep<=now() or dep>now()+interval '1 year' or lower(btrim(p_origin))=lower(btrim(p_destination)) then raise exception 'Invalid trip'; end if;
 perform pg_advisory_xact_lock(hashtextextended(u::text,90301));
 select id into result from orynin_private.ride_listings where author_id=u and client_key=p_client_key;
 if found then return result; end if;
 if (select count(*) from orynin_private.ride_listings where author_id=u and status='published' and departure_at>now())>=20 then raise exception 'Ride limit'; end if;
 insert into orynin_private.ride_listings(author_id,client_key,kind,origin,destination,villages,departure_at,capacity,cost,contact,notes,return_info)
 values(u,p_client_key,p_kind,btrim(p_origin),btrim(p_destination),p_villages,dep,p_capacity,p_cost,btrim(p_contact),btrim(coalesce(p_notes,'')),btrim(coalesce(p_return,''))) returning id into result;
 return result;
end $$;

create or replace function public.orynin_ride_reserve(p_id uuid,p_seats integer,p_contact text)
returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); r orynin_private.ride_listings%rowtype; used integer; result uuid;
begin
 if not orynin_private.market_can_publish() then raise exception 'Active profile required' using errcode='42501'; end if;
 select * into r from orynin_private.ride_listings where id=p_id for update;
 if not found or r.author_id=u or r.kind<>'offer' or r.status<>'published' or r.departure_at<=now() or not exists(select 1 from public.orynin_profiles where id=r.author_id and membership='approved') then raise exception 'Ride unavailable'; end if;
 select coalesce(sum(seats),0) into used from orynin_private.ride_reservations where ride_id=p_id and status='reserved' and passenger_id<>u;
 if p_seats is null or p_seats<1 or p_seats>r.capacity-used then raise exception 'Not enough seats'; end if;
 insert into orynin_private.ride_reservations(ride_id,passenger_id,seats,contact) values(p_id,u,p_seats,btrim(p_contact))
 on conflict(ride_id,passenger_id) do update set seats=excluded.seats,contact=excluded.contact,status='reserved' returning id into result;
 return result;
end $$;
create or replace function public.orynin_ride_cancel_booking(p_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); rid uuid; r orynin_private.ride_listings%rowtype;
begin
 if u is null then raise exception 'Sign in required' using errcode='42501'; end if;
 select ride_id into rid from orynin_private.ride_reservations where id=p_id;
 select * into r from orynin_private.ride_listings where id=rid for update;
 if not found then raise exception 'Booking unavailable'; end if;
 update orynin_private.ride_reservations set status='cancelled' where id=p_id and (passenger_id=u or (r.author_id=u and orynin_private.market_can_publish()));
 if not found then raise exception 'Permission denied' using errcode='42501'; end if;
end $$;
create or replace function public.orynin_ride_status(p_id uuid,p_action text)
returns void language plpgsql security definer set search_path='' as $$
declare r orynin_private.ride_listings%rowtype; u uuid:=auth.uid();
begin
 if not orynin_private.market_can_publish() then raise exception 'Active profile required' using errcode='42501'; end if;
 select * into r from orynin_private.ride_listings where id=p_id for update;
 if not found then raise exception 'Ride unavailable'; end if;
 if p_action='withdraw' and r.author_id=u then update orynin_private.ride_listings set status='withdrawn' where id=p_id;
 elsif p_action='hide' and orynin_private.market_is_admin() then update orynin_private.ride_listings set status='hidden' where id=p_id;
 elsif p_action='restore' and r.status='hidden' and r.departure_at>now() and orynin_private.market_is_admin() then update orynin_private.ride_listings set status='published' where id=p_id;
 else raise exception 'Permission denied' using errcode='42501'; end if;
end $$;
revoke all on function public.orynin_ride_list(text,text,text,text,uuid,integer) from public,anon,authenticated;
grant execute on function public.orynin_ride_list(text,text,text,text,uuid,integer) to anon,authenticated;
revoke all on function public.orynin_ride_create(uuid,text,text,text,text[],date,time,integer,text,text,text,text),public.orynin_ride_reserve(uuid,integer,text),public.orynin_ride_cancel_booking(uuid),public.orynin_ride_status(uuid,text) from public,anon,authenticated;
grant execute on function public.orynin_ride_create(uuid,text,text,text,text[],date,time,integer,text,text,text,text),public.orynin_ride_reserve(uuid,integer,text),public.orynin_ride_cancel_booking(uuid),public.orynin_ride_status(uuid,text) to authenticated;
notify pgrst,'reload schema';
commit;
select 'Розділ Попутник активовано' as status;
