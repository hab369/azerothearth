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
-- azerbook web, part 2: guilds, announcements, attunements, presence, messages, blocking.

alter table public.profiles add column if not exists att text not null default '';
alter table public.profiles add column if not exists last_seen timestamptz;
create index if not exists profiles_seen_idx on public.profiles (last_seen desc);

create table if not exists public.guilds (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 2 and 40),
  motd        text not null default '' check (char_length(motd) <= 200),
  about       text not null default '' check (char_length(about) <= 400),
  created_by  uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now()
);
create unique index if not exists guilds_name_key on public.guilds (lower(name));
create index if not exists guilds_creator_idx on public.guilds (created_by);

create table if not exists public.guild_members (
  guild_id    uuid not null references public.guilds(id) on delete cascade,
  profile_id  uuid not null references public.profiles(id) on delete cascade,
  rank        text not null check (rank in ('gm','officer','member','pending','invited')),
  created_at  timestamptz not null default now(),
  primary key (guild_id, profile_id)
);
create index if not exists guild_members_profile_idx on public.guild_members (profile_id);
-- a character belongs to at most one guild
create unique index if not exists guild_members_one_guild on public.guild_members (profile_id) where rank in ('gm','officer','member');

alter table public.posts add column if not exists guild_id uuid references public.guilds(id) on delete cascade;
alter table public.posts add column if not exists ann boolean not null default false;
create index if not exists posts_guild_idx on public.posts (guild_id);
alter table public.notifications add column if not exists guild_id uuid references public.guilds(id) on delete cascade;
create index if not exists notifications_guild_idx on public.notifications (guild_id);

