-- My Orynin — Game club, owner preview. Apply once after all current community migrations.
-- Uses the existing auth.users / orynin_profiles identity. No new accounts.
-- All score writes happen in a server-side RPC; there is no client score-write API.
begin;

do $preflight$
begin
  if to_regclass('public.orynin_profiles') is null
     or to_regprocedure('orynin_private.is_approved_member()') is null then
    raise exception 'Apply the existing community profile migrations first';
  end if;
  if to_regclass('orynin_private.analytics_owner') is null then
    raise exception 'STOP: owner registry missing. This migration is only for my-orynin.';
  end if;
end $preflight$;

-- A missing owner, missing profile or suspended account always denies access.
create function orynin_private.club_allowed()
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from orynin_private.analytics_owner o
    join public.orynin_profiles p on p.id=o.user_id
    where o.singleton and o.user_id=auth.uid() and p.membership='approved');
$$;
revoke all on function orynin_private.club_allowed() from public,anon,authenticated;
create function public.orynin_club_access()
returns boolean language sql stable security definer set search_path='' as $$
  select orynin_private.club_allowed()
$$;
revoke all on function public.orynin_club_access() from public,anon,authenticated;
grant execute on function public.orynin_club_access() to authenticated;

create table orynin_private.club_villages (
  id text primary key,
  sort_order smallint not null unique
);
insert into orynin_private.club_villages(id,sort_order) values
 ('orynin',1),('adamivka',2),('dobrovillia',3),('zalissia-pershe',4),
 ('kadyivtsi',5),('kizia',6),('niverka',7),('novovolodymyrivka',8),
 ('paraivka',9),('pidpylippia',10),('podoliany',11),('pryvorottia',12),
 ('ripyntsi',13),('surzha',14),('teklivka',15),('chornokozyntsi',16),('shustivtsi',17);

-- Optional public representation settings, not a second profile or a residence field.
create table orynin_private.club_settings (
  profile_id uuid primary key references public.orynin_profiles(id) on delete cascade,
  public_name text not null,
  village_id text not null references orynin_private.club_villages(id),
  visible boolean not null default true,
  opted_in_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (char_length(btrim(public_name)) between 2 and 40
         and public_name !~ '[[:cntrl:]]')
);

-- Immutable awarded records; half-point units permit future draws.
-- Village is captured when the point is awarded, not taken from private user metadata.
create table orynin_private.club_results (
  profile_id uuid not null references public.orynin_profiles(id) on delete cascade,
  game_key text not null,
  round_id text not null,
  village_id text not null references orynin_private.club_villages(id),
  played_on date not null,
  difficulty text not null check (difficulty in ('easy','medium','hard')),
  half_points smallint not null check (half_points between 0 and 2),
  awarded_at timestamptz not null default now(),
  primary key(profile_id,game_key,round_id)
);
create index club_results_period_idx on orynin_private.club_results(played_on,profile_id,village_id);
create table orynin_private.club_daily_attempts (
  profile_id uuid not null references public.orynin_profiles(id) on delete cascade,
  played_on date not null,
  attempts smallint not null check (attempts between 0 and 3),
  primary key(profile_id,played_on)
);

alter table orynin_private.club_villages enable row level security;
alter table orynin_private.club_settings enable row level security;
alter table orynin_private.club_results enable row level security;
alter table orynin_private.club_daily_attempts enable row level security;
revoke all on table orynin_private.club_villages,orynin_private.club_settings,
  orynin_private.club_results,orynin_private.club_daily_attempts from public,anon,authenticated;

-- Kyiv calendar day is authoritative and shared by all participants.
create function orynin_private.club_today()
returns date language sql stable set search_path='' as $$
  select (now() at time zone 'Europe/Kyiv')::date;
