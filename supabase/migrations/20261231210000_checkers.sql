-- Private checkers rooms and computer matches. Caller access is defined by the host migration.
begin;
do $check$
begin
  if to_regprocedure('orynin_private.club_allowed()') is null
    or to_regclass('orynin_private.club_results') is null then
    raise exception 'STOP: install the game club and access checks first';
  end if;
end $check$;

create table orynin_private.club_boards (
  id uuid primary key default gen_random_uuid(),
  wh uuid not null references public.orynin_profiles(id) on delete cascade,
  bl uuid references public.orynin_profiles(id) on delete cascade,
  kind text not null check (kind in ('cpu','online')),
  level text not null check (level in ('easy','medium','hard')),
  state text not null check (state in ('waiting','playing','won','draw','closed')),
  board text not null default '.b.b.b.bb.b.b.b..b.b.b.b................w.w.w.w..w.w.w.ww.w.w.w.'
    check (length(board)=64 and board !~ '[^.wbWBx]'),
  turn text not null default 'w' check (turn in ('w','b')),
  forced integer, quiet integer not null default 0, history text[] not null default '{}',
  rev integer not null default 0, last_move integer[], winner text, updated_at timestamptz not null default now(),
  check (wh is distinct from bl and (kind='online' or bl is null))
);
create index club_boards_w on orynin_private.club_boards(wh,updated_at desc);
create index club_boards_b on orynin_private.club_boards(bl,updated_at desc);
alter table orynin_private.club_boards enable row level security;
revoke all on orynin_private.club_boards from public,anon,authenticated;

-- Board coordinates are zero-based. Captured men ('x') obstruct a king until the chain is complete.
create function orynin_private.d_moves(b text,side text,forced integer default null)
returns table(src integer,dst integer,cap integer)
language plpgsql immutable set search_path='' as $$
declare
  r int; c int; dr int; dc int; target int; victim int; man text; piece text;
  jumps int[]:=array[]::int[]; steps int[]:=array[]::int[]; options int[];
begin
  for i in coalesce(forced,0)..coalesce(forced,63) loop
    man:=substr(b,i+1,1);
    continue when lower(man)<>side;
    foreach dr in array array[-1,1] loop
      foreach dc in array array[-1,1] loop
        victim:=null;
        for n in 1..(case when man=side then 2 else 7 end) loop
          r:=i/8+n*dr; c:=i%8+n*dc;
          exit when r not between 0 and 7 or c not between 0 and 7;
          target:=8*r+c; piece:=substr(b,target+1,1);
          if piece='.' then
            if victim is not null then
              jumps:=jumps||array[i,target,victim];
            elsif forced is null and (man<>side or (side='w' and dr=-1) or (side='b' and dr=1)) then
              steps:=steps||array[i,target,null::int];
            end if;
            exit when man=side;
          elsif victim is null and lower(piece) in ('w','b') and lower(piece)<>side then
            victim:=target;
          else exit;
          end if;
        end loop;
      end loop;
    end loop;
  end loop;
  options:=case when cardinality(jumps)>0 then jumps else steps end;
  for k in 1..cardinality(options) by 3 loop
    src:=options[k];dst:=options[k+1];cap:=options[k+2];return next;
  end loop;
end $$;

create function orynin_private.d_step(g orynin_private.club_boards,s int,d int,taken int)
returns orynin_private.club_boards language plpgsql immutable set search_path='' as $$
declare
  man text:=substr(g.board,s+1,1);
  pos text;
begin
  if taken is not null or man=g.turn then
    g.quiet:=0;g.history:='{}';
  else g.quiet:=g.quiet+1;
  end if;
  if (g.turn='w' and d<8) or (g.turn='b' and d>=56) then man:=upper(man);end if;
  g.board:=overlay(overlay(g.board placing '.' from s+1 for 1) placing man from d+1 for 1);
  g.last_move:=array[s,d];g.rev:=g.rev+1;
  if taken is not null then
    g.board:=overlay(g.board placing 'x' from taken+1 for 1);
    if exists(select 1 from orynin_private.d_moves(g.board,g.turn,d)) then
      g.forced:=d;
      return g;
    end if;
  end if;
  g.board:=replace(g.board,'x','.');g.forced:=null;
  g.turn:=case when g.turn='w' then 'b' else 'w' end;
  pos:=g.board||g.turn;g.history:=array_append(g.history,pos);
  if not exists(select 1 from orynin_private.d_moves(g.board,g.turn)) then
    g.state:='won';g.winner:=case when g.turn='w' then 'b' else 'w' end;
  elsif g.quiet>=80 or cardinality(array_positions(g.history,pos))>=3 then
    g.state:='draw';
  end if;
  return g;
