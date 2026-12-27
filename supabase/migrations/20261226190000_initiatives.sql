-- My Orynin: shared initiatives, votes, public discussion and moderation.
-- Apply in the project's SQL Editor as postgres. Non-destructive, transactional.
-- Admin enrollment is deliberately separate; never put private account identifiers in GitHub.
begin;
create schema if not exists orynin_private;

create table if not exists orynin_private.initiative_admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);
create table if not exists orynin_private.initiatives (
  id uuid primary key default gen_random_uuid(),
  author_id uuid references auth.users(id) on delete set null,
  client_key text,
  title text not null check (char_length(btrim(title)) between 3 and 160),
  body text not null check (char_length(btrim(body)) between 10 and 15000),
  tag text not null check (tag in ('Культура','Довкілля','Освіта','Економіка','Спорт','Інше')),
  status text not null default 'pending' check (status in ('pending','published','archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(author_id,client_key)
);
create table if not exists orynin_private.initiative_votes (
  initiative_id uuid not null references orynin_private.initiatives(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key(initiative_id,user_id)
);
create table if not exists orynin_private.initiative_comments (
  id uuid primary key default gen_random_uuid(),
  initiative_id uuid not null references orynin_private.initiatives(id) on delete cascade,
  author_id uuid references auth.users(id) on delete set null,
  body text not null check(char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now(),
  hidden boolean not null default false
);
create index if not exists orynin_initiative_status_created on orynin_private.initiatives(status,created_at desc,id);
create index if not exists orynin_initiative_author_created on orynin_private.initiatives(author_id,created_at desc);
create index if not exists orynin_initiative_comment_project on orynin_private.initiative_comments(initiative_id,created_at,id);
create index if not exists orynin_initiative_comment_author on orynin_private.initiative_comments(author_id,created_at desc);

alter table orynin_private.initiative_admins enable row level security;
alter table orynin_private.initiatives enable row level security;
alter table orynin_private.initiative_votes enable row level security;
alter table orynin_private.initiative_comments enable row level security;
revoke all on orynin_private.initiative_admins, orynin_private.initiatives,
  orynin_private.initiative_votes, orynin_private.initiative_comments from public,anon,authenticated;
-- No direct access policies: clients call the narrowly scoped functions below.
create or replace function orynin_private.initiative_is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from orynin_private.initiative_admins a where a.user_id=auth.uid())
$$;
create or replace function orynin_private.initiative_can_participate()
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and (
    orynin_private.initiative_is_admin()
    or exists(select 1 from public.orynin_profiles p where p.id=auth.uid() and p.membership='approved')
  )
$$;
revoke all on function orynin_private.initiative_is_admin(),orynin_private.initiative_can_participate() from public,anon,authenticated;

-- Only aggregated vote counts and public content are returned; private voter IDs
-- and account identifiers are never returned. Pending/archived entries are visible
-- only to their own author or the administrator.
create or replace function public.orynin_initiatives_list(p_offset integer default 0,p_scope text default 'public')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare u uuid := auth.uid(); admin boolean := orynin_private.initiative_is_admin();
  allowed boolean := orynin_private.initiative_can_participate(); result jsonb;
begin
  if p_scope not in ('public','mine','moderation') or p_offset is null or p_offset<0 or p_offset>100000 then raise exception 'invalid list' using errcode='22023'; end if;
  if p_scope='moderation' and not admin then raise exception 'not allowed' using errcode='42501'; end if;
  if p_scope='mine' and u is null then raise exception 'sign in required' using errcode='42501'; end if;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc,x.id desc),'[]'::jsonb) into result from (
    select i.id,i.title,i.body,i.tag,i.status,i.created_at,i.updated_at,
      (select count(*) from orynin_private.initiative_votes v where v.initiative_id=i.id) as votes,
      exists(select 1 from orynin_private.initiative_votes v where v.initiative_id=i.id and v.user_id=u) as voted,
      (select count(*) from orynin_private.initiative_comments c where c.initiative_id=i.id and not c.hidden) as comments,
      case when i.author_id=u then i.client_key else null end as client_key,
      coalesce(i.author_id=u,false) as own
    from orynin_private.initiatives i
    where (p_scope='public' and i.status='published')
       or (p_scope='mine' and i.author_id=u)
       or (p_scope='moderation' and i.status in ('pending','archived'))
    order by i.created_at desc,i.id desc offset p_offset limit 21
  ) x;
  return jsonb_build_object('items',result,'is_admin',admin,'can_participate',allowed,'signed_in',u is not null);
end;
$$;

create or replace function public.orynin_initiative_submit(p_title text,p_body text,p_tag text,p_client_key text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); existing uuid; result uuid;
begin
  if not orynin_private.initiative_can_participate() then raise exception 'not allowed' using errcode='42501'; end if;
  if p_title is null or p_body is null or p_tag is null or p_client_key is null
     or char_length(btrim(p_title)) not between 3 and 160 or char_length(btrim(p_body)) not between 10 and 15000
     or char_length(p_client_key) not between 1 and 100 or p_tag not in ('Культура','Довкілля','Освіта','Економіка','Спорт','Інше')
     then raise exception 'invalid submission' using errcode='22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended(u::text,6172));
  select id into existing from orynin_private.initiatives where author_id=u and client_key=p_client_key;
  if existing is not null then return existing; end if;
  if (select count(*) from orynin_private.initiatives where author_id=u and created_at>now()-interval '1 day') >= 10 then raise exception 'daily submission limit' using errcode='P0001'; end if;
  insert into orynin_private.initiatives(author_id,client_key,title,body,tag)
    values(u,p_client_key,btrim(p_title),btrim(p_body),p_tag) returning id into result;
  return result;
end;
$$;

create or replace function public.orynin_initiative_vote(p_id uuid,p_support boolean)
returns bigint language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); result bigint;
begin
  if not orynin_private.initiative_can_participate() then raise exception 'not allowed' using errcode='42501'; end if;
  if p_support is null then raise exception 'invalid vote' using errcode='22023'; end if;
  perform 1 from orynin_private.initiatives where id=p_id and status='published' for share;
  if not found then raise exception 'initiative unavailable' using errcode='42501'; end if;
  if p_support then
    insert into orynin_private.initiative_votes(initiative_id,user_id) values(p_id,u) on conflict do nothing;
  else
    delete from orynin_private.initiative_votes where initiative_id=p_id and user_id=u;
  end if;
  select count(*) into result from orynin_private.initiative_votes where initiative_id=p_id;
  return result;
