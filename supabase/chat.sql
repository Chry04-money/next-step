-- Next-Step · Chat live
-- Da incollare una volta in Supabase: SQL Editor → New query → Run.
-- Crea tabelle, regole di sicurezza (RLS), anti-spam, filtro e moderazione.
-- La chiave pubblica del sito può solo fare ciò che queste regole permettono.

-- ===== Tabelle =====
create table if not exists public.profiles (
  id uuid primary key references auth.users on delete cascade,
  nick text not null check (char_length(nick) between 2 and 20 and nick ~ '^[A-Za-z0-9À-ÖØ-öø-ÿ _.-]+$'),
  banned boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index if not exists profiles_nick_ci on public.profiles (lower(nick));

create table if not exists public.admins (
  uid uuid primary key references auth.users on delete cascade
);

create table if not exists public.messages (
  id bigint generated always as identity primary key,
  uid uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  room text not null default 'generale' check (room in ('generale','crypto','metalli','forex','azioni','macro')),
  dir text not null default 'idea' check (dir in ('idea','long','short')),
  ticker text not null default '' check (ticker ~ '^[A-Z0-9./]{0,12}$'),
  body text not null check (char_length(body) between 1 and 500),
  created_at timestamptz not null default now()
);
create index if not exists messages_created on public.messages (created_at desc);
create index if not exists messages_uid on public.messages (uid, created_at desc);

create table if not exists public.likes (
  msg_id bigint not null references public.messages on delete cascade,
  uid uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  primary key (msg_id, uid)
);

create table if not exists public.reports (
  msg_id bigint not null references public.messages on delete cascade,
  uid uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (msg_id, uid)
);

-- ===== Funzioni di controllo =====
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where uid = auth.uid())
$$;

create or replace function public.can_post() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and not banned)
$$;

-- Anti-spam e filtro, eseguiti dal database prima di salvare ogni messaggio.
create or replace function public.msg_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.uid := auth.uid();
  new.created_at := now();
  new.body := btrim(new.body);
  new.ticker := upper(btrim(coalesce(new.ticker, '')));
  if (select count(*) from public.messages
      where uid = new.uid and created_at > now() - interval '1 minute') >= 6 then
    raise exception 'TROPPI_MESSAGGI';
  end if;
  if exists (select 1 from public.messages
      where uid = new.uid and body = new.body and created_at > now() - interval '10 minutes') then
    raise exception 'DUPLICATO';
  end if;
  if new.body ~* '(https?://|www\.|t\.me/|\m[a-z0-9-]+\.(com|net|org|io|xyz|ru|top|link|info|biz|app|me)\M)' then
    raise exception 'NO_LINK';
  end if;
  if new.body ~* '\m(cazz\w*|stronz\w*|vaffanculo|fanculo|puttan\w*|troia|coglion\w*|bastard\w*|negr[oiae]|froci\w*|ricchion\w*|fuck\w*|shit|bitch\w*|nigg\w*|cunt)\M' then
    raise exception 'LINGUAGGIO';
  end if;
  return new;
end $$;

drop trigger if exists msg_guard on public.messages;
create trigger msg_guard before insert on public.messages
  for each row execute function public.msg_guard();

-- 3 segnalazioni di persone diverse: il messaggio viene tolto.
create or replace function public.report_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.reports where msg_id = new.msg_id) >= 3 then
    delete from public.messages where id = new.msg_id;
  end if;
  return null;
end $$;

drop trigger if exists report_guard on public.reports;
create trigger report_guard after insert on public.reports
  for each row execute function public.report_guard();

-- Solo per l'amministratore: blocca un utente e cancella i suoi messaggi.
create or replace function public.ban_user(target uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'NON_AUTORIZZATO'; end if;
  if target = auth.uid() then raise exception 'NON_AUTORIZZATO'; end if;
  update public.profiles set banned = true where id = target;
  delete from public.messages where uid = target;
end $$;

-- Chi sono gli amministratori (per mostrare l'etichetta ADMIN in chat).
create or replace function public.admin_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select uid from public.admins
$$;

revoke all on function public.ban_user(uuid) from public, anon;
grant execute on function public.ban_user(uuid) to authenticated;
grant execute on function public.is_admin(), public.admin_ids() to anon, authenticated;

-- ===== Regole di accesso (RLS) =====
alter table public.profiles enable row level security;
alter table public.admins   enable row level security;
alter table public.messages enable row level security;
alter table public.likes    enable row level security;
alter table public.reports  enable row level security;

-- Permessi per colonna: nessuno può darsi "banned = false" o cambiare autore/data.
revoke insert, update, delete on public.profiles, public.messages, public.likes, public.reports, public.admins from anon, authenticated;
revoke select on public.admins, public.reports from anon, authenticated;
grant select on public.profiles, public.messages, public.likes to anon, authenticated;
grant insert (id, nick) on public.profiles to authenticated;
grant update (nick) on public.profiles to authenticated;
grant insert (room, dir, ticker, body) on public.messages to authenticated;
grant delete on public.messages to authenticated;
grant insert (msg_id), delete on public.likes to authenticated;
grant insert (msg_id) on public.reports to authenticated;

drop policy if exists "profili visibili" on public.profiles;
create policy "profili visibili" on public.profiles for select to anon, authenticated using (true);
drop policy if exists "crea il tuo profilo" on public.profiles;
create policy "crea il tuo profilo" on public.profiles for insert to authenticated with check (id = auth.uid());
drop policy if exists "cambia il tuo nickname" on public.profiles;
create policy "cambia il tuo nickname" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists "messaggi visibili" on public.messages;
create policy "messaggi visibili" on public.messages for select to anon, authenticated using (true);
drop policy if exists "scrivi se non bloccato" on public.messages;
create policy "scrivi se non bloccato" on public.messages for insert to authenticated with check (uid = auth.uid() and public.can_post());
drop policy if exists "cancella i tuoi o modera" on public.messages;
create policy "cancella i tuoi o modera" on public.messages for delete to authenticated using (uid = auth.uid() or public.is_admin());

drop policy if exists "like visibili" on public.likes;
create policy "like visibili" on public.likes for select to anon, authenticated using (true);
drop policy if exists "metti like" on public.likes;
create policy "metti like" on public.likes for insert to authenticated with check (uid = auth.uid() and public.can_post());
drop policy if exists "togli like" on public.likes;
create policy "togli like" on public.likes for delete to authenticated using (uid = auth.uid());

drop policy if exists "segnala" on public.reports;
create policy "segnala" on public.reports for insert to authenticated with check (uid = auth.uid() and public.can_post());

-- ===== Tempo reale =====
do $$ begin
  alter publication supabase_realtime add table public.messages;
exception when duplicate_object then null; end $$;
do $$ begin
  alter publication supabase_realtime add table public.likes;
exception when duplicate_object then null; end $$;
