alter table private.reservations alter column negotiation_id drop not null;
alter table private.reservations add column funded_request_id uuid references private.funded_requests(id) on delete cascade;
alter table private.reservations add column free_buyer_id uuid references public.profiles(id) on delete cascade;
alter table private.reservations add constraint reservation_owner_kind
  check (num_nonnulls(negotiation_id, funded_request_id, free_buyer_id) = 1);

create index direct_reservation_request_idx on private.reservations(funded_request_id) where funded_request_id is not null;
create index free_reservation_buyer_idx on private.reservations(free_buyer_id) where free_buyer_id is not null;

-- The existing negotiation writer can replace expired holds.
create function private.normalize_negotiation_hold()
returns trigger language plpgsql set search_path = ''
as $$
begin
  new.funded_request_id := null;
  new.free_buyer_id := null;
  return new;
end;
$$;

revoke all on function private.normalize_negotiation_hold() from public, anon, authenticated;
create trigger normalize_negotiation_hold before update of negotiation_id on private.reservations
  for each row when (new.negotiation_id is not null and new.negotiation_id is distinct from old.negotiation_id)
  execute function private.normalize_negotiation_hold();

create function private.prepare_listing_buy(p_id uuid, p_listing uuid, p_price bigint)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  buyer uuid := (select auth.uid());
  item public.listings%rowtype;
  buyer_address text;
  seller_address text;
  existing uuid;
  title text;
  hold_until timestamptz := date_trunc('second', clock_timestamp()) + interval '30 minutes';
begin
  if buyer is null then raise sqlstate 'PT401' using message = 'Buyer session required'; end if;

  select * into item from public.listings where id = p_listing and status = 'published' for update;
  if not found then raise sqlstate 'PT404' using message = 'Listing is unavailable'; end if;
  if item.owner_id = buyer then raise sqlstate 'PT400' using message = 'You own this listing'; end if;
  if p_price is null or item.asking_price_tinybar <= 0 or item.asking_price_tinybar <> p_price then
    raise sqlstate 'PT409' using message = 'Reload the listing to see its current price';
  end if;

  select r.id into existing from private.reservations h join private.funded_requests r on r.id = h.funded_request_id
    where h.listing_id = item.id and h.expires_at > clock_timestamp() and r.buyer_id = buyer;
  if found then return existing; end if;
  if exists (select 1 from private.reservations where listing_id = item.id and expires_at > clock_timestamp()) then
    raise sqlstate 'PT409' using message = 'This item is temporarily held';
  end if;

  select address into buyer_address from private.wallet_links where owner_id = buyer;
  select address into seller_address from private.wallet_links where owner_id = item.owner_id;
  if buyer_address is null then raise sqlstate 'PT409' using message = 'Verify your wallet first'; end if;
  if seller_address is null then raise sqlstate 'PT409' using message = 'The seller needs to verify a payout wallet'; end if;
  if seller_address = buyer_address then raise sqlstate 'PT409' using message = 'Use separate buyer and seller wallets'; end if;

  title := btrim(item.title);
  if char_length(title) < 2 then title := 'Purchase ' || title; end if;
  perform private.change_funded_request('draft', p_id, title, item.asking_price_tinybar, null);
  update private.funded_requests set listing_purchase = true, seller_id = item.owner_id, seller_wallet = seller_address,
    listing_id = item.id, amount = item.asking_price_tinybar, expires_at = hold_until
  where id = p_id and buyer_id = buyer and buyer_wallet = buyer_address and status = 'draft'
    and listing_id is null and negotiation_id is null and ceiling = item.asking_price_tinybar and goal = title;
  if not found then raise sqlstate 'PT409' using message = 'Could not prepare this purchase'; end if;

  insert into private.reservations as held (listing_id, funded_request_id, expires_at)
    values (item.id, p_id, hold_until)
  on conflict (listing_id) do update set negotiation_id = null, free_buyer_id = null,
    funded_request_id = excluded.funded_request_id, expires_at = excluded.expires_at
    where held.expires_at <= clock_timestamp();
  if not found then raise sqlstate 'PT409' using message = 'This item is temporarily held'; end if;
  return p_id;
end;
$$;

create function public.prepare_listing_buy(p_id uuid, p_listing uuid, p_price bigint)
returns uuid language sql security invoker set search_path = ''
as $$ select private.prepare_listing_buy(p_id, p_listing, p_price) $$;

create or replace function private.queue_listing_escrow()
returns trigger language plpgsql set search_path = ''
as $$
declare
  deadline timestamptz := date_trunc('second', clock_timestamp()) + interval '30 minutes';
