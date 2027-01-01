-- Separate personal points, village credit and playing strength. Append after checkers.
begin;
do $preflight$
begin
  if to_regclass('orynin_private.club_boards') is null or to_regclass('orynin_private.club_skills') is not null then
    raise exception 'STOP: apply game club and checkers first, then apply ratings once';
  end if;
end $preflight$;
alter table orynin_private.club_boards
  drop constraint club_boards_board_check,
  add column game_key text not null default 'checkers' check(game_key in ('chess','checkers')),
  add column rights text not null default 'KQkq',
  add column ep int,
  add column report jsonb,
  add column white_village text, add column black_village text,
  add constraint club_boards_board_check check(length(board)=64 and
    case when game_key='chess' then kind='online' and board !~ '[^.pnbrqkPNBRQK]' else board !~ '[^.wbWBx]' end);
alter table orynin_private.club_results
  add column team_eligible boolean not null default true,
  add column duel boolean not null default false;
-- For any earlier checkers wins use the opponent's club village. With no opponent
-- record we conservatively exclude that board from village points.
update orynin_private.club_boards g set
  white_village=(select village_id from orynin_private.club_settings where profile_id=g.wh),
  black_village=(select village_id from orynin_private.club_settings where profile_id=g.bl)
where g.kind='online' and g.bl is not null;
update orynin_private.club_results r set duel=true,team_eligible=coalesce(r.village_id<>
    case when g.wh=r.profile_id then g.black_village else g.white_village end,false)
  from orynin_private.club_boards g where r.round_id=g.id::text and r.game_key='checkers' and g.kind='online';

create table orynin_private.club_skills (
  profile_id uuid not null references public.orynin_profiles(id) on delete cascade,
  game_key text not null check(game_key in ('chess','checkers')),
  rating float8 not null default 1200, rd float8 not null default 200,
  games int not null default 0, last_day date,
  primary key(profile_id,game_key)
);
alter table orynin_private.club_skills enable row level security;
revoke all on orynin_private.club_skills from public,anon,authenticated;

