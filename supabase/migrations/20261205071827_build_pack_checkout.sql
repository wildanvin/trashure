-- A build shares one authorized vault. Each paid part keeps its own request, hold and escrow order.
create table private.build_packs (
  id uuid primary key,
  buyer_id uuid not null references public.profiles(id),
  buyer_wallet text,
  title text not null,
  total bigint not null check (total between 0 and 9007199254740991),
  per_order_cap bigint not null check (per_order_cap between 0 and total),
  free_listings uuid[] not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default clock_timestamp(),
  published_at timestamptz,
  cancelled_at timestamptz
);
alter table private.build_packs enable row level security;
revoke all on private.build_packs from public, anon, authenticated;
create index build_packs_buyer_idx on private.build_packs (buyer_id, created_at desc);

alter table private.funded_requests add column pack_id uuid references private.build_packs(id);
create index funded_requests_pack_idx on private.funded_requests (pack_id) where pack_id is not null;
create unique index requests_one_standalone_per_buyer on private.funded_requests(buyer_id)
  where pack_id is null and status in ('draft','funding','funded','negotiating','escrow_pending','review');
drop index private.requests_one_open_per_buyer;

create function private.prepare_build_pack(p_id uuid, p_title text, p_items jsonb, p_missing jsonb)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  buyer uuid := (select auth.uid());
  linked_wallet text;
  chosen record;
  item public.listings%rowtype;
  seller_address text;
  child uuid;
  total_amount numeric := 0;
  largest bigint := 0;
  paid_count integer := 0;
  item_count integer;
  free_items uuid[] := '{}';
  deadline timestamptz := date_trunc('second', clock_timestamp()) + interval '30 minutes';
