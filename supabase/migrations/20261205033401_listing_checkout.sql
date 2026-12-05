alter table private.funded_requests add column listing_purchase boolean not null default false;
alter table private.funded_requests drop constraint funded_requests_status_check;
alter table private.funded_requests add constraint funded_requests_status_check
  check (status in ('draft', 'funding', 'funded', 'negotiating', 'escrow_pending', 'escrowed', 'expired', 'failed', 'review', 'cancelled'));

create function private.prepare_listing_purchase(p_id uuid, p_negotiation uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  buyer uuid := (select auth.uid());
  agreement public.negotiations%rowtype;
  price bigint;
  buyer_address text;
  seller_address text;
  existing uuid;
  title text;
begin
  select * into agreement from public.negotiations
    where id = p_negotiation and buyer_id = buyer for update;
  if not found then
    raise sqlstate 'PT404' using message = 'Purchase agreement is unavailable';
  end if;

  select id into existing from private.funded_requests
    where negotiation_id = agreement.id and buyer_id = buyer and listing_purchase;
  if found then return existing; end if;

  perform 1 from public.listings
    where id = agreement.listing_id and owner_id = agreement.seller_id and status = 'published' for update;
  if not found then raise sqlstate 'PT404' using message = 'Listing is unavailable'; end if;
  if agreement.status <> 'agreed' or not exists (
    select 1 from private.reservations
    where listing_id = agreement.listing_id and negotiation_id = agreement.id
      and expires_at > clock_timestamp() + interval '2 minutes'
  ) then
    raise sqlstate 'PT409' using message = 'The hold has expired or is too close to expiry';
  end if;

  select amount_tinybar into price from public.agent_messages
    where negotiation_id = agreement.id and turn = agreement.version and action = 'accept';
  if price is null or price <= 0 or price > agreement.buyer_ceiling then
    raise sqlstate 'PT409' using message = 'A paid agreement is required';
  end if;
  select address into buyer_address from private.wallet_links where owner_id = buyer;
  select address into seller_address from private.wallet_links where owner_id = agreement.seller_id;
  if buyer_address is null then raise sqlstate 'PT409' using message = 'Verify your wallet first'; end if;
  if seller_address is null then
    raise sqlstate 'PT409' using message = 'The seller needs to verify a payout wallet in Sell';
  end if;
  if seller_address = buyer_address then
    raise sqlstate 'PT409' using message = 'Use separate buyer and seller wallets';
  end if;

  title := btrim(agreement.listing_title);
  if char_length(title) < 2 then title := 'Purchase ' || title; end if;
  perform private.change_funded_request('draft', p_id, title, price, null);
  update private.funded_requests set listing_purchase = true, negotiation_id = agreement.id,
    seller_id = agreement.seller_id, seller_wallet = seller_address, listing_id = agreement.listing_id,
    amount = price, expires_at = agreement.reserved_until
  where id = p_id and buyer_id = buyer and buyer_wallet = buyer_address and status = 'draft'
    and negotiation_id is null and ceiling = price and goal = title;
  if not found then raise sqlstate 'PT409' using message = 'Could not prepare this purchase'; end if;
  return p_id;
end;
$$;

create function public.prepare_listing_purchase(p_id uuid, p_negotiation uuid)
returns uuid language sql security invoker set search_path = ''
as $$ select private.prepare_listing_purchase(p_id, p_negotiation) $$;

revoke all on function private.prepare_listing_purchase(uuid,uuid), public.prepare_listing_purchase(uuid,uuid)
  from public, anon, authenticated;
grant execute on function private.prepare_listing_purchase(uuid,uuid), public.prepare_listing_purchase(uuid,uuid)
  to authenticated;

create function private.queue_listing_escrow()
returns trigger language plpgsql set search_path = ''
as $$
declare
  deadline timestamptz := date_trunc('second', clock_timestamp()) + interval '30 minutes';
begin
  update private.reservations set expires_at = greatest(expires_at, deadline)
    where listing_id = new.listing_id and negotiation_id = new.negotiation_id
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

revoke all on function private.queue_listing_escrow() from public, anon, authenticated;

create trigger queue_listing_escrow after update of status on private.funded_requests
  for each row when (new.listing_purchase and old.status = 'funding' and new.status = 'funded')
  execute function private.queue_listing_escrow();

create function private.keep_wallet_cancellation()
returns trigger language plpgsql set search_path = ''
as $$ begin new.status := old.status; return new; end; $$;

revoke all on function private.keep_wallet_cancellation() from public, anon, authenticated;
create trigger keep_wallet_cancellation before update of status on private.funded_requests
  for each row when (old.status = 'cancelled' and new.status <> old.status)
  execute function private.keep_wallet_cancellation();

create function private.record_wallet_outcome(p_id uuid, p_outcome text, p_secret text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  existing private.funded_requests%rowtype;
begin
  if p_secret is null or length(p_secret) <> 64 or not exists (
    select 1 from private.funding_config where secret_hash = sha256(convert_to(p_secret, 'UTF8'))
  ) then
    raise sqlstate 'PT401' using message = 'Server verification required';
  end if;
  select * into existing from private.funded_requests
    where id = p_id and buyer_id = (select auth.uid());
  if not found then raise sqlstate 'PT404' using message = 'Request is unavailable'; end if;

  if p_outcome = 'settled' and existing.status = 'escrowed' then
    update public.listings set status = 'withdrawn'
      where id = existing.listing_id and owner_id = existing.seller_id and status = 'published';
  elsif p_outcome = 'cancelled' then
    update private.funded_requests set status = 'cancelled' where id = p_id
      and status in ('funded','negotiating','escrow_pending','failed','review');
  else
    raise sqlstate 'PT409' using message = 'The ledger action is unavailable for this order';
  end if;
end;
$$;

create function public.record_wallet_outcome(p_id uuid, p_outcome text, p_secret text)
returns void language sql security invoker set search_path = ''
as $$ select private.record_wallet_outcome(p_id, p_outcome, p_secret) $$;

revoke all on function private.record_wallet_outcome(uuid,text,text), public.record_wallet_outcome(uuid,text,text)
  from public, anon, authenticated;
grant execute on function private.record_wallet_outcome(uuid,text,text), public.record_wallet_outcome(uuid,text,text)
  to authenticated;
