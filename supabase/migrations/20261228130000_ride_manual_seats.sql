-- My Orynin: manual / telephone seat reservations, alongside website reservations.
-- Run in Supabase SQL Editor as postgres. Existing rides and bookings are preserved.
begin;
alter table orynin_private.ride_listings
 add column if not exists manual_reserved integer not null default 0;
do $$
begin
 if not exists(select 1 from pg_catalog.pg_constraint
  where conrelid='orynin_private.ride_listings'::regclass and conname='ride_manual_reserved_check') then
  alter table orynin_private.ride_listings add constraint ride_manual_reserved_check
   check(manual_reserved>=0 and manual_reserved<=capacity and (kind='offer' or manual_reserved=0));
 end if;
end $$;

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
 greatest(0,l.capacity-l.manual_reserved-coalesce((select sum(b.seats) from orynin_private.ride_reservations b where b.ride_id=l.id and b.status='reserved'),0)) as available,
 case when l.author_id=u and allowed then l.manual_reserved else null end as manual_reserved,
 case when l.author_id=u and allowed then coalesce((select sum(b.seats) from orynin_private.ride_reservations b where b.ride_id=l.id and b.status='reserved'),0) else null end as online_reserved,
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
 return jsonb_build_object('items',rows,'signed_in',u is not null,'can_publish',allowed,'is_admin',admin,'ride_version',2);
end $$;

create or replace function public.orynin_ride_reserve(p_id uuid,p_seats integer,p_contact text)
returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); r orynin_private.ride_listings%rowtype; used integer; result uuid;
begin
 if not orynin_private.market_can_publish() then raise exception 'Active profile required' using errcode='42501'; end if;
 select * into r from orynin_private.ride_listings where id=p_id for update;
 if not found or r.author_id=u or r.kind<>'offer' or r.status<>'published' or r.departure_at<=now() or not exists(select 1 from public.orynin_profiles where id=r.author_id and membership='approved') then raise exception 'Ride unavailable'; end if;
 select coalesce(sum(seats),0) into used from orynin_private.ride_reservations where ride_id=p_id and status='reserved' and passenger_id<>u;
 if p_seats is null or p_seats<1 or p_seats>r.capacity-r.manual_reserved-used then raise exception 'Not enough seats'; end if;
 insert into orynin_private.ride_reservations(ride_id,passenger_id,seats,contact) values(p_id,u,p_seats,btrim(p_contact))
 on conflict(ride_id,passenger_id) do update set seats=excluded.seats,contact=excluded.contact,status='reserved' returning id into result;
 return result;
end $$;

-- Only the active driver can set the number of seats reserved outside the site.
-- The same ride row is locked by online reserve/cancel, so bookings cannot exceed capacity.
create or replace function public.orynin_ride_set_manual(p_id uuid,p_count integer,p_expected integer)
returns integer language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); r orynin_private.ride_listings%rowtype; used integer;
begin
 if not orynin_private.market_can_publish() then raise exception 'Active profile required' using errcode='42501'; end if;
 select * into r from orynin_private.ride_listings where id=p_id for update;
 if not found or r.author_id<>u or r.kind<>'offer' or r.status<>'published' or r.departure_at<=now() then
   raise exception 'Ride unavailable' using errcode='42501';
 end if;
 if p_count is null or p_expected is null or p_count<0 then raise exception 'Invalid seat count' using errcode='22023'; end if;
 if r.manual_reserved<>p_expected then raise exception 'Seat count changed' using errcode='40001'; end if;
 select coalesce(sum(seats),0) into used from orynin_private.ride_reservations where ride_id=p_id and status='reserved';
 if p_count>r.capacity-used then raise exception 'Not enough seats'; end if;
 update orynin_private.ride_listings set manual_reserved=p_count where id=p_id;
 return r.capacity-used-p_count;
end $$;
revoke all on function public.orynin_ride_set_manual(uuid,integer,integer) from public,anon,authenticated;
grant execute on function public.orynin_ride_set_manual(uuid,integer,integer) to authenticated;
notify pgrst,'reload schema';
commit;
select 'Ручне керування місцями активовано' as status;