begin
  if buyer is null or not exists (select 1 from public.profiles where id = buyer) then
    raise sqlstate 'PT401' using message = 'Buyer session required';
  end if;
  if p_id is null or p_title is null or char_length(btrim(p_title)) not between 2 and 100
      or jsonb_typeof(p_items) is distinct from 'array' or jsonb_typeof(p_missing) is distinct from 'array' then
    raise sqlstate 'PT400' using message = 'Check the build details';
  end if;
  item_count := jsonb_array_length(p_items);
  if item_count not between 1 and 5 or jsonb_array_length(p_missing) > 4 then
    raise sqlstate 'PT400' using message = 'Choose up to five listings and four missing items';
  end if;

  -- Follow the same listing-before-quota lock order as direct checkout.
  perform 1 from public.listings where id in (select l.id from jsonb_to_recordset(p_items) as l(id uuid))
    order by id for update;
  perform pg_advisory_xact_lock(470097);
  if exists (select 1 from private.build_packs where id = p_id and buyer_id = buyer) then return p_id; end if;
  if exists (select 1 from private.build_packs
    where buyer_id = buyer and published_at is null and cancelled_at is null and expires_at > clock_timestamp()) then
    raise sqlstate 'PT409' using message = 'Finish or cancel the build setup already in Get';
  end if;
  if (select count(distinct l.id) from jsonb_to_recordset(p_items) as l(id uuid)) <> item_count then
    raise sqlstate 'PT400' using message = 'Each listing can appear once per build';
  end if;
  select address into linked_wallet from private.wallet_links where owner_id = buyer;

  for chosen in select * from jsonb_to_recordset(p_items) as l(id uuid, price bigint) loop
    select * into item from public.listings where id = chosen.id and status = 'published';
    if not found then raise sqlstate 'PT404' using message = 'A part is no longer available. Ask Getty to replan'; end if;
    if item.owner_id = buyer then
      raise sqlstate 'PT409' using message = 'Your own listing cannot be included in checkout';
    end if;
    if chosen.price is distinct from item.asking_price_tinybar then
      raise sqlstate 'PT409' using message = 'A listing price changed. Ask Getty to replan';
    end if;
    if item.asking_price_tinybar = 0 then
      if exists (select 1 from private.reservations where listing_id = item.id and expires_at > clock_timestamp()
        and free_buyer_id is distinct from buyer) then
        raise sqlstate 'PT409' using message = 'A free part is already held. Ask Getty to replan';
      end if;
      free_items := array_append(free_items, item.id);
      continue;
    end if;
    if exists (select 1 from private.reservations where listing_id = item.id and expires_at > clock_timestamp()) then
      raise sqlstate 'PT409' using message = 'A part is already held. Ask Getty to replan';
    end if;
    select address into seller_address from private.wallet_links where owner_id = item.owner_id;
    if seller_address is null or seller_address = linked_wallet then
      raise sqlstate 'PT409' using message = 'A paid part needs a verified seller wallet different from yours';
    end if;
    paid_count := paid_count + 1;
    total_amount := total_amount + item.asking_price_tinybar;
    largest := greatest(largest, item.asking_price_tinybar);
  end loop;
  if cardinality(free_items) > 3 then
    raise sqlstate 'PT429' using message = 'A build can include up to three free holds';
  end if;
  for chosen in select * from jsonb_to_recordset(p_missing) as m(goal text, budget bigint) loop
    if chosen.goal is null or char_length(btrim(chosen.goal)) not between 2 and 240
       or chosen.budget is null or chosen.budget not between 1 and 9007199254740991 then
      raise sqlstate 'PT400' using message = 'Each funded request needs an item and a positive maximum price';
    end if;
    paid_count := paid_count + 1;
    total_amount := total_amount + chosen.budget;
    largest := greatest(largest, chosen.budget);
  end loop;
  if total_amount > 9007199254740991 then raise sqlstate 'PT400' using message = 'Build budget is too large'; end if;
  if paid_count > 0 then
    if linked_wallet is null then raise sqlstate 'PT409' using message = 'Verify your wallet first'; end if;
    if not exists (select 1 from private.funding_config) then raise sqlstate 'PT503' using message = 'Testnet funding is unavailable'; end if;
    if (select count(*) from private.funded_requests where created_at >= date_trunc('day', statement_timestamp(), 'UTC'))
       + paid_count > 24 then raise sqlstate 'PT429' using message = 'Daily testnet request limit reached'; end if;
  end if;

  insert into private.build_packs (id, buyer_id, buyer_wallet, title, total, per_order_cap, free_listings, expires_at)
    values (p_id, buyer, linked_wallet, btrim(p_title), total_amount::bigint, largest, free_items, deadline);
  for chosen in
    select l.* from public.listings l join jsonb_to_recordset(p_items) as part(id uuid) on l.id = part.id
    where l.asking_price_tinybar > 0 order by l.id
  loop
    select address into seller_address from private.wallet_links where owner_id = chosen.owner_id;
    if seller_address is null or seller_address = linked_wallet then
      raise sqlstate 'PT409' using message = 'A seller wallet changed. Start checkout again';
    end if;
    insert into private.funded_requests
      (id, buyer_id, buyer_wallet, goal, ceiling, expires_at, pack_id,
       listing_purchase, seller_id, seller_wallet, listing_id, amount)
    values
      (gen_random_uuid(), buyer, linked_wallet, case when char_length(btrim(chosen.title)) < 2
        then 'Purchase ' || chosen.title else chosen.title end, chosen.asking_price_tinybar, deadline, p_id,
        true, chosen.owner_id, seller_address, chosen.id, chosen.asking_price_tinybar)
    returning id into child;
    insert into private.reservations as held (listing_id, funded_request_id, expires_at)
      values (chosen.id, child, deadline)
    on conflict (listing_id) do update set negotiation_id = null, free_buyer_id = null,
      funded_request_id = excluded.funded_request_id, expires_at = excluded.expires_at
    where held.expires_at <= clock_timestamp();
    if not found then raise sqlstate 'PT409' using message = 'A part is already held. Ask Getty to replan'; end if;
  end loop;
  insert into private.funded_requests (id, buyer_id, buyer_wallet, goal, ceiling, expires_at, pack_id)
    select gen_random_uuid(), buyer, linked_wallet, btrim(m.goal), m.budget, deadline, p_id
    from jsonb_to_recordset(p_missing) as m(goal text, budget bigint);
  return p_id;
end;
$$;

