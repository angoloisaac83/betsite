create extension if not exists pgcrypto with schema extensions;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists private.admin_registration_config (
  id text primary key check (id = 'global'),
  key_hash text not null,
  updated_at timestamptz not null default now()
);

create table if not exists private.pending_admin_registrations (
  email text primary key,
  expires_at timestamptz not null
);

create table if not exists private.admin_registration_attempts (
  client_identifier text primary key,
  window_started_at timestamptz not null,
  attempts integer not null default 0
);

revoke all on table
  private.admin_registration_config,
  private.pending_admin_registrations,
  private.admin_registration_attempts
from public, anon, authenticated;

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null unique,
  full_name text not null default 'Member',
  telegram text not null default '',
  role text not null default 'user' check (role in ('user', 'admin')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.games (
  id text primary key,
  home text not null,
  away text not null,
  league text not null,
  kickoff text not null,
  match_date date not null,
  price numeric(12, 2) not null check (price > 0),
  home_logo text,
  away_logo text,
  home_color text not null default '#d94249',
  away_color text not null default '#d3b34d',
  published boolean not null default false,
  archived boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.predictions (
  game_id text primary key references public.games (id) on delete cascade,
  score text not null check (length(trim(score)) > 0),
  created_at timestamptz not null default now()
);

create table if not exists public.platform_settings (
  id text primary key check (id = 'global'),
  currency text not null default 'NGN' check (currency in ('NGN', 'USD', 'GBP', 'EUR', 'GHS', 'KES', 'ZAR'))
);

insert into public.platform_settings (id, currency)
values ('global', 'NGN')
on conflict (id) do nothing;

create table if not exists public.orders (
  id text primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  game_ids text[] not null,
  game_snapshots jsonb not null default '[]'::jsonb,
  total numeric(12, 2) not null default 0,
  currency text not null default 'NGN',
  status text not null default 'Pending Payment'
    check (status in ('Pending Payment', 'Paid', 'Processing', 'Completed', 'Cancelled')),
  created_at timestamptz not null default now()
);

create table if not exists public.bookings (
  id text primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  game_ids text[] not null,
  game_snapshots jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  status text not null default 'Active · simulated'
);

create table if not exists public.announcements (
  id text primary key,
  text text not null,
  created_at timestamptz not null default now(),
  pinned boolean not null default false,
  image text
);

create index if not exists orders_user_created_idx on public.orders (user_id, created_at desc);
create index if not exists bookings_user_created_idx on public.bookings (user_id, created_at desc);
create index if not exists games_match_date_idx on public.games (match_date);
create index if not exists announcements_created_idx on public.announcements (created_at desc);

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'admin' and active
  );
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;

create or replace function public.request_admin_registration(p_email text, p_key text)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  request_headers jsonb;
  v_client_identifier text;
  attempt_count integer;
  stored_key_hash text;
  normalized_email text;
begin
  normalized_email := lower(trim(coalesce(p_email, '')));
  if normalized_email = '' or length(normalized_email) > 320 or length(coalesce(p_key, '')) = 0 or length(p_key) > 256 then
    return false;
  end if;

  request_headers := nullif(current_setting('request.headers', true), '')::jsonb;
  v_client_identifier := coalesce(
    nullif(split_part(coalesce(request_headers ->> 'x-forwarded-for', ''), ',', 1), ''),
    'unknown'
  );

  insert into private.admin_registration_attempts as attempt (client_identifier, window_started_at, attempts)
  values (v_client_identifier, now(), 1)
  on conflict (client_identifier) do update
  set window_started_at = case
        when attempt.window_started_at <= now() - interval '15 minutes' then now()
        else attempt.window_started_at
      end,
      attempts = case
        when attempt.window_started_at <= now() - interval '15 minutes' then 1
        else attempt.attempts + 1
      end
  returning attempts into attempt_count;

  if attempt_count > 8 then
    return false;
  end if;

  select key_hash into stored_key_hash
  from private.admin_registration_config
  where id = 'global';

  if stored_key_hash is null or extensions.crypt(p_key, stored_key_hash) <> stored_key_hash then
    return false;
  end if;

  if exists (select 1 from auth.users where lower(email) = normalized_email) then
    return false;
  end if;

  delete from private.pending_admin_registrations
  where expires_at <= now();

  insert into private.pending_admin_registrations (email, expires_at)
  values (normalized_email, now() + interval '15 minutes')
  on conflict (email) do update set expires_at = excluded.expires_at;

  return true;
end;
$$;

revoke all on function public.request_admin_registration(text, text) from public;
grant execute on function public.request_admin_registration(text, text) to anon, authenticated;

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  admin_registration boolean;
begin
  select exists (
    select 1 from private.pending_admin_registrations
    where email = lower(new.email) and expires_at > now()
  ) into admin_registration;

  if admin_registration then
    delete from private.pending_admin_registrations where email = lower(new.email);
  end if;

  insert into public.profiles (id, email, full_name, role)
  values (
    new.id,
    lower(new.email),
    coalesce(nullif(new.raw_user_meta_data ->> 'full_name', ''), 'Member'),
    case when lower(new.email) = 'angoloisaac83@gmail.com' or admin_registration then 'admin' else 'user' end
  )
  on conflict (id) do update set email = excluded.email;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_auth_user();

update public.profiles
set role = 'admin'
where lower(email) = 'angoloisaac83@gmail.com';

create or replace function public.guard_profile_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() = old.id and not public.is_admin()
    and (new.role is distinct from old.role or new.active is distinct from old.active or new.email is distinct from old.email) then
    raise exception 'Profile role, status, and email are managed by the platform';
  end if;
  return new;
end;
$$;

drop trigger if exists protect_profile_fields on public.profiles;
create trigger protect_profile_fields
  before update on public.profiles
  for each row execute procedure public.guard_profile_update();

create or replace function public.prepare_order()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  selected_count integer;
  matched_count integer;
  order_total numeric(12, 2);
  order_currency text;
  snapshots jsonb;
begin
  if auth.uid() is null or new.user_id <> auth.uid() then
    raise exception 'Orders can only be created for the signed-in customer';
  end if;
  if not exists (select 1 from public.profiles where id = auth.uid() and active) then
    raise exception 'This account is not active';
  end if;

  if coalesce(cardinality(new.game_ids), 0) = 0 then
    raise exception 'Choose at least one published game';
  end if;

  select count(distinct selected.game_id) into selected_count
  from unnest(new.game_ids) as selected(game_id);

  select count(*), coalesce(sum(g.price), 0),
    coalesce(jsonb_agg(jsonb_build_object(
      'id', g.id, 'home', g.home, 'away', g.away, 'league', g.league,
      'kickoff', g.kickoff, 'price', g.price,
      'matchDate', g.match_date, 'homeLogo', g.home_logo, 'awayLogo', g.away_logo,
      'homeColor', g.home_color, 'awayColor', g.away_color,
      'published', g.published, 'archived', g.archived
    ) order by g.match_date, g.kickoff), '[]'::jsonb)
  into matched_count, order_total, snapshots
  from public.games g
  join public.predictions p on p.game_id = g.id
  where g.id = any(new.game_ids)
    and g.published
    and not g.archived
    and g.match_date >= current_date;

  if selected_count <> cardinality(new.game_ids) or matched_count <> selected_count then
    raise exception 'One or more selected games are unavailable';
  end if;

  select currency into order_currency from public.platform_settings where id = 'global';
  new.total := order_total;
  new.currency := coalesce(order_currency, 'NGN');
  new.game_snapshots := snapshots;
  new.status := 'Pending Payment';
  new.created_at := now();
  return new;
end;
$$;

drop trigger if exists prepare_order_before_insert on public.orders;
create trigger prepare_order_before_insert
  before insert on public.orders
  for each row execute procedure public.prepare_order();

create or replace function public.prepare_booking()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  selected_count integer;
  matched_count integer;
  snapshots jsonb;
begin
  if auth.uid() is null or new.user_id <> auth.uid() then
    raise exception 'Bookings can only be created for the signed-in customer';
  end if;
  if not exists (select 1 from public.profiles where id = auth.uid() and active) then
    raise exception 'This account is not active';
  end if;

  if coalesce(cardinality(new.game_ids), 0) = 0 then
    raise exception 'Choose at least one purchased prediction';
  end if;

  select count(distinct selected.game_id) into selected_count
  from unnest(new.game_ids) as selected(game_id);

  select count(distinct game_rows.value ->> 'id'),
    coalesce(jsonb_agg(distinct game_rows.value || jsonb_build_object('score', p.score)), '[]'::jsonb)
  into matched_count, snapshots
  from public.orders o
  cross join lateral jsonb_array_elements(o.game_snapshots) as game_rows(value)
  join public.predictions p on p.game_id = game_rows.value ->> 'id'
  where o.user_id = auth.uid()
    and o.status in ('Paid', 'Processing', 'Completed')
    and game_rows.value ->> 'id' = any(new.game_ids);

  if selected_count <> cardinality(new.game_ids) or matched_count <> selected_count then
    raise exception 'Only paid predictions can be added to a simulated booking';
  end if;

  new.game_snapshots := snapshots;
  new.status := 'Active · simulated';
  new.created_at := now();
  return new;
end;
$$;

drop trigger if exists prepare_booking_before_insert on public.bookings;
create trigger prepare_booking_before_insert
  before insert on public.bookings
  for each row execute procedure public.prepare_booking();

alter table public.profiles enable row level security;
alter table public.games enable row level security;
alter table public.predictions enable row level security;
alter table public.platform_settings enable row level security;
alter table public.orders enable row level security;
alter table public.bookings enable row level security;
alter table public.announcements enable row level security;

drop policy if exists "Profiles are visible to their owner and admins" on public.profiles;
drop policy if exists "Customers update their own profile" on public.profiles;
drop policy if exists "Published games are public; admins can see all" on public.games;
drop policy if exists "Admins manage games" on public.games;
drop policy if exists "Admins and customers with paid predictions can view scores" on public.predictions;
drop policy if exists "Admins manage predictions" on public.predictions;
drop policy if exists "Platform settings are public" on public.platform_settings;
drop policy if exists "Admins manage platform settings" on public.platform_settings;
drop policy if exists "Customers and admins view orders" on public.orders;
drop policy if exists "Customers create their own orders" on public.orders;
drop policy if exists "Admins update order statuses" on public.orders;
drop policy if exists "Customers and admins view bookings" on public.bookings;
drop policy if exists "Customers create their own bookings" on public.bookings;
drop policy if exists "Admins update booking statuses" on public.bookings;
drop policy if exists "Announcements are public" on public.announcements;
drop policy if exists "Admins manage announcements" on public.announcements;

create policy "Profiles are visible to their owner and admins"
  on public.profiles for select to authenticated
  using ((id = (select auth.uid()) and active) or (select public.is_admin()));
create policy "Customers update their own profile"
  on public.profiles for update to authenticated
  using ((id = (select auth.uid()) and active) or (select public.is_admin()))
  with check ((id = (select auth.uid()) and active) or (select public.is_admin()));

create policy "Published games are public; admins can see all"
  on public.games for select to anon, authenticated
  using (
    (published and not archived and match_date >= current_date)
    or (select public.is_admin())
  );
create policy "Admins manage games"
  on public.games for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

create policy "Admins and customers with paid predictions can view scores"
  on public.predictions for select to authenticated
  using (
    (select public.is_admin())
    or exists (
      select 1 from public.orders o
      where o.user_id = (select auth.uid())
        and o.status in ('Paid', 'Processing', 'Completed')
        and predictions.game_id = any(o.game_ids)
    )
  );
create policy "Admins manage predictions"
  on public.predictions for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

create policy "Platform settings are public"
  on public.platform_settings for select to anon, authenticated using (true);
create policy "Admins manage platform settings"
  on public.platform_settings for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

create policy "Customers and admins view orders"
  on public.orders for select to authenticated
  using (
    (user_id = (select auth.uid()) and exists (select 1 from public.profiles where id = (select auth.uid()) and active))
    or (select public.is_admin())
  );
create policy "Customers create their own orders"
  on public.orders for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.profiles where id = (select auth.uid()) and active)
  );
create policy "Admins update order statuses"
  on public.orders for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

create policy "Customers and admins view bookings"
  on public.bookings for select to authenticated
  using (
    (user_id = (select auth.uid()) and exists (select 1 from public.profiles where id = (select auth.uid()) and active))
    or (select public.is_admin())
  );
create policy "Customers create their own bookings"
  on public.bookings for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.profiles where id = (select auth.uid()) and active)
  );
create policy "Admins update booking statuses"
  on public.bookings for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

create policy "Announcements are public"
  on public.announcements for select to anon, authenticated using (true);
create policy "Admins manage announcements"
  on public.announcements for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

grant select on public.games, public.announcements, public.platform_settings to anon, authenticated;
grant select, insert, update, delete on public.predictions to authenticated;
grant select, update on public.profiles to authenticated;
grant select, insert, update on public.orders, public.bookings to authenticated;
grant select, insert, update, delete on public.games, public.announcements, public.platform_settings to authenticated;