end $$;

-- A small bounded search on the server. Black maximizes, white minimizes.
create function orynin_private.d_value(g orynin_private.club_boards,depth int)
returns int language plpgsql immutable set search_path='' as $$
declare
  score int:=0;piece text;m record;value int;
begin
  if g.state='won' then return case when g.winner='b' then 10000 else -10000 end;end if;
  if g.state='draw' then return 0;end if;
  if depth>0 then
    score:=case when g.turn='b' then -10001 else 10001 end;
    for m in select * from orynin_private.d_moves(g.board,g.turn,g.forced) loop
      value:=orynin_private.d_value(orynin_private.d_step(g,m.src,m.dst,m.cap),depth-1);
      score:=case when g.turn='b' then greatest(score,value) else least(score,value) end;
    end loop;
    return score;
  end if;
  for k in 0..63 loop
    piece:=substr(g.board,k+1,1);
    score:=score+case piece when 'b' then 100+4*(k/8) when 'w' then -100-4*(7-k/8)
      when 'B' then 305 when 'W' then -305 else 0 end;
  end loop;
  return score;
end $$;

create function orynin_private.d_cpu(g orynin_private.club_boards)
returns orynin_private.club_boards language plpgsql volatile set search_path='' as $$
declare
  m record;candidate orynin_private.club_boards;best orynin_private.club_boards;v int;high int;
begin
  while g.state='playing' and g.turn='b' loop
    high:=-10002;
    for m in select * from orynin_private.d_moves(g.board,'b',g.forced) order by random() loop
      candidate:=orynin_private.d_step(g,m.src,m.dst,m.cap);
      if g.level='easy' then best:=candidate;exit;end if;
      v:=orynin_private.d_value(candidate,case when g.level='medium' then 0 else 1 end);
      if v>high then high:=v;best:=candidate;end if;
    end loop;
    if not found then raise exception 'No CPU move';end if;
    g:=best;
  end loop;
  return g;
end $$;
revoke all on function orynin_private.d_moves(text,text,integer),
  orynin_private.d_step(orynin_private.club_boards,integer,integer,integer),
  orynin_private.d_value(orynin_private.club_boards,integer),
  orynin_private.d_cpu(orynin_private.club_boards) from public,anon,authenticated;