create function private.change_build_pack(p_id uuid, p_action text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  pack private.build_packs%rowtype;
  listing uuid;
  child uuid;
begin
  select * into pack from private.build_packs where id = p_id and buyer_id = (select auth.uid()) for update;
  if not found then raise sqlstate 'PT404' using message = 'Build checkout is unavailable'; end if;
  if p_action = 'cancel' and pack.published_at is null then
    update private.build_packs set cancelled_at = coalesce(cancelled_at, clock_timestamp()) where id = pack.id;
    update private.funded_requests set status = 'cancelled' where pack_id = pack.id and status = 'draft';
    return;
  end if;
  if p_action is distinct from 'publish' then raise sqlstate 'PT400' using message = 'Build action is unavailable'; end if;
  if pack.published_at is not null then return; end if;
  if pack.cancelled_at is not null or pack.expires_at <= clock_timestamp() + interval '2 minutes'
    or exists (select 1 from private.funded_requests where pack_id = pack.id and status <> 'draft') then
    raise sqlstate 'PT409' using message = 'Build setup has expired or a part was cancelled';
  end if;

  for listing in select id from unnest(pack.free_listings) as free(id) order by id loop
    perform private.free_pickups(listing, true);
  end loop;
  update private.build_packs set published_at = clock_timestamp() where id = pack.id;
  for child in select id from private.funded_requests where pack_id = pack.id order by id loop
    perform private.change_funded_request('publish', child, null, null, null);
  end loop;
end;
$$;

-- Child requests may be funded only after their owner submits the whole pack.
create function private.guard_pack_submission()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if not exists (select 1 from private.build_packs where id = new.pack_id and published_at is not null) then
    raise sqlstate 'PT409' using message = 'Submit this order from its build checkout';
  end if;
  return new;
end;
$$;
create trigger guard_pack_submission before update of status on private.funded_requests
  for each row when (new.pack_id is not null and old.status = 'draft' and new.status = 'funding')
  execute function private.guard_pack_submission();

create function private.read_build_packs()
returns jsonb language sql security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id, 'title', p.title, 'buyerWallet', p.buyer_wallet,
    'budget', p.total::text, 'perOrderCap', p.per_order_cap::text,
    'expires', extract(epoch from p.expires_at)::bigint,
    'published', p.published_at is not null, 'cancelled', p.cancelled_at is not null,
    'freeCount', cardinality(p.free_listings),
    'requests', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'goal', r.goal,
      'state', r.status, 'budget', r.ceiling::text, 'listing', r.listing_id,
      'reserveHash', r.reserve_hash, 'escrowHash', r.escrow_hash)
      order by r.created_at, r.id) from private.funded_requests r where r.pack_id = p.id), '[]'::jsonb)
  ) order by p.created_at desc), '[]'::jsonb)
  from (select * from private.build_packs where buyer_id = (select auth.uid()) order by created_at desc limit 8) p
$$;

create function public.prepare_build_pack(p_id uuid, p_title text, p_items jsonb, p_missing jsonb)
returns uuid language sql security invoker set search_path = ''
as $$ select private.prepare_build_pack(p_id, p_title, p_items, p_missing) $$;
create function public.change_build_pack(p_id uuid, p_action text)
returns void language sql security invoker set search_path = ''
as $$ select private.change_build_pack(p_id, p_action) $$;
create function public.read_build_packs()
returns jsonb language sql security invoker set search_path = ''
as $$ select private.read_build_packs() $$;

revoke all on function private.prepare_build_pack(uuid,text,jsonb,jsonb), public.prepare_build_pack(uuid,text,jsonb,jsonb),
  private.change_build_pack(uuid,text), public.change_build_pack(uuid,text),
  private.read_build_packs(), public.read_build_packs(), private.guard_pack_submission()
  from public, anon, authenticated;
grant execute on function private.prepare_build_pack(uuid,text,jsonb,jsonb), public.prepare_build_pack(uuid,text,jsonb,jsonb),
  private.change_build_pack(uuid,text), public.change_build_pack(uuid,text), private.read_build_packs(), public.read_build_packs()
  to authenticated;

-- Extend existing RPC results without changing worker leases or public request visibility.
create or replace function private.funding_context_for_builds()
returns jsonb language sql security definer set search_path = ''
as $$
  with base as (select private.funding_context() as data)
  select jsonb_set(base.data, '{requests}', coalesce((
    select jsonb_agg(case when r.pack_id is not null
      then entry.value || jsonb_build_object('packId', r.pack_id) else entry.value end order by entry.ordinality)
    from jsonb_array_elements(base.data->'requests') with ordinality as entry(value, ordinality)
    left join private.funded_requests r on r.id = (entry.value->>'id')::uuid and r.buyer_id = (select auth.uid())
  ), '[]'::jsonb)) from base
$$;
create or replace function public.funding_context()
returns jsonb language sql security invoker set search_path = ''
as $$ select private.funding_context_for_builds() $$;
revoke all on function private.funding_context_for_builds() from public, anon, authenticated;
grant execute on function private.funding_context_for_builds() to anon, authenticated;

create function private.funding_work_for_builds(p_wake text, p_secret text, p_action text, p_job uuid, p_lease uuid, p_meta jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  work jsonb;
  pack uuid;
begin
  work := private.funding_work(p_wake, p_secret, p_action, p_job, p_lease, p_meta);
  if p_action = 'claim' and work is not null then
    select pack_id into pack from private.funded_requests where id = (work->>'id')::uuid;
    if pack is not null then return work || jsonb_build_object('packId', pack); end if;
  end if;
  return work;
end;
$$;
create or replace function public.funding_work(p_wake text, p_secret text, p_action text,
  p_job uuid default null, p_lease uuid default null, p_meta jsonb default null)
returns jsonb language sql security invoker set search_path = ''
as $$ select private.funding_work_for_builds(p_wake, p_secret, p_action, p_job, p_lease, p_meta) $$;
revoke all on function private.funding_work_for_builds(text,text,text,uuid,uuid,jsonb) from public, anon, authenticated;
grant execute on function private.funding_work_for_builds(text,text,text,uuid,uuid,jsonb) to anon;