create table if not exists public.blocks (
  blocker     uuid not null references public.profiles(id) on delete cascade,
  blocked     uuid not null references public.profiles(id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (blocker, blocked)
);
create index if not exists blocks_blocked_idx on public.blocks (blocked);

create table if not exists public.messages (
  id          bigserial primary key,
  sender      uuid not null references public.profiles(id) on delete cascade,
  recipient   uuid not null references public.profiles(id) on delete cascade,
  text        text not null check (char_length(text) between 1 and 500),
  read        boolean not null default false,
  created_at  timestamptz not null default now()
);
create index if not exists messages_pair_idx on public.messages (sender, recipient, created_at desc);
create index if not exists messages_recipient_idx on public.messages (recipient, read);

-- ---------- helpers ----------
create or replace function private.guild_rank(g uuid) returns text
language sql stable security definer set search_path = public, private as $$
  select rank from public.guild_members where guild_id = g and profile_id = private.me()
$$;
create or replace function private.is_member(g uuid) returns boolean
language sql stable security definer set search_path = public, private as $$
  select coalesce(private.guild_rank(g) in ('gm','officer','member'), false)
$$;
create or replace function private.is_officer(g uuid) returns boolean
language sql stable security definer set search_path = public, private as $$
  select coalesce(private.guild_rank(g) in ('gm','officer'), false)
$$;
create or replace function private.blocked_by(owner uuid, other uuid) returns boolean
language sql stable security definer set search_path = public, private as $$
  select exists (select 1 from public.blocks where blocker = owner and blocked = other)
$$;
grant execute on function private.guild_rank(uuid), private.is_member(uuid), private.is_officer(uuid), private.blocked_by(uuid,uuid) to anon, authenticated;

create or replace function private.can_see_post(p public.posts) returns boolean
language sql stable security definer set search_path = public, private as $$
  select case when p.guild_id is not null then private.is_member(p.guild_id) or p.author = private.me()
    else p.pub
      or p.author = private.me()
      or p.target = private.me()
      or private.are_friends(p.author, private.me())
      or (p.target is not null and private.are_friends(p.target, private.me()))
    end
$$;

-- ---------- policies ----------
alter table public.guilds        enable row level security;
alter table public.guild_members enable row level security;
alter table public.blocks        enable row level security;
alter table public.messages      enable row level security;

drop policy if exists "guilds read" on public.guilds;
create policy "guilds read" on public.guilds for select using (true);
drop policy if exists "guild members read" on public.guild_members;
create policy "guild members read" on public.guild_members for select using (true);

drop policy if exists "posts insert" on public.posts;
create policy "posts insert" on public.posts for insert to authenticated with check (
  author = private.me() and game_id is null
  and (target is null or target = author or (private.are_friends(target, author) and not private.blocked_by(target, author)))
  and (guild_id is null or (private.is_member(guild_id) and not pub and target is null))
  and (not ann or (guild_id is not null and private.is_officer(guild_id))));

drop policy if exists "friends insert" on public.friendships;
create policy "friends insert" on public.friendships for insert to authenticated with check (
  requester = private.me() and status = 'pending' and (a = private.me() or b = private.me())
  and not private.blocked_by(case when a = private.me() then b else a end, private.me()));

drop policy if exists "blocks read" on public.blocks;
drop policy if exists "blocks write" on public.blocks;
create policy "blocks read"  on public.blocks for select to authenticated using (blocker = private.me());
create policy "blocks write" on public.blocks for all to authenticated using (blocker = private.me()) with check (blocker = private.me() and blocked <> blocker);

drop policy if exists "messages read" on public.messages;
drop policy if exists "messages send" on public.messages;
drop policy if exists "messages mark" on public.messages;
drop policy if exists "messages delete" on public.messages;
create policy "messages read" on public.messages for select to authenticated using (sender = private.me() or recipient = private.me());
create policy "messages send" on public.messages for insert to authenticated with check (
  sender = private.me() and recipient <> sender and not read
  and private.are_friends(sender, recipient) and not private.blocked_by(recipient, sender));
create policy "messages mark" on public.messages for update to authenticated using (recipient = private.me()) with check (recipient = private.me());
create policy "messages delete" on public.messages for delete to authenticated using (sender = private.me());

-- ---------- guild actions (all checks live here) ----------
create or replace function public.notify_guild(g uuid, target uuid, actor uuid, kind text)
returns void language plpgsql security definer set search_path = public, private as $$
begin
  if target is null or target = actor then return; end if;
  insert into public.notifications (profile_id, actor, kind, guild_id) values (target, actor, kind, g);
end $$;
revoke execute on function public.notify_guild(uuid,uuid,uuid,text) from public, anon, authenticated;

create or replace function public.guild_create(gname text) returns uuid
language plpgsql security definer set search_path = public, private as $$
declare me uuid := private.me(); gid uuid;
begin
  if me is null then raise exception 'Make your profile first'; end if;
  gname := btrim(gname);
  if char_length(gname) < 2 or char_length(gname) > 40 then raise exception 'Guild names are 2 to 40 characters'; end if;
  if exists (select 1 from public.guild_members where profile_id = me and rank in ('gm','officer','member')) then
    raise exception 'Leave your current guild first'; end if;
  if exists (select 1 from public.guilds where lower(name) = lower(gname)) then
    raise exception 'A guild called % already has a page. Ask to join it instead.', gname; end if;
  insert into public.guilds (name, created_by) values (gname, me) returning id into gid;
  delete from public.guild_members where profile_id = me;
  insert into public.guild_members (guild_id, profile_id, rank) values (gid, me, 'gm');
  update public.profiles set guild = gname, updated_at = now() where id = me;
  return gid;
end $$;

create or replace function public.guild_request(gid uuid) returns text
language plpgsql security definer set search_path = public, private as $$
declare me uuid := private.me(); cur text; o record;
begin
  if me is null then raise exception 'Make your profile first'; end if;
  if exists (select 1 from public.guild_members where profile_id = me and rank in ('gm','officer','member')) then
    raise exception 'Leave your current guild first'; end if;
  select rank into cur from public.guild_members where guild_id = gid and profile_id = me;
  if cur = 'invited' then
    update public.guild_members set rank = 'member', created_at = now() where guild_id = gid and profile_id = me;
    delete from public.guild_members where profile_id = me and guild_id <> gid and rank in ('pending','invited');
    update public.profiles set guild = (select name from public.guilds where id = gid), updated_at = now() where id = me;
    for o in select profile_id from public.guild_members where guild_id = gid and rank in ('gm','officer') loop
      perform public.notify_guild(gid, o.profile_id, me, 'guild_joined'); end loop;
    return 'member';
  end if;
  if cur = 'pending' then return 'pending'; end if;
  insert into public.guild_members (guild_id, profile_id, rank) values (gid, me, 'pending');
  for o in select profile_id from public.guild_members where guild_id = gid and rank in ('gm','officer') loop
    perform public.notify_guild(gid, o.profile_id, me, 'guild_request'); end loop;
  return 'pending';
end $$;

-- action: approve | decline | invite | promote | demote | kick | make_gm
create or replace function public.guild_manage(gid uuid, who uuid, action text) returns text
language plpgsql security definer set search_path = public, private as $$
declare me uuid := private.me(); my text := private.guild_rank(gid); their text; gname text;
begin
  select name into gname from public.guilds where id = gid;
  if gname is null then raise exception 'No such guild'; end if;
  if my not in ('gm','officer') or my is null then raise exception 'Only officers can do that'; end if;
  select rank into their from public.guild_members where guild_id = gid and profile_id = who;
  if action = 'invite' then
    if their is not null and their <> 'pending' then raise exception 'They are already in the guild or invited'; end if;
    if exists (select 1 from public.profiles where id = who and owner is null) then raise exception 'That player has not joined azerbook yet'; end if;
    if their = 'pending' then action := 'approve';
    else
      insert into public.guild_members (guild_id, profile_id, rank) values (gid, who, 'invited');
      perform public.notify_guild(gid, who, me, 'guild_invite');
      return 'invited';
    end if;
  end if;
  if action = 'approve' then
    if their <> 'pending' then raise exception 'There is no request to approve'; end if;
    if exists (select 1 from public.guild_members where profile_id = who and rank in ('gm','officer','member')) then
      delete from public.guild_members where guild_id = gid and profile_id = who;
      raise exception 'They joined another guild in the meantime'; end if;
    update public.guild_members set rank = 'member', created_at = now() where guild_id = gid and profile_id = who;
    delete from public.guild_members where profile_id = who and guild_id <> gid and rank in ('pending','invited');
    update public.profiles set guild = gname, updated_at = now() where id = who;
    perform public.notify_guild(gid, who, me, 'guild_accepted');
    return 'member';
  elsif action = 'decline' then
    if their not in ('pending','invited') then raise exception 'Nothing to decline'; end if;
    delete from public.guild_members where guild_id = gid and profile_id = who;
    return 'removed';
  elsif action = 'kick' then
    if their is null then return 'removed'; end if;
    if their = 'gm' or (their = 'officer' and my <> 'gm') then raise exception 'You can''t remove that member'; end if;
    delete from public.guild_members where guild_id = gid and profile_id = who;
    update public.profiles set guild = '' where id = who and lower(guild) = lower(gname);
    return 'removed';
  elsif action in ('promote','demote','make_gm') then
    if my <> 'gm' then raise exception 'Only the guild master can change ranks'; end if;
    if their not in ('member','officer') then raise exception 'They need to be a member first'; end if;
    if action = 'promote' then update public.guild_members set rank = 'officer' where guild_id = gid and profile_id = who; return 'officer'; end if;
    if action = 'demote' then update public.guild_members set rank = 'member' where guild_id = gid and profile_id = who; return 'member'; end if;
    update public.guild_members set rank = 'gm' where guild_id = gid and profile_id = who;
    update public.guild_members set rank = 'officer' where guild_id = gid and profile_id = me;
    return 'gm';
  end if;
  raise exception 'Unknown action';
end $$;

create or replace function public.guild_leave(gid uuid) returns void
language plpgsql security definer set search_path = public, private as $$
declare me uuid := private.me(); my text := private.guild_rank(gid); heir uuid; gname text;
begin
  select name into gname from public.guilds where id = gid;
  if my = 'gm' then
    select profile_id into heir from public.guild_members where guild_id = gid and rank = 'officer' order by created_at limit 1;
    if heir is null then
      select profile_id into heir from public.guild_members where guild_id = gid and rank = 'member' order by created_at limit 1;
    end if;
    if heir is null then delete from public.guilds where id = gid;
    else update public.guild_members set rank = 'gm' where guild_id = gid and profile_id = heir; end if;
  end if;
  delete from public.guild_members where guild_id = gid and profile_id = me;
  update public.profiles set guild = '' where id = me and lower(guild) = lower(gname);
end $$;

create or replace function public.guild_update(gid uuid, new_motd text, new_about text) returns void
language plpgsql security definer set search_path = public, private as $$
begin
  if not private.is_officer(gid) then raise exception 'Only officers can edit the guild'; end if;
  update public.guilds set motd = left(coalesce(new_motd, motd), 200), about = left(coalesce(new_about, about), 400) where id = gid;
end $$;

revoke all on function public.guild_create(text), public.guild_request(uuid), public.guild_manage(uuid,uuid,text),
  public.guild_leave(uuid), public.guild_update(uuid,text,text) from public, anon;
grant execute on function public.guild_create(text), public.guild_request(uuid), public.guild_manage(uuid,uuid,text),
  public.guild_leave(uuid), public.guild_update(uuid,text,text) to authenticated;

-- members can't set their own guild text to a guild with a page they aren't in
create or replace function public.on_profile_guild() returns trigger
language plpgsql security definer set search_path = public, private as $$
declare gid uuid;
begin
  if new.guild is distinct from old.guild and coalesce(new.guild,'') <> '' then
    select id into gid from public.guilds where lower(name) = lower(new.guild);
    if gid is not null and not exists (select 1 from public.guild_members where guild_id = gid and profile_id = new.id and rank in ('gm','officer','member')) then
      raise exception '% has a guild page on azerbook. Ask to join it from the guild page.', new.guild;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists on_profile_guild on public.profiles;
create trigger on_profile_guild before update of guild on public.profiles for each row
  when (current_setting('azb.importing', true) is distinct from 'on') execute function public.on_profile_guild();
revoke execute on function public.on_profile_guild() from public, anon, authenticated;

-- presence: a signed-in player pings this about once a minute
create or replace function public.ping() returns void
language sql security definer set search_path = public, private as $$
  update public.profiles set last_seen = now() where id = private.me()
$$;
revoke all on function public.ping() from public, anon;
grant execute on function public.ping() to authenticated;

do $$ begin
  begin alter publication supabase_realtime add table public.messages;      exception when others then null; end;
  begin alter publication supabase_realtime add table public.guild_members; exception when others then null; end;
end $$;
create or replace function public.import_from_game(payload jsonb)
returns jsonb language plpgsql security definer set search_path = public, private as $$
declare
  ch jsonb := payload->'char';
  pr jsonb := coalesce(payload->'char'->'profile', '{}'::jsonb);
  my uuid; existing public.profiles; ppl jsonb; p jsonb; c jsonb; j jsonb; nm text; st text;
  post_id uuid; aid uuid; tid uuid; gid uuid; my_gid uuid; gpage uuid;
  n_posts int := 0; n_journal int := 0; n_comments int := 0; newguild text;
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if coalesce(ch->>'name', '') = '' then raise exception 'No character found in that file'; end if;
  perform set_config('azb.importing', 'on', true);

  select * into existing from public.profiles where lower(name) = lower(ch->>'name');
  my := private.me();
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

  -- the in-game guild name is shown only if that guild has no azerbook page, or the player is in it
  newguild := coalesce(ch->>'guild', '');
  select id into gpage from public.guilds where lower(name) = lower(newguild);
  select guild_id into my_gid from public.guild_members where profile_id = my and rank in ('gm','officer','member');
  if gpage is not null and gpage is distinct from my_gid then newguild := null; end if;

  update public.profiles set
    class = coalesce(nullif(ch->>'class',''), class),
    race  = coalesce(nullif(ch->>'race',''), race),
    level = coalesce(least(greatest((ch->>'level')::int,1),100), level),
    guild = coalesce(newguild, guild),
    zone  = coalesce(ch->>'zone', zone),
    att   = coalesce(nullif(ch->>'att',''), nullif(pr->>'att',''), att),
    bio   = left(coalesce(nullif(pr->>'bio',''), bio), 300),
    status= left(coalesce(nullif(pr->>'status',''), status), 120),
    rel   = coalesce(nullif(pr->>'rel',''), rel),
    home  = left(coalesce(nullif(pr->>'home',''), home), 60),
    mood  = left(coalesce(nullif(pr->>'mood',''), mood), 40),
    activity = coalesce(nullif(pr->>'activity',''), activity),
    lfg   = coalesce((pr->>'lfg')::boolean, lfg),
    updated_at = now()
  where id = my;

  for ppl in select * from jsonb_array_elements(coalesce(payload->'people','[]'::jsonb)) loop
    if coalesce(ppl->>'name','') <> '' and char_length(ppl->>'name') between 2 and 40 then
      insert into public.profiles (name, class, level, guild, from_game)
      values (ppl->>'name', coalesce(nullif(ppl->>'class',''),'WARRIOR'),
              least(greatest(coalesce((ppl->>'level')::int,1),1),100), coalesce(ppl->>'guild',''), true)
      on conflict ((lower(name))) do update set
        class = excluded.class, level = greatest(profiles.level, excluded.level), guild = excluded.guild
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
    -- guild-only posts (announcements, guild events) go to the player's azerbook guild, if they're in it
    gid := null;
    if not coalesce((p->>'pub')::boolean,false)
       and (coalesce((p->>'ann')::boolean,false) or p#>>'{ev,aud}' = 'guild') then
      if my_gid is null then continue; end if;
      gid := my_gid;
    elsif lower(p->>'author') <> lower(ch->>'name') and not coalesce((p->>'pub')::boolean,false)
       and lower(coalesce(p->>'target','')) <> lower(ch->>'name') then continue;
    end if;
    aid := null;
    select id into aid from public.profiles where lower(name) = lower(p->>'author');
    if aid is null then
      insert into public.profiles (name, from_game) values (p->>'author', true)
      on conflict ((lower(name))) do nothing returning id into aid;
      if aid is null then select id into aid from public.profiles where lower(name) = lower(p->>'author'); end if;
    end if;
    tid := null;
    if gid is null and coalesce(p->>'target','') <> '' then
      select id into tid from public.profiles where lower(name) = lower(p->>'target');
    end if;
    post_id := null;
    insert into public.posts (author, target, text, pub, story, ev, game_id, created_at, guild_id, ann)
    values (aid, tid, left(p->>'text',400), gid is null and coalesce((p->>'pub')::boolean,false),
            coalesce((p->>'story')::boolean,false), nullif(p->'ev','null'::jsonb), p->>'id',
            to_timestamp((p->>'time')::bigint), gid, gid is not null and coalesce((p->>'ann')::boolean,false))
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
      if coalesce(c->>'text','') = '' or coalesce(c->>'author','') = '' then continue; end if;
      insert into public.profiles (name, from_game) values (c->>'author', true) on conflict ((lower(name))) do nothing;
      insert into public.comments (post_id, author, text, game_id, created_at)
      select post_id, id, left(c->>'text',200), (p->>'id') || '|' || (c->>'author') || '|' || (c->>'time'),
             to_timestamp((c->>'time')::bigint)
      from public.profiles where lower(name) = lower(c->>'author')
      on conflict (game_id) do nothing;
      if found then n_comments := n_comments + 1; end if;
    end loop;

    -- event answers: "going"/"maybe", or a raid role (tank/heal/dps) which means going in that role
    for nm, st in select key, value #>> '{}' from jsonb_each(case when jsonb_typeof(p->'rsvp') = 'object' then p->'rsvp' else '{}'::jsonb end) loop
      if st in ('going','maybe','tank','heal','dps') then
        insert into public.rsvps (post_id, profile_id, status, role)
        select post_id, id, case when st = 'maybe' then 'maybe' else 'going' end,
               case when st in ('tank','heal','dps') then st end
        from public.profiles where lower(name) = lower(nm)
        on conflict do nothing;
      end if;
    end loop;
  end loop;

  return jsonb_build_object('profile', my, 'posts', n_posts, 'journal', n_journal, 'comments', n_comments);
end $$;
revoke all on function public.import_from_game(jsonb) from public, anon;
grant execute on function public.import_from_game(jsonb) to authenticated;