-- One private match at a time per participant. The UUID is the invitation and is only
-- accepted from a second approved participant while the room is still waiting.
create function public.orynin_checkers(p_action text,p_id uuid default null,p_level text default null,
  p_src int default null,p_dst int default null,p_rev int default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  uid uuid:=auth.uid();g orynin_private.club_boards;side text;victim integer;
  opponent text;active_count int;winner_id uuid;options jsonb:='[]';changed boolean:=false;
begin
  if not orynin_private.club_allowed() or uid is null then
    raise exception 'Club preview restricted' using errcode='42501';
  end if;
  if p_action is null or p_action not in ('resume','cpu','online','join','get','move','close') then
    raise exception 'Bad action' using errcode='22023';
  end if;
  if not exists(select 1 from orynin_private.club_settings where profile_id=uid and visible) then
    raise exception 'Join the club first' using errcode='42501';
  end if;
  if p_action in ('cpu','online','join') then
    -- Serialize concurrent creates and joins from different tabs for this same account.
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(uid::text,74275));
    if exists(select 1 from orynin_private.club_boards b where (b.wh=uid or b.bl=uid)
      and b.state in ('waiting','playing')) then raise exception 'active_match' using errcode='22023';end if;
  end if;
  if p_action='resume' then
    select * into g from orynin_private.club_boards b where (b.wh=uid or b.bl=uid)
      and b.state in ('waiting','playing') order by b.updated_at desc limit 1;
    if not found then return jsonb_build_object('state','idle');end if;
  elsif p_action in ('cpu','online') then
    if p_level is null or p_level not in ('easy','medium','hard') then
      raise exception 'Invalid level' using errcode='22023';
    end if;
    insert into orynin_private.club_boards(wh,kind,level,state)
      values(uid,p_action,p_level,case when p_action='cpu' then 'playing' else 'waiting' end) returning * into g;
  elsif p_action='join' then
    select * into g from orynin_private.club_boards b where b.id=p_id and b.state='waiting'
      and b.kind='online' and b.bl is null and b.wh<>uid for update;
    if not found then raise exception 'room_unavailable' using errcode='22023';end if;
    g.bl:=uid;g.state:='playing';g.rev:=g.rev+1;changed:=true;
  else
    if p_action='get' then
      select * into g from orynin_private.club_boards b where b.id=p_id and (b.wh=uid or b.bl=uid);
    else
      select * into g from orynin_private.club_boards b where b.id=p_id and (b.wh=uid or b.bl=uid) for update;
    end if;
    if not found then raise exception 'room_unavailable' using errcode='22023';end if;
  end if;
  side:=case when g.wh=uid then 'w' else 'b' end;
  if p_action in ('close','move') and (g.rev is distinct from p_rev or g.state not in ('waiting','playing')) then
    raise exception 'refresh_match' using errcode='22023';
  end if;
  if p_action='close' then
    g.state:='closed';g.rev:=g.rev+1;changed:=true;
  elsif p_action in ('move','join') then
    -- Lock both profile rows in stable order while checking active status and awarding the point.
    perform p.id from public.orynin_profiles p where p.id in (g.wh,g.bl) order by p.id for update;
    select count(*) into active_count from public.orynin_profiles p
      join orynin_private.club_settings s on p.id=s.profile_id and s.visible
      where p.id in (g.wh,g.bl) and p.membership='approved';
    if active_count<>(case when g.bl is null then 1 else 2 end) then
      raise exception 'player_unavailable' using errcode='22023';
    end if;
    if p_action='move' then
      if g.state<>'playing' or g.turn<>side then raise exception 'wrong_turn' using errcode='22023';end if;
      select cap into victim from orynin_private.d_moves(g.board,g.turn,g.forced)
        where src=p_src and dst=p_dst;
      if not found then raise exception 'illegal_move' using errcode='22023';end if;
      g:=orynin_private.d_step(g,p_src,p_dst,victim);
      if g.kind='cpu' then g:=orynin_private.d_cpu(g);end if;
      changed:=true;
      if g.state='won' then
        winner_id:=case when g.winner='w' then g.wh else g.bl end;
        if winner_id is not null then
          insert into orynin_private.club_results(profile_id,game_key,round_id,village_id,played_on,difficulty,half_points)
            select winner_id,'checkers',g.id::text,s.village_id,orynin_private.club_today(),g.level,2
            from orynin_private.club_settings s where s.profile_id=winner_id and s.visible;
        end if;
      end if;
    end if;
  end if;
  if changed then
    update orynin_private.club_boards set bl=g.bl,state=g.state,turn=g.turn,board=g.board,
      quiet=g.quiet,history=g.history,rev=g.rev,last_move=g.last_move,forced=g.forced,winner=g.winner,
      updated_at=clock_timestamp() where id=g.id;
  end if;
  if g.state='playing' and side=g.turn then
    select coalesce(jsonb_agg(jsonb_build_array(src,dst,cap) order by src,dst),'[]'::jsonb)
      into options from orynin_private.d_moves(g.board,g.turn,g.forced);
  end if;
  select s.public_name into opponent from orynin_private.club_settings s
    join public.orynin_profiles p on p.id=s.profile_id and p.membership='approved'
    where s.visible and s.profile_id=case when side='w' then g.bl else g.wh end;
  return jsonb_build_object('id',g.id,'kind',g.kind,'level',g.level,'state',g.state,'board',g.board,
    'side',side,'turn',g.turn,'forced',g.forced,'rev',g.rev,'last',g.last_move,'winner',g.winner,
    'moves',options,'opponent',opponent);
end $$;
revoke all on function public.orynin_checkers(text,uuid,text,integer,integer,integer) from public,anon,authenticated;
grant execute on function public.orynin_checkers(text,uuid,text,integer,integer,integer) to authenticated;

do $verify$
begin
  if has_table_privilege('authenticated','orynin_private.club_boards','SELECT,INSERT,UPDATE,DELETE')
    or has_table_privilege('anon','orynin_private.club_boards','SELECT,INSERT,UPDATE,DELETE')
    or has_function_privilege('anon','public.orynin_checkers(text,uuid,text,integer,integer,integer)','execute')
    or has_function_privilege('authenticated','orynin_private.d_moves(text,text,integer)','execute')
    or (select count(*) from orynin_private.d_moves('.b.b.b.bb.b.b.b..b.b.b.b................w.w.w.w..w.w.w.ww.w.w.w.','w'))<>7 then
      raise exception 'STOP: checkers installation failed validation';
  end if;
end $verify$;
notify pgrst,'reload schema';
commit;
