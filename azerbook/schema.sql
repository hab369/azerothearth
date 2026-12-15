-- azerbook web: database schema, security rules and import function for Supabase.
-- Run once in Supabase > SQL Editor (safe to run again).

create extension if not exists pgcrypto;

-- ---------- tables ----------
create table if not exists public.profiles (
  id          uuid primary key default gen_random_uuid(),
  owner       uuid unique references auth.users(id) on delete set null,
  name        text not null,
  class       text not null default 'WARRIOR',
  race        text not null default '',
  level       int  not null default 1 check (level between 1 and 100),
  guild       text not null default '',
  zone        text not null default '',
  bio         text not null default '' check (char_length(bio) <= 300),
  status      text not null default '' check (char_length(status) <= 120),
  rel         text not null default '',
  home        text not null default '' check (char_length(home) <= 60),
  mood        text not null default '' check (char_length(mood) <= 40),
  activity    text not null default '',
  lfg         boolean not null default false,
  from_game   boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint profiles_name_len check (char_length(name) between 2 and 40)
);
create unique index if not exists profiles_name_key on public.profiles (lower(name));

create table if not exists public.posts (
  id          uuid primary key default gen_random_uuid(),
  author      uuid not null references public.profiles(id) on delete cascade,
  target      uuid references public.profiles(id) on delete cascade,
  text        text not null check (char_length(text) between 1 and 400),
  pub         boolean not null default true,
  story       boolean not null default false,
  ev          jsonb,
  game_id     text unique,
  created_at  timestamptz not null default now()
);
create index if not exists posts_created_idx on public.posts (created_at desc);

