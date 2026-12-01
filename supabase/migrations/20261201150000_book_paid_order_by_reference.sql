alter table public.bookings
  add column if not exists order_id text references public.orders (id) on delete set null;

create unique index if not exists bookings_order_id_unique_idx
  on public.bookings (order_id)
  where order_id is not null;

create or replace function public.prepare_booking()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  purchased_order public.orders%rowtype;
  matched_count integer;
  booking_snapshots jsonb;
begin
  if auth.uid() is null then
    raise exception 'Sign in before creating a booking';
  end if;
  if not exists (select 1 from public.profiles where id = auth.uid() and active) then
    raise exception 'This account is not active';
  end if;
  if new.order_id is null then
    raise exception 'A confirmed order reference is required';
  end if;

  select * into purchased_order
  from public.orders
  where id = new.order_id
    and user_id = auth.uid()
    and status in ('Paid', 'Processing', 'Completed')
  for update;

  if not found then
    raise exception 'That order reference was not found or its payment is not confirmed';
  end if;

  select count(distinct game_snapshot.value ->> 'id'),
    coalesce(
      jsonb_agg(game_snapshot.value || jsonb_build_object('score', predictions.score) order by game_snapshot.value ->> 'id'),
      '[]'::jsonb
    )
  into matched_count, booking_snapshots
  from jsonb_array_elements(purchased_order.game_snapshots) as game_snapshot(value)
  join public.predictions
    on predictions.game_id = game_snapshot.value ->> 'id'
  where game_snapshot.value ->> 'id' = any(purchased_order.game_ids);

  if cardinality(purchased_order.game_ids) = 0 or matched_count <> cardinality(purchased_order.game_ids) then
    raise exception 'One or more purchased predictions are no longer available';
  end if;

  new.user_id := auth.uid();
  new.game_ids := purchased_order.game_ids;
  new.game_snapshots := booking_snapshots;
  new.status := 'Active';
  new.created_at := now();
  return new;
end;
$$;

create or replace function public.create_booking_from_order_reference(p_order_reference text)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  reference_order public.orders%rowtype;
  existing_booking_id text;
  created_booking_id text;
  normalized_reference text := ltrim(trim(coalesce(p_order_reference, '')), '#');
begin
  if auth.uid() is null then
    raise exception 'Sign in before creating a booking';
  end if;
  if length(normalized_reference) = 0 or length(normalized_reference) > 100 then
    raise exception 'Enter a valid order reference';
  end if;
  if not exists (select 1 from public.profiles where id = auth.uid() and active) then
    raise exception 'This account is not active';
  end if;

  select * into reference_order
  from public.orders
  where id = normalized_reference
    and user_id = auth.uid()
  for update;

  if not found then
    raise exception 'That order reference does not belong to your account';
  end if;
  if reference_order.status not in ('Paid', 'Processing', 'Completed') then
    raise exception 'Payment for this order has not been confirmed yet';
  end if;

  select id into existing_booking_id
  from public.bookings
  where order_id = reference_order.id;

  if existing_booking_id is not null then
    return existing_booking_id;
  end if;

  insert into public.bookings (id, user_id, order_id, game_ids)
  values (
    'BK-' || upper(replace(gen_random_uuid()::text, '-', '')),
    auth.uid(),
    reference_order.id,
    reference_order.game_ids
  )
  returning id into created_booking_id;

  return created_booking_id;
end;
$$;

revoke all on function public.create_booking_from_order_reference(text) from public, anon;
grant execute on function public.create_booking_from_order_reference(text) to authenticated;

drop policy if exists "Customers create their own bookings" on public.bookings;
revoke insert on public.bookings from public, anon, authenticated;