-- Glicko (Mark Glickman, https://www.glicko.net/glicko/glicko.pdf).
-- One game per rating period. Club parameters: 1200 ± 200 RD, floor 30.
create function orynin_private.club_rate(r float8,rd float8,opp float8,opp_rd float8,score float8)
returns float8[] language sql immutable strict set search_path='' as $$
  with q as (select ln(10::float8)/400 k),
  g as (select k,1/sqrt(1+3*(k*opp_rd/pi())^2) w from q),
  e as (select k,w,1/(1+power(10::float8,-w*(r-opp)/400)) expected from g),
  v as (select k,w,expected,1/(1/(rd*rd)+k*k*w*w*expected*(1-expected)) var from e)
  select array[r+var*k*w*(score-expected),greatest(30::float8,sqrt(var))] from v
$$;
create function orynin_private.club_finish(g orynin_private.club_boards)
returns jsonb language plpgsql set search_path='' as $$
declare
  a orynin_private.club_skills; b orynin_private.club_skills;
  an float8[]; bn float8[]; today date:=orynin_private.club_today();
  s float8; team boolean; winner_id uuid;
begin
  if g.state not in ('won','draw') or g.report is not null then raise exception 'Invalid finish'; end if;
  if g.kind='cpu' then
    if g.winner='w' then
      insert into orynin_private.club_results(profile_id,game_key,round_id,village_id,played_on,difficulty,half_points)
      select g.wh,g.game_key,g.id::text,village_id,today,g.level,2 from orynin_private.club_settings where profile_id=g.wh;
    end if;
    return null;
  end if;
  if g.bl is null or g.black_village is null or g.white_village is null then raise exception 'Missing opponent';end if;
  s:=case when g.state='draw' then 0.5 when g.winner='w' then 1 when g.winner='b' then 0 end;
  team:=g.white_village<>g.black_village;
  -- Atomic with the terminal move. The primary key prevents duplicate awards.
  insert into orynin_private.club_results(profile_id,game_key,round_id,village_id,played_on,difficulty,half_points,team_eligible,duel)
  values (g.wh,g.game_key,g.id::text,g.white_village,today,g.level,(s*2)::int,team,true),
         (g.bl,g.game_key,g.id::text,g.black_village,today,g.level,((1-s)*2)::int,team,true);
  insert into orynin_private.club_skills(profile_id,game_key) values(g.wh,g.game_key),(g.bl,g.game_key)
    on conflict do nothing;
  select * into strict a from orynin_private.club_skills where profile_id=g.wh and game_key=g.game_key for update;
  select * into strict b from orynin_private.club_skills where profile_id=g.bl and game_key=g.game_key for update;
  -- Uncertainty increases with elapsed days, up to 350. Use both pre-match records.
  a.rd:=least(350,sqrt(a.rd*a.rd+64*greatest(0,today-a.last_day)));
  b.rd:=least(350,sqrt(b.rd*b.rd+64*greatest(0,today-b.last_day)));
  an:=orynin_private.club_rate(a.rating,a.rd,b.rating,b.rd,s);
  bn:=orynin_private.club_rate(b.rating,b.rd,a.rating,a.rd,1-s);
  update orynin_private.club_skills set rating=an[1],rd=an[2],games=games+1,last_day=today
    where profile_id=g.wh and game_key=g.game_key;
  update orynin_private.club_skills set rating=bn[1],rd=bn[2],games=games+1,last_day=today
    where profile_id=g.bl and game_key=g.game_key;
  return jsonb_build_object('team',team,
    'w',jsonb_build_object('before',round(a.rating),'after',round(an[1]),'points',s),
    'b',jsonb_build_object('before',round(b.rating),'after',round(bn[1]),'points',1-s));
end $$;
revoke all on function orynin_private.club_rate(float8,float8,float8,float8,float8),
 orynin_private.club_finish(orynin_private.club_boards) from public,anon,authenticated;

-- Do not let a player change the credited village mid-duel.
create function orynin_private.fixed_village() returns trigger language plpgsql set search_path='' as $$
begin
 if new.village_id<>old.village_id and exists(select 1 from orynin_private.club_boards b
    where b.kind='online' and b.state='playing' and old.profile_id in (b.wh,b.bl)) then
    raise exception 'Finish the active duel first' using errcode='22023';
 end if;
 return new;
end $$;
revoke all on function orynin_private.fixed_village() from public,anon,authenticated;
create trigger club_village_lock before update of village_id on orynin_private.club_settings
for each row execute function orynin_private.fixed_village();

-- Zero-based a8..h1. White uppercase. Attack geometry also includes pinned pieces.
create function orynin_private.c_line(b text,s int,t int) returns boolean
language plpgsql immutable strict set search_path='' as $$
declare delta int:=8*sign(t/8-s/8)+sign(t%8-s%8); i int:=s+delta;
begin
 if s=t or (t/8<>s/8 and t%8<>s%8 and abs(t/8-s/8)<>abs(t%8-s%8)) then return false;end if;
 while i<>t loop
   if substr(b,i+1,1)<>'.' then return false;end if;
   i:=i+delta;
 end loop;
 return true;
end $$;
create function orynin_private.c_threat(b text,t int,att text) returns boolean
language plpgsql immutable strict set search_path='' as $$
declare p text; x int; y int; line boolean; diag boolean;
begin
 for s in 0..63 loop
   p:=substr(b,s+1,1);
   if p='.' or (p=upper(p))<>(att='w') then continue;end if;
   x:=abs(t%8-s%8);y:=abs(t/8-s/8);line:=(x=0 or y=0);diag:=(x=y);
   case lower(p)
    when 'p' then if x=1 and t/8-s/8=(case att when 'w' then -1 else 1 end) then return true;end if;
    when 'n' then if x*y=2 then return true;end if;
    when 'k' then if greatest(x,y)=1 then return true;end if;
    else if ((diag and lower(p)<>'r') or (line and lower(p)<>'b')) and orynin_private.c_line(b,s,t) then return true;end if;
   end case;
 end loop;
 return false;
end $$;

create function orynin_private.c_try(b text,side text,rights text,ep int,s int,t int,promo text default null)
returns text language plpgsql immutable set search_path='' as $$
declare
 p text; dest text; enemy text; king text; rook text; home int; corner int; dx int; dy int; step int;
 k int; mid int; castle text; pawn text; x int;y int;
begin
 if s is null or t is null or s not between 0 and 63 or t not between 0 and 63 or s=t then return null;end if;
 p:=substr(b,s+1,1);dest:=substr(b,t+1,1);
 if p='.' or (upper(p)=p)<>(side='w') or lower(dest)='k' or
    (dest<>'.' and (upper(dest)=dest)=(side='w')) then return null;end if;
 if side='w' then enemy:='b';king:='K';rook:='R';home:=60;step:=-1;pawn:='p';
 else enemy:='w';king:='k';rook:='r';home:=4;step:=1;pawn:='P';end if;
 dx:=t%8-s%8;dy:=t/8-s/8;x:=abs(dx);y:=abs(dy);
 if promo is not null and (lower(p)<>'p' or t/8 not in (0,7)) then return null;end if;
 case lower(p)
  when 'p' then
   if x=0 and dest='.' then
     if dy<>step and not (dy=2*step and s/8=(case side when 'w' then 6 else 1 end)
       and substr(b,s+8*step+1,1)='.') then return null;end if;
   elsif x=1 and dy=step then
     if dest='.' then
       if ep is distinct from t or substr(b,t-8*step+1,1)<>pawn then return null;end if;
       b:=overlay(b placing '.' from t-8*step+1 for 1);
     end if;
   else return null;
   end if;
   if t/8 in (0,7) then
     promo:=coalesce(promo,'q'); if promo not in ('q','r','b','n') then return null; end if;
     p:=case side when 'w' then upper(promo) else promo end;
   end if;
  when 'n' then if x*y<>2 then return null;end if;
  when 'k' then
    if x=2 and y=0 and s=home then
      corner:=home+case when dx>0 then 3 else -4 end;
      mid:=(s+t)/2;
      castle:=case when dx>0 then 'k' else 'q' end;
      if side='w' then castle:=upper(castle);end if;
      if strpos(rights,castle)=0 or substr(b,corner+1,1)<>rook
        or not orynin_private.c_line(b,home,corner)
        or orynin_private.c_threat(b,s,enemy)
        or orynin_private.c_threat(overlay(b placing '.' from s+1 for 1),mid,enemy) then return null;end if;
      b:=overlay(overlay(b placing '.' from corner+1 for 1) placing rook from mid+1 for 1);
    elsif greatest(x,y)<>1 then return null;
    end if;
  when 'b' then if x<>y or not orynin_private.c_line(b,s,t) then return null;end if;
  when 'r' then if (x<>0 and y<>0) or not orynin_private.c_line(b,s,t) then return null;end if;
  when 'q' then if not orynin_private.c_line(b,s,t) then return null;end if;
  else return null;
 end case;
 b:=overlay(overlay(b placing '.' from s+1 for 1) placing p from t+1 for 1);
 k:=strpos(b,king)-1;
 if k<0 or orynin_private.c_threat(b,k,enemy) then return null;end if;
 return b;
end $$;
create function orynin_private.c_step(g orynin_private.club_boards,s int,t int,promo text)
returns orynin_private.club_boards language plpgsql set search_path='' as $$
declare
 next_board text; oldside text:=g.turn; p text; next_key text; can_play boolean:=false;
 pieces text; bishops int:=0; ep_ok boolean:=false; k int; src int;
begin
 next_board:=orynin_private.c_try(g.board,g.turn,g.rights,g.ep,s,t,promo);
 if next_board is null then raise exception 'illegal_move' using errcode='22023'; end if;
 p:=substr(g.board,s+1,1);
 g.quiet:=case when lower(p)='p' or substr(g.board,t+1,1)<>'.' then 0 else g.quiet+1 end;
 if p='K' then g.rights:=translate(g.rights,'KQ','');end if;
 if p='k' then g.rights:=translate(g.rights,'kq','');end if;
 if 0 in (s,t) then g.rights:=replace(g.rights,'q','');end if;
 if 7 in (s,t) then g.rights:=replace(g.rights,'k','');end if;
 if 56 in (s,t) then g.rights:=replace(g.rights,'Q','');end if;
 if 63 in (s,t) then g.rights:=replace(g.rights,'K','');end if;
 g.rev:=g.rev+1;g.board:=next_board;g.last_move:=array[s,t];g.turn:=case g.turn when 'w' then 'b' else 'w' end;
 g.ep:=null;
 if lower(p)='p' and abs(s-t)=16 then
   -- Include en passant in a repetition key only if a legal capture exists.
   foreach src in array array[t-1,t+1] loop
     if lower(substr(g.board,src+1,1))='p' and orynin_private.c_try(g.board,g.turn,g.rights,(s+t)/2,src,(s+t)/2) is not null then
       g.ep:=(s+t)/2;
     end if;
   end loop;
 end if;
 next_key:=g.board||g.turn||g.rights||':'||coalesce(g.ep::text,'-');
 g.history:=case when g.quiet=0 then array[next_key] else array_append(g.history,next_key) end;
 <<legal>>
 for i in 0..63 loop
   p:=substr(g.board,i+1,1); if p='.' or (p=upper(p))<>(g.turn='w') then continue;end if;
   for j in 0..63 loop
     if orynin_private.c_try(g.board,g.turn,g.rights,g.ep,i,j) is not null then
       can_play:=true;exit legal;
     end if;
   end loop;
 end loop;
 if not can_play then
   k:=strpos(g.board,case g.turn when 'w' then 'K' else 'k' end)-1;
   if orynin_private.c_threat(g.board,k,oldside) then g.state:='won';g.winner:=oldside;
   else g.state:='draw';end if;
 elsif g.quiet>=100 or cardinality(array_positions(g.history,next_key))>=3 then g.state:='draw';
 else
   pieces:=translate(lower(g.board),'.k','');
   if pieces in ('','b','n') then g.state:='draw';
   elsif pieces !~ '[^b]' then
     for i in 0..63 loop
       if lower(substr(g.board,i+1,1))='b' then bishops:=bishops | (1<<((i/8+i%8)%2));end if;
     end loop;
     if bishops<>3 then g.state:='draw';end if;
   end if;
 end if;
 return g;
end $$;
revoke all on function orynin_private.c_line(text,int,int),orynin_private.c_threat(text,int,text),
  orynin_private.c_try(text,text,text,int,int,int,text),
  orynin_private.c_step(orynin_private.club_boards,int,int,text) from public,anon,authenticated;

create function orynin_private.board_action(p_game text,p_promotion text,p_action text,p_id uuid default null,p_level text default null,
  p_src int default null,p_dst int default null,p_rev int default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  uid uuid:=auth.uid();g orynin_private.club_boards;side text;victim integer;
  opponent text;active_count int;options jsonb:='[]';changed boolean:=false;
begin
  if not orynin_private.club_allowed() or uid is null then
    raise exception 'Club preview restricted' using errcode='42501';
  end if;
  if p_game not in ('checkers','chess') or (p_game='chess' and p_action='cpu') then
    raise exception 'Bad game' using errcode='22023';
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
    if exists(select 1 from orynin_private.club_boards b where b.game_key=p_game and (b.wh=uid or b.bl=uid)
      and b.state in ('waiting','playing')) then raise exception 'active_match' using errcode='22023';end if;
  end if;
  if p_action='resume' then
    select * into g from orynin_private.club_boards b where b.game_key=p_game and (b.wh=uid or b.bl=uid)
      and b.state in ('waiting','playing') order by b.updated_at desc limit 1;
    if not found then return jsonb_build_object('state','idle');end if;
  elsif p_action in ('cpu','online') then
    if p_level is null or p_level not in ('easy','medium','hard') then
      raise exception 'Invalid level' using errcode='22023';
    end if;
    if p_game='chess' then
      insert into orynin_private.club_boards(wh,game_key,kind,level,state,board,history)
        values(uid,p_game,'online','medium','waiting',
          'rnbqkbnrpppppppp................................PPPPPPPPRNBQKBNR',
          array['rnbqkbnrpppppppp................................PPPPPPPPRNBQKBNRwKQkq:-']) returning * into g;
    else
      insert into orynin_private.club_boards(wh,kind,level,state)
        values(uid,p_action,p_level,case when p_action='cpu' then 'playing' else 'waiting' end) returning * into g;
    end if;
  elsif p_action='join' then
    select * into g from orynin_private.club_boards b where b.game_key=p_game and b.id=p_id and b.state='waiting'
      and b.kind='online' and b.bl is null and b.wh<>uid for update;
    if not found then raise exception 'room_unavailable' using errcode='22023';end if;
    g.bl:=uid;g.state:='playing';g.rev:=g.rev+1;changed:=true;
  else
    if p_action='get' then
      select * into g from orynin_private.club_boards b where b.game_key=p_game and b.id=p_id and (b.wh=uid or b.bl=uid);
    else
      select * into g from orynin_private.club_boards b where b.game_key=p_game and b.id=p_id and (b.wh=uid or b.bl=uid) for update;
    end if;
    if not found then raise exception 'room_unavailable' using errcode='22023';end if;
  end if;
  side:=case when g.wh=uid then 'w' else 'b' end;
  if p_action in ('close','move') and (g.rev is distinct from p_rev or g.state not in ('waiting','playing')) then
    raise exception 'refresh_match' using errcode='22023';
  end if;
  if p_action='close' and (g.state='waiting' or g.kind='cpu' or g.rev<3 or exists(
    select 1 from public.orynin_profiles p left join orynin_private.club_settings s on p.id=s.profile_id
    where p.id in (g.wh,g.bl) and (p.membership<>'approved' or s.visible is not true))) then
    g.state:='closed';g.rev:=g.rev+1;changed:=true;
  elsif p_action in ('move','join','close') then
    -- Lock both profile rows in stable order while checking active status and awarding the point.
    perform p.id from public.orynin_profiles p where p.id in (g.wh,g.bl) order by p.id for update;
    select count(*) into active_count from public.orynin_profiles p
      join orynin_private.club_settings s on p.id=s.profile_id and s.visible
      where p.id in (g.wh,g.bl) and p.membership='approved';
    if active_count<>(case when g.bl is null then 1 else 2 end) then
      raise exception 'player_unavailable' using errcode='22023';
    end if;
    if p_action='join' then
      select village_id into g.white_village from orynin_private.club_settings where profile_id=g.wh;
      select village_id into g.black_village from orynin_private.club_settings where profile_id=g.bl;
    elsif p_action='close' then
      -- After both players have moved, ending an online game counts as resignation.
      g.state:='won';g.winner:=case side when 'w' then 'b' else 'w' end;g.rev:=g.rev+1;changed:=true;
    elsif p_action='move' then
      if g.state<>'playing' or g.turn<>side then raise exception 'wrong_turn' using errcode='22023';end if;
      if p_game='chess' then
        g:=orynin_private.c_step(g,p_src,p_dst,p_promotion);
      else
        select cap into victim from orynin_private.d_moves(g.board,g.turn,g.forced)
          where src=p_src and dst=p_dst;
        if not found then raise exception 'illegal_move' using errcode='22023';end if;
        g:=orynin_private.d_step(g,p_src,p_dst,victim);
        if g.kind='cpu' then g:=orynin_private.d_cpu(g);end if;
      end if;
      changed:=true;
    end if;
    if g.state in ('won','draw') then g.report:=orynin_private.club_finish(g); end if;
  end if;
  if changed then
    update orynin_private.club_boards set bl=g.bl,state=g.state,turn=g.turn,board=g.board,
      rights=g.rights,ep=g.ep,report=g.report,white_village=g.white_village,black_village=g.black_village,
      quiet=g.quiet,history=g.history,rev=g.rev,last_move=g.last_move,forced=g.forced,winner=g.winner,
      updated_at=clock_timestamp() where id=g.id;
  end if;
  if p_game='checkers' and g.state='playing' and side=g.turn then
    select coalesce(jsonb_agg(jsonb_build_array(src,dst,cap) order by src,dst),'[]'::jsonb)
      into options from orynin_private.d_moves(g.board,g.turn,g.forced);
  end if;
  select s.public_name into opponent from orynin_private.club_settings s
    join public.orynin_profiles p on p.id=s.profile_id and p.membership='approved'
    where s.visible and s.profile_id=case when side='w' then g.bl else g.wh end;
  return jsonb_build_object('id',g.id,'kind',g.kind,'level',g.level,'state',g.state,'board',g.board,
    'side',side,'turn',g.turn,'forced',g.forced,'rev',g.rev,'last',g.last_move,'winner',g.winner,
    'game',p_game,'rights',g.rights,'ep',g.ep,'report',g.report,'quiet',g.quiet,
    'team',g.white_village<>g.black_village,'moves',options,'opponent',opponent);
end $$;

revoke all on function orynin_private.board_action(text,text,text,uuid,text,int,int,int) from public,anon,authenticated;
create or replace function public.orynin_checkers(p_action text,p_id uuid default null,p_level text default null,
  p_src int default null,p_dst int default null,p_rev int default null)
returns jsonb language sql security definer set search_path='' as $$
  select orynin_private.board_action('checkers',null,p_action,p_id,p_level,p_src,p_dst,p_rev)
$$;
create function public.orynin_chess(p_action text,p_id uuid default null,p_src int default null,p_dst int default null,
  p_rev int default null,p_promotion text default null)
returns jsonb language sql security definer set search_path='' as $$
  select orynin_private.board_action('chess',p_promotion,p_action,p_id,'medium',p_src,p_dst,p_rev)
$$;
create function public.orynin_standings(p_game text,p_period text,p_difficulty text,p_skill boolean)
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
  if p_game is null or p_game not in ('all','daily-sequence','checkers','chess') or p_skill is null
     or (p_skill and (p_game not in ('chess','checkers') or p_difficulty<>'all' or p_period<>'all')) then
    raise exception 'Invalid game or rating period' using errcode='22023';
  end if;
  -- Only a time-independent skill list may show Glicko. All period lists use match points.
  with participants as (
    select s.profile_id,s.public_name,s.village_id from orynin_private.club_settings s
      join public.orynin_profiles p on p.id=s.profile_id and p.membership='approved'
      where s.visible and (to_regclass('orynin_private.analytics_owner') is null or s.profile_id=auth.uid())
  ), eligible as (
    select r.profile_id,r.village_id,r.half_points,r.team_eligible,s.public_name,s.village_id current_village
    from orynin_private.club_results r join participants s on s.profile_id=r.profile_id
    where r.played_on between start_day and d and (p_game='all' or r.game_key=p_game)
      and (p_difficulty='all' or (not r.duel and r.difficulty=p_difficulty))
  ), ps as (
    select profile_id,public_name,current_village village_id,sum(half_points)::numeric/2 score,count(*) as games
    from eligible where not p_skill group by profile_id,public_name,current_village
    union all
    select s.profile_id,s.public_name,s.village_id,round(k.rating)::numeric,k.games
    from participants s join orynin_private.club_skills k on s.profile_id=k.profile_id
      where p_skill and k.game_key=p_game and k.games>0
  ), player_ranks as (
    select *,rank() over(order by score desc) as position from ps
  ), vs as (
    select v.id,v.sort_order,coalesce(sum(e.half_points),0) as score,count(distinct e.profile_id) as players
    from orynin_private.club_villages v left join eligible e on e.village_id=v.id and e.team_eligible and e.half_points>0
    group by v.id,v.sort_order
  ), village_ranks as (
    select *,rank() over(order by score desc) as position from vs
  )
  select jsonb_build_object(
    'game',p_game,'skill',p_skill,'period',p_period,'difficulty',p_difficulty,'start',start_day::text,'end',d::text,
    'player_count',(select count(*) from player_ranks),
    'my_rank',(select position from player_ranks where profile_id=auth.uid()),
    'players',(select coalesce(jsonb_agg(jsonb_build_object('rank',position,'name',public_name,
      'village',village_id,'points',score,'games',games) order by position,public_name,village_id,profile_id),'[]'::jsonb)
      from (select * from player_ranks order by position,public_name,village_id,profile_id limit 100) a),
    'villages',(select jsonb_agg(jsonb_build_object('rank',case when score>0 then position else null end,
      'village',id,'points',score/2.0,'players',players,'average',case when players>0 then round(score/(2.0*players),2) else 0 end)
      order by position,sort_order) from village_ranks)
  ) into payload;
  return payload;
end $$;


-- Preserve compatibility with clients that only use the combined points list.
create or replace function public.orynin_club_rankings(p_period text,p_difficulty text default 'all')
returns jsonb language sql security definer set search_path='' as $$
  select public.orynin_standings('all',p_period,p_difficulty,false)
$$;
revoke all on function public.orynin_chess(text,uuid,int,int,int,text), public.orynin_checkers(text,uuid,text,int,int,int),
  public.orynin_standings(text,text,text,boolean),public.orynin_club_rankings(text,text) from public,anon,authenticated;
grant execute on function public.orynin_chess(text,uuid,int,int,int,text),public.orynin_checkers(text,uuid,text,int,int,int),
  public.orynin_standings(text,text,text,boolean),public.orynin_club_rankings(text,text) to authenticated;
do $check$
begin
 if has_table_privilege('authenticated','orynin_private.club_skills','SELECT,INSERT,UPDATE,DELETE')
    or has_function_privilege('anon','public.orynin_chess(text,uuid,int,int,int,text)','execute')
    or has_function_privilege('anon','public.orynin_standings(text,text,text,boolean)','execute')
    or has_function_privilege('authenticated','orynin_private.club_finish(orynin_private.club_boards)','execute')
    or (orynin_private.club_rate(1200,200,1200,200,1))[1]<=1200 then
    raise exception 'STOP: rating setup check failed';
 end if;
end $check$;
notify pgrst,'reload schema';
commit;