end;
$$;

create or replace function public.orynin_initiative_comments(p_id uuid,p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare admin boolean := orynin_private.initiative_is_admin(); result jsonb;
begin
  if p_offset is null or p_offset<0 or p_offset>100000 then raise exception 'invalid offset' using errcode='22023'; end if;
  if not exists(select 1 from orynin_private.initiatives where id=p_id and (status='published' or admin)) then raise exception 'initiative unavailable' using errcode='42501'; end if;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc,x.id desc),'[]'::jsonb) into result from (
    select c.id,c.body,c.created_at,c.hidden,coalesce(p.display_name,'') as author
    from orynin_private.initiative_comments c left join public.orynin_profiles p on p.id=c.author_id
    where c.initiative_id=p_id and (not c.hidden or admin)
    order by c.created_at desc,c.id desc offset p_offset limit 21
  ) x;
  return result;
end;
$$;

create or replace function public.orynin_initiative_comment(p_id uuid,p_body text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); result uuid;
begin
  if not orynin_private.initiative_can_participate() then raise exception 'not allowed' using errcode='42501'; end if;
  if p_body is null or char_length(btrim(p_body)) not between 1 and 2000 then raise exception 'invalid comment' using errcode='22023'; end if;
  perform 1 from orynin_private.initiatives where id=p_id and status='published' for share;
  if not found then raise exception 'initiative unavailable' using errcode='42501'; end if;
  perform pg_advisory_xact_lock(hashtextextended(u::text,6173));
  if (select count(*) from orynin_private.initiative_comments where author_id=u and created_at>now()-interval '1 hour') >= 30 then raise exception 'comment limit' using errcode='P0001'; end if;
  insert into orynin_private.initiative_comments(initiative_id,author_id,body) values(p_id,u,btrim(p_body)) returning id into result;
  return result;