create table if not exists public.likes (
  post_id     uuid not null references public.posts(id) on delete cascade,
  profile_id  uuid not null references public.profiles(id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (post_id, profile_id)
);

create table if not exists public.comments (
  id          uuid primary key default gen_random_uuid(),
  post_id     uuid not null references public.posts(id) on delete cascade,
  author      uuid not null references public.profiles(id) on delete cascade,
  text        text not null check (char_length(text) between 1 and 200),
  game_id     text unique,
  created_at  timestamptz not null default now()
);
create index if not exists comments_post_idx on public.comments (post_id, created_at);

create table if not exists public.friendships (
  a           uuid not null references public.profiles(id) on delete cascade,
  b           uuid not null references public.profiles(id) on delete cascade,
  requester   uuid not null references public.profiles(id) on delete cascade,
  status      text not null default 'pending' check (status in ('pending','accepted')),
  created_at  timestamptz not null default now(),
  primary key (a, b),
  check (a < b),
  check (requester = a or requester = b)
);

create table if not exists public.rsvps (
  post_id     uuid not null references public.posts(id) on delete cascade,
  profile_id  uuid not null references public.profiles(id) on delete cascade,
  status      text not null check (status in ('going','maybe')),
  role        text check (role in ('tank','heal','dps')),
  created_at  timestamptz not null default now(),
  primary key (post_id, profile_id)
);

create table if not exists public.journal (
  id          bigserial primary key,
  profile_id  uuid not null references public.profiles(id) on delete cascade,
  t           timestamptz not null default now(),
  kind        text not null default 'note',
  text        text not null check (char_length(text) between 1 and 200),
  lvl         int,
  zone        text,
  unique (profile_id, t, text)
);

create table if not exists public.notifications (
  id          bigserial primary key,
  profile_id  uuid not null references public.profiles(id) on delete cascade,
  actor       uuid references public.profiles(id) on delete cascade,
  kind        text not null,
  post_id     uuid references public.posts(id) on delete cascade,
  read        boolean not null default false,
  created_at  timestamptz not null default now()
);
create index if not exists notifications_owner_idx on public.notifications (profile_id, created_at desc);

-- ---------- helpers ----------
create or replace function public.me() returns uuid
language sql stable security definer set search_path = public as $$
  select id from public.profiles where owner = auth.uid()
$$;

create or replace function public.are_friends(x uuid, y uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select x is not null and y is not null and exists (
    select 1 from public.friendships
    where a = least(x, y) and b = greatest(x, y) and status = 'accepted')
$$;

create or replace function public.can_see_post(p public.posts) returns boolean
language sql stable security definer set search_path = public as $$
  select p.pub
      or p.author = public.me()
      or p.target = public.me()
      or public.are_friends(p.author, public.me())
      or (p.target is not null and public.are_friends(p.target, public.me()))
$$;

-- ---------- row level security ----------
alter table public.profiles      enable row level security;
alter table public.posts         enable row level security;
alter table public.likes         enable row level security;
alter table public.comments      enable row level security;
alter table public.friendships   enable row level security;
alter table public.rsvps         enable row level security;
alter table public.journal       enable row level security;
alter table public.notifications enable row level security;

drop policy if exists "profiles read"   on public.profiles;
drop policy if exists "profiles insert" on public.profiles;
drop policy if exists "profiles update" on public.profiles;
drop policy if exists "profiles delete" on public.profiles;
create policy "profiles read"   on public.profiles for select using (true);
create policy "profiles insert" on public.profiles for insert to authenticated with check (owner = auth.uid() and not from_game);
create policy "profiles update" on public.profiles for update to authenticated using (owner = auth.uid()) with check (owner = auth.uid());
create policy "profiles delete" on public.profiles for delete to authenticated using (owner = auth.uid());

drop policy if exists "posts read"   on public.posts;
drop policy if exists "posts insert" on public.posts;
drop policy if exists "posts delete" on public.posts;
create policy "posts read"   on public.posts for select using (public.can_see_post(posts));
create policy "posts insert" on public.posts for insert to authenticated with check (
  author = public.me() and game_id is null
  and (target is null or target = author or public.are_friends(target, author)));
create policy "posts delete" on public.posts for delete to authenticated using (author = public.me() or target = public.me());

drop policy if exists "likes read"   on public.likes;
drop policy if exists "likes insert" on public.likes;
drop policy if exists "likes delete" on public.likes;
create policy "likes read"   on public.likes for select using (true);
create policy "likes insert" on public.likes for insert to authenticated with check (profile_id = public.me());
create policy "likes delete" on public.likes for delete to authenticated using (profile_id = public.me());

drop policy if exists "comments read"   on public.comments;
drop policy if exists "comments insert" on public.comments;
drop policy if exists "comments delete" on public.comments;
create policy "comments read"   on public.comments for select using (true);
create policy "comments insert" on public.comments for insert to authenticated with check (
  author = public.me() and game_id is null
  and exists (select 1 from public.posts p where p.id = post_id and public.can_see_post(p)));
create policy "comments delete" on public.comments for delete to authenticated using (
  author = public.me() or exists (select 1 from public.posts p where p.id = post_id and p.author = public.me()));

drop policy if exists "friends read"   on public.friendships;
drop policy if exists "friends insert" on public.friendships;
drop policy if exists "friends update" on public.friendships;
drop policy if exists "friends delete" on public.friendships;
create policy "friends read"   on public.friendships for select using (true);
create policy "friends insert" on public.friendships for insert to authenticated with check (
  requester = public.me() and status = 'pending' and (a = public.me() or b = public.me()));
create policy "friends update" on public.friendships for update to authenticated
  using ((a = public.me() or b = public.me()) and requester <> public.me())
  with check (status = 'accepted');
create policy "friends delete" on public.friendships for delete to authenticated using (a = public.me() or b = public.me());

drop policy if exists "rsvps read"   on public.rsvps;
drop policy if exists "rsvps write"  on public.rsvps;
create policy "rsvps read"  on public.rsvps for select using (true);
create policy "rsvps write" on public.rsvps for all to authenticated using (profile_id = public.me()) with check (profile_id = public.me());

drop policy if exists "journal read"  on public.journal;
drop policy if exists "journal write" on public.journal;
create policy "journal read"  on public.journal for select using (true);
create policy "journal write" on public.journal for all to authenticated using (profile_id = public.me()) with check (profile_id = public.me());

drop policy if exists "notes read"   on public.notifications;
drop policy if exists "notes update" on public.notifications;
drop policy if exists "notes delete" on public.notifications;
create policy "notes read"   on public.notifications for select to authenticated using (profile_id = public.me());
create policy "notes update" on public.notifications for update to authenticated using (profile_id = public.me()) with check (profile_id = public.me());
create policy "notes delete" on public.notifications for delete to authenticated using (profile_id = public.me());

-- ---------- notifications (made by triggers, never during an import) ----------
create or replace function public.notify(target uuid, actor uuid, kind text, post uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if coalesce(current_setting('azb.importing', true), '') = 'on' then return; end if;
  if target is null or target = actor then return; end if;
  if exists (select 1 from public.profiles where id = target and owner is null) then return; end if;
  insert into public.notifications (profile_id, actor, kind, post_id) values (target, actor, kind, post);
end $$;

create or replace function public.notify_mentions(body text, actor uuid, post uuid)
returns void language plpgsql security definer set search_path = public as $$
declare m text[]; pid uuid;
begin
  for m in select regexp_matches(body, '@([A-Za-z][A-Za-z'']+(?: [A-Z][A-Za-z'']+)?)', 'g') loop
    select id into pid from public.profiles where lower(name) = lower(m[1]);
    if pid is null then
      select id into pid from public.profiles where lower(name) = lower(split_part(m[1], ' ', 1));
    end if;
    perform public.notify(pid, actor, 'mention', post);
  end loop;
end $$;

create or replace function public.on_post() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.target is not null then perform public.notify(new.target, new.author, 'wall', new.id); end if;
  perform public.notify_mentions(new.text, new.author, new.id);
  return new;
end $$;
drop trigger if exists on_post on public.posts;
create trigger on_post after insert on public.posts for each row execute function public.on_post();

create or replace function public.on_like() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.notify((select author from public.posts where id = new.post_id), new.profile_id, 'like', new.post_id);
  return new;
end $$;
drop trigger if exists on_like on public.likes;
create trigger on_like after insert on public.likes for each row execute function public.on_like();

create or replace function public.on_comment() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.notify((select author from public.posts where id = new.post_id), new.author, 'comment', new.post_id);
  perform public.notify_mentions(new.text, new.author, new.post_id);
  return new;
end $$;
drop trigger if exists on_comment on public.comments;
create trigger on_comment after insert on public.comments for each row execute function public.on_comment();

create or replace function public.on_friend() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform public.notify(case when new.requester = new.a then new.b else new.a end, new.requester, 'friend_request', null);
  elsif new.status = 'accepted' and old.status = 'pending' then
    perform public.notify(new.requester, case when new.requester = new.a then new.b else new.a end, 'friend_accept', null);
  end if;
  return new;
end $$;
drop trigger if exists on_friend on public.friendships;
create trigger on_friend after insert or update on public.friendships for each row execute function public.on_friend();

create or replace function public.on_rsvp() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.notify((select author from public.posts where id = new.post_id), new.profile_id, 'rsvp', new.post_id);
  return new;
end $$;
drop trigger if exists on_rsvp on public.rsvps;
create trigger on_rsvp after insert on public.rsvps for each row execute function public.on_rsvp();

-- ---------- import from the addon's saved file ----------
-- payload = { char: {name,class,race,level,guild,zone,profile:{...}}, people:[{name,class,level,guild,zone}],
--             journal:[{t,k,x,lvl,z}], posts:[{id,author,target,time,text,pub,story,ev,likes:[names],
--             comments:[{author,time,text}], rsvp:{name:status}}] }
create or replace function public.import_from_game(payload jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  ch jsonb := payload->'char';
  pr jsonb := coalesce(payload->'char'->'profile', '{}'::jsonb);
  my uuid; existing public.profiles; ppl jsonb; p jsonb; c jsonb; j jsonb; nm text; st text;
  post_id uuid; aid uuid; tid uuid; n_posts int := 0; n_journal int := 0; n_comments int := 0;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if coalesce(ch->>'name', '') = '' then raise exception 'No character found in that file'; end if;
  perform set_config('azb.importing', 'on', true);

  select * into existing from public.profiles where lower(name) = lower(ch->>'name');
  my := public.me();
  if existing.id is not null and existing.owner is not null and existing.owner <> auth.uid() then
    raise exception '% is already claimed by another azerbook account', ch->>'name';
  end if;
  if my is not null and (existing.id is null or existing.id <> my) then
    raise exception 'Your azerbook profile is a different character than %', ch->>'name';
  end if;

  if existing.id is null then
    insert into public.profiles (owner, name) values (auth.uid(), ch->>'name') returning id into my;
  else
    update public.profiles set owner = auth.uid(), from_game = false where id = existing.id;
    my := existing.id;
  end if;

  update public.profiles set
    class = coalesce(nullif(ch->>'class',''), class),
    race  = coalesce(nullif(ch->>'race',''), race),
    level = coalesce(least(greatest((ch->>'level')::int,1),100), level),
    guild = coalesce(ch->>'guild', guild),
    zone  = coalesce(ch->>'zone', zone),
    bio   = left(coalesce(nullif(pr->>'bio',''), bio), 300),
    status= left(coalesce(nullif(pr->>'status',''), status), 120),
    rel   = coalesce(nullif(pr->>'rel',''), rel),
    home  = left(coalesce(nullif(pr->>'home',''), home), 60),
    mood  = left(coalesce(nullif(pr->>'mood',''), mood), 40),
    activity = coalesce(nullif(pr->>'activity',''), activity),
    lfg   = coalesce((pr->>'lfg')::boolean, lfg),
    updated_at = now()
  where id = my;

  -- other players seen in the game become profiles nobody owns yet (claimed when they import)
  for ppl in select * from jsonb_array_elements(coalesce(payload->'people','[]'::jsonb)) loop
    if coalesce(ppl->>'name','') <> '' and char_length(ppl->>'name') between 2 and 40 then
      insert into public.profiles (name, class, level, guild, zone, from_game)
      values (ppl->>'name', coalesce(nullif(ppl->>'class',''),'WARRIOR'),
              least(greatest(coalesce((ppl->>'level')::int,1),1),100),
              coalesce(ppl->>'guild',''), coalesce(ppl->>'zone',''), true)
      on conflict ((lower(name))) do update set
        class = excluded.class, level = greatest(profiles.level, excluded.level),
        guild = excluded.guild, zone = excluded.zone
      where profiles.owner is null;
    end if;
  end loop;

  for j in select * from jsonb_array_elements(coalesce(payload->'journal','[]'::jsonb)) loop
    insert into public.journal (profile_id, t, kind, text, lvl, zone)
    values (my, to_timestamp((j->>'t')::bigint), coalesce(j->>'k','note'), left(j->>'x',200), (j->>'lvl')::int, j->>'z')
    on conflict do nothing;
    if found then n_journal := n_journal + 1; end if;
  end loop;

  for p in select * from jsonb_array_elements(coalesce(payload->'posts','[]'::jsonb)) loop
    if coalesce(p->>'text','') = '' or coalesce(p->>'id','') = '' then continue; end if;
    select id into aid from public.profiles where lower(name) = lower(p->>'author');
    if aid is null then
      insert into public.profiles (name, from_game) values (p->>'author', true)
      on conflict ((lower(name))) do nothing returning id into aid;
      if aid is null then select id into aid from public.profiles where lower(name) = lower(p->>'author'); end if;
    end if;
    tid := null;
    if coalesce(p->>'target','') <> '' then
      select id into tid from public.profiles where lower(name) = lower(p->>'target');
    end if;
    insert into public.posts (author, target, text, pub, story, ev, game_id, created_at)
    values (aid, tid, left(p->>'text',400), coalesce((p->>'pub')::boolean,false), coalesce((p->>'story')::boolean,false),
            p->'ev', p->>'id', to_timestamp((p->>'time')::bigint))
    on conflict (game_id) do nothing returning id into post_id;
    if post_id is null then
      select id into post_id from public.posts where game_id = p->>'id';
    else
      n_posts := n_posts + 1;
    end if;

    for nm in select jsonb_array_elements_text(coalesce(p->'likes','[]'::jsonb)) loop
      insert into public.likes (post_id, profile_id)
      select post_id, id from public.profiles where lower(name) = lower(nm)
      on conflict do nothing;
    end loop;

    for c in select * from jsonb_array_elements(coalesce(p->'comments','[]'::jsonb)) loop
      if coalesce(c->>'text','') = '' then continue; end if;
      insert into public.profiles (name, from_game) values (c->>'author', true) on conflict ((lower(name))) do nothing;
      insert into public.comments (post_id, author, text, game_id, created_at)
      select post_id, id, left(c->>'text',200), (p->>'id') || '|' || (c->>'author') || '|' || (c->>'time'),
             to_timestamp((c->>'time')::bigint)
      from public.profiles where lower(name) = lower(c->>'author')
      on conflict (game_id) do nothing;
      if found then n_comments := n_comments + 1; end if;
    end loop;

    for nm, st in select key, value #>> '{}' from jsonb_each(coalesce(p->'rsvp','{}'::jsonb)) loop
      if st in ('going','maybe') then
        insert into public.rsvps (post_id, profile_id, status)
        select post_id, id, st from public.profiles where lower(name) = lower(nm)
        on conflict do nothing;
      end if;
    end loop;
  end loop;

  return jsonb_build_object('profile', my, 'posts', n_posts, 'journal', n_journal, 'comments', n_comments);
end $$;

revoke all on function public.import_from_game(jsonb) from public, anon;
grant execute on function public.import_from_game(jsonb) to authenticated;

-- ---------- live updates ----------
do $$ begin
  begin alter publication supabase_realtime add table public.posts;         exception when others then null; end;
  begin alter publication supabase_realtime add table public.comments;      exception when others then null; end;
  begin alter publication supabase_realtime add table public.likes;         exception when others then null; end;
  begin alter publication supabase_realtime add table public.notifications; exception when others then null; end;
  begin alter publication supabase_realtime add table public.friendships;   exception when others then null; end;
end $$;