begin
  update private.reservations set expires_at = greatest(expires_at, deadline)
    where listing_id = new.listing_id and (negotiation_id = new.negotiation_id or funded_request_id = new.id)
      and expires_at > clock_timestamp() and new.expires_at > clock_timestamp();
  if not found then
    update private.funded_requests set status = 'expired' where id = new.id;
    return new;
  end if;
  update private.funded_requests set status = 'escrow_pending', collect_by = deadline where id = new.id;
  insert into private.jobs(job_key, kind, payload, max_attempts)
    values (new.id::text || ':escrow', 'funding', jsonb_build_object('id', new.id, 'step', 'escrow'), 16);
  return new;
end;
$$;

create function private.release_direct_listing_hold()
returns trigger language plpgsql set search_path = ''
as $$
begin
  update private.reservations set expires_at = least(expires_at, clock_timestamp()) where funded_request_id = new.id;
  return new;
end;
$$;

create trigger release_direct_listing_hold after update of status on private.funded_requests
  for each row when (new.listing_purchase and old.status <> new.status and new.status in ('expired','failed','cancelled'))
  execute function private.release_direct_listing_hold();

create function private.abandon_listing_buy(p_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  update private.funded_requests set status = 'cancelled' where id = p_id
    and buyer_id = (select auth.uid()) and listing_purchase and negotiation_id is null and status = 'draft';
  if not found then raise sqlstate 'PT409' using message = 'This purchase can no longer be cancelled here'; end if;
end;
$$;

create function public.abandon_listing_buy(p_id uuid)
returns void language sql security invoker set search_path = ''
as $$ select private.abandon_listing_buy(p_id) $$;

create function private.free_pickups(p_listing uuid, p_hold boolean)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  buyer uuid := (select auth.uid());
  item public.listings%rowtype;
begin
  if buyer is null then raise sqlstate 'PT401' using message = 'Session required'; end if;
  if p_hold then
    select * into item from public.listings where id = p_listing and status = 'published' and asking_price_tinybar = 0 for update;
    if not found then raise sqlstate 'PT404' using message = 'Free item is unavailable'; end if;
    if item.owner_id = buyer then raise sqlstate 'PT400' using message = 'You own this listing'; end if;
    perform 1 from public.profiles where id = buyer for update;
    if not exists (select 1 from private.reservations
      where listing_id = item.id and free_buyer_id = buyer and expires_at > clock_timestamp()) then
      if (select count(*) from private.reservations where free_buyer_id = buyer and expires_at > clock_timestamp()) >= 3 then
        raise sqlstate 'PT429' using message = 'You have three free pickups on hold';
      end if;
      insert into private.reservations as held (listing_id, free_buyer_id, expires_at)
        values (item.id, buyer, date_trunc('second', clock_timestamp()) + interval '30 minutes')
      on conflict (listing_id) do update set negotiation_id = null, funded_request_id = null,
        free_buyer_id = excluded.free_buyer_id, expires_at = excluded.expires_at
        where held.expires_at <= clock_timestamp();
      if not found then raise sqlstate 'PT409' using message = 'This item is temporarily held'; end if;
    end if;
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'title', l.title, 'expiresAt', h.expires_at)
      order by h.expires_at) from private.reservations h join public.listings l on l.id = h.listing_id
    where h.free_buyer_id is not null and h.expires_at > clock_timestamp()
      and (case when p_listing is null then l.owner_id = buyer else l.id = p_listing and h.free_buyer_id = buyer end)), '[]'::jsonb);
end;
$$;

create function public.free_pickups(p_listing uuid default null, p_hold boolean default false)
returns jsonb language sql security invoker set search_path = ''
as $$ select private.free_pickups(p_listing, p_hold) $$;

revoke all on function private.prepare_listing_buy(uuid,uuid,bigint), public.prepare_listing_buy(uuid,uuid,bigint),
  private.release_direct_listing_hold(), private.free_pickups(uuid,boolean), public.free_pickups(uuid,boolean),
  private.abandon_listing_buy(uuid), public.abandon_listing_buy(uuid)
  from public, anon, authenticated;
grant execute on function private.prepare_listing_buy(uuid,uuid,bigint), public.prepare_listing_buy(uuid,uuid,bigint),
  private.free_pickups(uuid,boolean), public.free_pickups(uuid,boolean),
  private.abandon_listing_buy(uuid), public.abandon_listing_buy(uuid) to authenticated;