end;
$$;

create or replace function public.orynin_initiative_moderate(p_id uuid,p_title text,p_body text,p_tag text,p_status text)
returns uuid language plpgsql security definer set search_path = '' as $$
begin
  if not orynin_private.initiative_is_admin() then raise exception 'admin required' using errcode='42501'; end if;
  if p_title is null or p_body is null or p_tag is null or p_status is null
    or char_length(btrim(p_title)) not between 3 and 160 or char_length(btrim(p_body)) not between 10 and 15000
    or p_tag not in ('Культура','Довкілля','Освіта','Економіка','Спорт','Інше') or p_status not in ('pending','published','archived')
    then raise exception 'invalid moderation' using errcode='22023'; end if;
  update orynin_private.initiatives set title=btrim(p_title),body=btrim(p_body),tag=p_tag,status=p_status,updated_at=now() where id=p_id;
  if not found then raise exception 'initiative unavailable' using errcode='22023'; end if;
  return p_id;
end;
$$;
create or replace function public.orynin_initiative_hide_comment(p_id uuid,p_hidden boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
begin
  if not orynin_private.initiative_is_admin() then raise exception 'admin required' using errcode='42501'; end if;
  if p_hidden is null then raise exception 'invalid moderation' using errcode='22023'; end if;
  update orynin_private.initiative_comments set hidden=p_hidden where id=p_id;
  if not found then raise exception 'comment unavailable' using errcode='22023'; end if;
  return p_id;
end;
$$;

revoke all on function public.orynin_initiatives_list(integer,text),
  public.orynin_initiative_submit(text,text,text,text),
  public.orynin_initiative_vote(uuid,boolean),
  public.orynin_initiative_comments(uuid,integer),
  public.orynin_initiative_comment(uuid,text),
  public.orynin_initiative_moderate(uuid,text,text,text,text),
  public.orynin_initiative_hide_comment(uuid,boolean) from public,anon,authenticated;
grant execute on function public.orynin_initiatives_list(integer,text),
  public.orynin_initiative_comments(uuid,integer) to anon,authenticated;
grant execute on function public.orynin_initiative_submit(text,text,text,text),
  public.orynin_initiative_vote(uuid,boolean),
  public.orynin_initiative_comment(uuid,text),
  public.orynin_initiative_moderate(uuid,text,text,text,text),
  public.orynin_initiative_hide_comment(uuid,boolean) to authenticated;

-- Preserve the three proposals that were already public on the static site.
insert into orynin_private.initiatives(id,title,body,tag,status,created_at) values
('a1c00000-0000-4000-8000-000000000001','Оцифрування історії Ориніна','Зібрати старі світлини, мапи та усні спогади, зберегти їх для наступних поколінь.','Культура','published',now()-interval '3 seconds'),
('a1c00000-0000-4000-8000-000000000002','Чистий Жванчик','Організувати спільне прибирання берегів і дослідити можливості відновлення джерел.','Довкілля','published',now()-interval '4 seconds'),
('a1c00000-0000-4000-8000-000000000003','Освітній клуб для дітей та молоді','Об’єднати волонтерів і фахівців для занять з англійської, цифрових навичок та профорієнтації.','Освіта','published',now()-interval '5 seconds')
on conflict(id) do nothing;

notify pgrst, 'reload schema';
commit;