$$;
-- Daily original number puzzles; only the questions are returned via the RPC.
-- This is a casual puzzle, not a high-stakes or bot-proof competition.
create function orynin_private.club_numbers(p_day date,p_difficulty text)
returns integer[] language sql immutable strict set search_path='' as $$
  select case p_difficulty
    -- Count by the same small number.
    when 'easy' then array[a,a+d,a+2*d,a+3*d,a+4*d]
    -- Alternate two different increments.
    when 'medium' then array[b,b+e,b+e+f,b+2*e+f,b+2*e+2*f]
    -- Increase the increment by another constant on each step.
    when 'hard' then array[c,c+g,c+2*g+h,c+3*g+3*h,c+4*g+6*h]
    else null end
  from (select 2+mod(abs(p_day-date '2020-01-01'),9) as a,
               2+mod(abs(p_day-date '2020-01-01'),4) as d,
               12+mod(abs(p_day-date '2020-01-01'),17) as b,
               3+mod(abs(p_day-date '2020-01-01'),7) as e,
               13+mod(abs(p_day-date '2020-01-01'),9) as f,
               20+mod(abs(p_day-date '2020-01-01'),23) as c,
               5+mod(abs(p_day-date '2020-01-01'),11) as g,
               3+mod(abs(p_day-date '2020-01-01'),7) as h) s;
$$;
revoke all on function orynin_private.club_today(),orynin_private.club_numbers(date,text)
  from public,anon,authenticated;

create function public.orynin_club_state()
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  uid uuid := auth.uid();
  d date := orynin_private.club_today();
  easy integer[] := orynin_private.club_numbers(d,'easy');
  medium integer[] := orynin_private.club_numbers(d,'medium');
  hard integer[] := orynin_private.club_numbers(d,'hard');
  cfg orynin_private.club_settings%rowtype;
  n integer;
  won boolean;
begin
  if not orynin_private.club_allowed() then raise exception 'Club preview restricted' using errcode='42501'; end if;
  select * into cfg from orynin_private.club_settings where profile_id=uid;
  select coalesce(max(attempts),0) into n from orynin_private.club_daily_attempts where profile_id=uid and played_on=d;
  select exists(select 1 from orynin_private.club_results
    where profile_id=uid and game_key='daily-sequence' and round_id=d::text) into won;
  return jsonb_build_object(
    'settings',case when cfg.profile_id is null then null else
      jsonb_build_object('name',cfg.public_name,'village',cfg.village_id,'visible',cfg.visible,
        'village_locked',exists(select 1 from orynin_private.club_results where profile_id=uid and half_points>0)) end,
    'daily',jsonb_build_object('day',d::text,'puzzles',jsonb_build_object('easy',easy[1:4],'medium',medium[1:4],'hard',hard[1:4]),'attempts',n,'solved',won)
  );
end $$;

create function public.orynin_club_join(p_name text,p_village text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  uid uuid := auth.uid();
  cfg orynin_private.club_settings%rowtype;
  label text := btrim(p_name);
begin
  -- Serialize joins/withdrawals/submissions for this account and check suspension under the lock.
  if not orynin_private.club_allowed() then raise exception 'Club preview restricted' using errcode='42501'; end if;
  perform 1 from public.orynin_profiles where id=uid and membership='approved' for update;
  if not found then raise exception 'Active community membership required' using errcode='42501'; end if;
  if label is null or char_length(label) not between 2 and 40 or label ~ '[[:cntrl:]]' then
    raise exception 'Invalid public display name' using errcode='22023';
  end if;
  if not exists(select 1 from orynin_private.club_villages where id=p_village) then
    raise exception 'Invalid village' using errcode='22023';
  end if;
  select * into cfg from orynin_private.club_settings where profile_id=uid;
  if found and cfg.village_id<>p_village and exists(
    select 1 from orynin_private.club_results where profile_id=uid and half_points>0) then
    raise exception 'Village is locked after first scored result' using errcode='22023';
  end if;
  insert into orynin_private.club_settings(profile_id,public_name,village_id)
    values(uid,label,p_village)
  on conflict(profile_id) do update set public_name=excluded.public_name,
    village_id=excluded.village_id,visible=true,updated_at=now();
  return public.orynin_club_state();
end $$;

create function public.orynin_club_withdraw()
returns jsonb language plpgsql security definer set search_path='' as $$
declare uid uuid := auth.uid();
begin
  if not orynin_private.club_allowed() then raise exception 'Club preview restricted' using errcode='42501'; end if;
  perform 1 from public.orynin_profiles where id=uid and membership='approved' for update;
  if not found then raise exception 'Active community membership required' using errcode='42501'; end if;
  update orynin_private.club_settings set visible=false,updated_at=now() where profile_id=uid;
  return public.orynin_club_state();
end $$;

create function public.orynin_club_submit_daily(p_day date,p_difficulty text,p_answer integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  uid uuid := auth.uid();
  d date := orynin_private.club_today();
  q integer[];
  v text;
  n integer;
  ok boolean;
begin
  if not orynin_private.club_allowed() then raise exception 'Club preview restricted' using errcode='42501'; end if;
  perform 1 from public.orynin_profiles where id=uid and membership='approved' for update;
  if not found then raise exception 'Active community membership required' using errcode='42501'; end if;
  select village_id into v from orynin_private.club_settings where profile_id=uid and visible;
  if not found then raise exception 'Join the club first' using errcode='42501'; end if;
  if p_day is distinct from d then return jsonb_build_object('result','expired','state',public.orynin_club_state()); end if;
  if p_difficulty is null or p_difficulty not in ('easy','medium','hard') then
    raise exception 'Invalid difficulty' using errcode='22023';
  end if;
  q := orynin_private.club_numbers(d,p_difficulty);
  if p_answer is null or p_answer not between 0 and 999 then
    raise exception 'Invalid answer' using errcode='22023';
  end if;
  if exists(select 1 from orynin_private.club_results where profile_id=uid
             and game_key='daily-sequence' and round_id=d::text) then
    return jsonb_build_object('result','already_solved','state',public.orynin_club_state());
  end if;
  select coalesce(max(attempts),0) into n from orynin_private.club_daily_attempts where profile_id=uid and played_on=d;
  if n>=3 then return jsonb_build_object('result','no_attempts','state',public.orynin_club_state()); end if;
  insert into orynin_private.club_daily_attempts(profile_id,played_on,attempts) values(uid,d,n+1)
    on conflict(profile_id,played_on) do update set attempts=excluded.attempts;
  ok := p_answer=q[5];
  if ok then
    -- Difficulty deliberately does not change the unique daily round ID or award.
    insert into orynin_private.club_results(profile_id,game_key,round_id,village_id,played_on,difficulty,half_points)
      values(uid,'daily-sequence',d::text,v,d,p_difficulty,2);
  end if;
  return jsonb_build_object('result',case when ok then 'correct' else 'incorrect' end,'state',public.orynin_club_state());
end $$;

create function public.orynin_club_rankings(p_period text,p_difficulty text default 'all')
returns jsonb language plpgsql security definer set search_path='' as $$
declare d date := orynin_private.club_today(); start_day date; payload jsonb;
begin
  if not orynin_private.club_allowed() then raise exception 'Club preview restricted' using errcode='42501'; end if;
  start_day := case p_period
    when 'day' then d
    when 'week' then date_trunc('week',d::timestamp)::date
    when 'month' then date_trunc('month',d::timestamp)::date
    when 'year' then date_trunc('year',d::timestamp)::date
    when 'all' then date '2000-01-01'
    else null end;
  if start_day is null then raise exception 'Invalid period' using errcode='22023'; end if;
  if p_difficulty is null or p_difficulty not in ('all','easy','medium','hard') then
    raise exception 'Invalid ranking difficulty' using errcode='22023';
  end if;
  -- Both leaderboards, the caller's rank, and the village averages use
  -- exactly the same period and level filter. Overall counts each award once.
  with eligible as (
    select r.profile_id,r.village_id,r.half_points,s.public_name
    from orynin_private.club_results r
    join orynin_private.club_settings s on s.profile_id=r.profile_id and s.visible
    join public.orynin_profiles p on p.id=r.profile_id and p.membership='approved'
    where p.id=auth.uid() and r.played_on between start_day and d
      and (p_difficulty='all' or r.difficulty=p_difficulty)
  ), ps as (
    select profile_id,public_name,village_id,sum(half_points) as score,count(*) as games
    from eligible group by profile_id,public_name,village_id
  ), player_ranks as (
    select *,rank() over(order by score desc) as position from ps
  ), vs as (
    select v.id,v.sort_order,coalesce(sum(e.half_points),0) as score,count(distinct e.profile_id) as players
    from orynin_private.club_villages v left join eligible e on e.village_id=v.id
    group by v.id,v.sort_order
  ), village_ranks as (
    select *,rank() over(order by score desc) as position from vs
  )
  select jsonb_build_object(
    'period',p_period,'difficulty',p_difficulty,'start',start_day::text,'end',d::text,
    'player_count',(select count(*) from player_ranks),
    'my_rank',(select position from player_ranks where profile_id=auth.uid()),
    'players',(select coalesce(jsonb_agg(jsonb_build_object('rank',position,'name',public_name,
      'village',village_id,'points',score/2.0,'games',games) order by position,public_name,village_id,profile_id),'[]'::jsonb)
      from (select * from player_ranks order by position,public_name,village_id,profile_id limit 100) a),
    'villages',(select jsonb_agg(jsonb_build_object('rank',case when score>0 then position else null end,
      'village',id,'points',score/2.0,'players',players,'average',case when players>0 then round(score/(2.0*players),2) else 0 end)
      order by position,sort_order) from village_ranks)
  ) into payload;
  return payload;
end $$;

revoke all on function public.orynin_club_state(),public.orynin_club_join(text,text),
  public.orynin_club_withdraw(),public.orynin_club_submit_daily(date,text,integer),public.orynin_club_rankings(text,text)
  from public,anon,authenticated;
grant execute on function public.orynin_club_state(),public.orynin_club_join(text,text),
  public.orynin_club_withdraw(),public.orynin_club_submit_daily(date,text,integer),public.orynin_club_rankings(text,text)
  to authenticated;

-- Assert raw scoring tables cannot be read or written by browser roles.
do $verify$
declare role_name text; table_name text; sample_day date; e integer[]; m integer[]; h integer[];
begin
  for offset_day in 0..30 loop
    sample_day := date '2026-12-01' + offset_day;
    e := orynin_private.club_numbers(sample_day,'easy');
    m := orynin_private.club_numbers(sample_day,'medium');
    h := orynin_private.club_numbers(sample_day,'hard');
    if cardinality(e)<>5 or cardinality(m)<>5 or cardinality(h)<>5
       or e=m or m=h or e=h
       or e[5]-e[4]<>e[2]-e[1]
       or m[5]-m[4]<>m[3]-m[2]
       or h[5]-2*h[4]+h[3]<>h[3]-2*h[2]+h[1]
       or least(e[1],m[1],h[1])<0 or greatest(e[5],m[5],h[5])>999 then
      raise exception 'Invalid game puzzle on %',sample_day;
    end if;
  end loop;
  if orynin_private.club_numbers(date '2026-12-01','invalid') is not null then
    raise exception 'Unrecognized difficulty unexpectedly returned a puzzle';
  end if;
  foreach role_name in array array['anon','authenticated'] loop
    foreach table_name in array array['club_settings','club_results','club_daily_attempts'] loop
      if has_table_privilege(role_name,'orynin_private.'||table_name,'SELECT,INSERT,UPDATE,DELETE') then
        raise exception 'Unexpected access to % for %',table_name,role_name;
      end if;
    end loop;
  end loop;
  if has_function_privilege('anon','public.orynin_club_submit_daily(date,text,integer)','EXECUTE')
     or has_function_privilege('anon','public.orynin_club_rankings(text,text)','EXECUTE')
     or has_function_privilege('anon','public.orynin_club_join(text,text)','EXECUTE') then
    raise exception 'Anonymous score or join access';
  end if;
end $verify$;
notify pgrst,'reload schema';
commit;
