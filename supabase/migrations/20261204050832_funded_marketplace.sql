create table private.funding_config (
  singleton boolean primary key default true check (singleton),
  secret_hash bytea not null,
  endpoint text not null check (endpoint like 'https://%')
);

create table private.wallet_links (
  owner_id uuid primary key references public.profiles(id) on delete cascade,
  address text not null check (address ~ '^0x[0-9a-f]{40}$')
);

create table private.wallet_link_challenges (
  owner_id uuid primary key references public.profiles(id) on delete cascade,
  nonce uuid not null default gen_random_uuid(),
  address text not null check (address ~ '^0x[0-9a-f]{40}$'),
  expires_at timestamptz not null default (statement_timestamp() + interval '5 minutes')
);

create table private.funded_requests (
  id uuid primary key,
  buyer_id uuid not null references public.profiles(id),
  buyer_wallet text not null,
  goal text not null check (char_length(btrim(goal)) between 2 and 240),
  ceiling bigint not null check (ceiling between 1 and 9007199254740991),
  expires_at timestamptz not null default (date_trunc('second', statement_timestamp()) + interval '1 hour'),
  status text not null default 'draft'
    check (status in ('draft', 'funding', 'funded', 'negotiating', 'escrow_pending', 'escrowed', 'expired', 'failed', 'review')),
  negotiation_id uuid unique references public.negotiations(id),
  seller_id uuid references public.profiles(id),
  seller_wallet text,
  listing_id uuid references public.listings(id),
  amount bigint check (amount between 1 and ceiling),
  collect_by timestamptz,
  reserve_hash text,
  escrow_hash text,
  created_at timestamptz not null default statement_timestamp()
);

create index requests_buyer_idx on private.funded_requests (buyer_id, created_at desc);
create index requests_seller_idx on private.funded_requests (seller_id, created_at desc);
create index requests_open_idx on private.funded_requests (expires_at) where status in ('funded','negotiating');
create index requests_listing_idx on private.funded_requests (listing_id);
create unique index requests_one_open_per_buyer on private.funded_requests(buyer_id)
  where status in ('draft','funding','funded','negotiating','escrow_pending','review');

alter table private.funding_config enable row level security;
alter table private.wallet_links enable row level security;
alter table private.wallet_link_challenges enable row level security;
alter table private.funded_requests enable row level security;
revoke all on private.funding_config, private.wallet_links, private.wallet_link_challenges, private.funded_requests
  from public, anon, authenticated;

create function private.wallet_link(p_action text, p_address text, p_nonce uuid, p_secret text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  challenge private.wallet_link_challenges%rowtype;
begin
  if actor is null or not exists (select 1 from public.profiles where id = actor) then
    raise sqlstate 'PT401' using message = 'Session required';
  end if;
  if p_action = 'issue' then
    if p_address is null or p_address !~ '^0x[0-9a-f]{40}$' then
      raise sqlstate 'PT400' using message = 'Invalid wallet address';
    end if;
    insert into private.wallet_link_challenges as c (owner_id, address)
    values (actor, p_address) on conflict (owner_id) do update
    set address = excluded.address, nonce = excluded.nonce, expires_at = excluded.expires_at
    returning * into challenge;
  elsif p_action = 'read' or p_action = 'confirm' then
    select * into challenge from private.wallet_link_challenges
    where owner_id = actor and nonce = p_nonce and expires_at > clock_timestamp() for update;
    if not found then
      raise sqlstate 'PT409' using message = 'Wallet challenge has expired';
    end if;
    if p_action = 'confirm' then
      if p_secret is null or length(p_secret) <> 64 or not exists (
        select 1 from private.funding_config where secret_hash = sha256(convert_to(p_secret, 'UTF8'))
      ) then
        raise sqlstate 'PT401' using message = 'Server verification required';
      end if;
      insert into private.wallet_links (owner_id, address) values (actor, challenge.address)
      on conflict (owner_id) do update set address = excluded.address;
      delete from private.wallet_link_challenges where owner_id = actor;
    end if;
  else
    raise sqlstate 'PT400' using message = 'Invalid wallet action';
  end if;
  return jsonb_build_object(
    'address', challenge.address, 'nonce', challenge.nonce, 'identity', actor,
    'expires', extract(epoch from challenge.expires_at)::bigint
  );
end;
$$;

create function public.wallet_link(p_action text, p_address text default null, p_nonce uuid default null, p_secret text default null)
returns jsonb language sql security invoker set search_path = ''
as $$ select private.wallet_link(p_action, p_address, p_nonce, p_secret) $$;

revoke all on function private.wallet_link(text,text,uuid,text), public.wallet_link(text,text,uuid,text)
  from public, anon, authenticated;
grant execute on function private.wallet_link(text,text,uuid,text), public.wallet_link(text,text,uuid,text)
  to authenticated;

-- Use the same participant checks, price policy and inference quota as listing negotiations.
create function private.open_negotiation(buyer uuid, p_id uuid, p_listing uuid, p_ceiling bigint)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  item public.listings%rowtype;
  buyer_agent uuid;
  seller_agent uuid;
  existing_id uuid;
begin
  select id into buyer_agent from public.agents where owner_id = buyer and role = 'buyer';
  if buyer_agent is null then
    raise sqlstate 'PT401' using message = 'Buyer session required';
  end if;
  if p_id is null or p_listing is null or p_ceiling is null
    or p_ceiling not between 0 and 9007199254740991 then
    raise sqlstate 'PT400' using message = 'Enter a valid HBAR limit';
  end if;

  select * into item from public.listings where id = p_listing and status = 'published' for update;
  if not found then
    raise sqlstate 'PT404' using message = 'Listing is unavailable';
  end if;
  if buyer = item.owner_id then
    raise sqlstate 'PT400' using message = 'You own this listing';
  end if;
  if p_ceiling = 0 and item.asking_price_tinybar > 0 then
    raise sqlstate 'PT400' using message = 'Enter a positive limit for this listing';
  end if;

  select id into existing_id from public.negotiations
  where listing_id = item.id and buyer_id = buyer
    and (id = p_id or (status = 'active' and expires_at > clock_timestamp()))
  order by (id = p_id) desc, created_at desc limit 1;
  if existing_id is not null then
    return existing_id;
  end if;
  if exists (select 1 from private.reservations where listing_id = item.id and expires_at > clock_timestamp()) then
    raise sqlstate 'PT409' using message = 'This item is temporarily held';
  end if;

  select id into seller_agent from public.agents where owner_id = item.owner_id and role = 'seller';
  if seller_agent is null then
    raise sqlstate 'PT409' using message = 'Seller Agent is unavailable';
  end if;

  -- The daily counter serializes starts across Vercel instances and anonymous identities.
  insert into private.negotiation_daily_usage as usage (utc_day, starts)
  values ((statement_timestamp() at time zone 'UTC')::date, 1)
  on conflict (utc_day) do update set starts = usage.starts + 1 where usage.starts < 16;
  if not found then
    raise sqlstate 'PT429' using message = 'Daily negotiation limit reached';
  end if;
  if (select count(*) from public.negotiations
      where buyer_id = buyer and created_at > statement_timestamp() - interval '1 hour') >= 3 then
    raise sqlstate 'PT429' using message = 'Buyer negotiation limit reached';
  end if;

  insert into public.negotiations
    (id, listing_id, listing_title, buyer_id, seller_id, buyer_agent_id, seller_agent_id, buyer_ceiling)
  values (p_id, item.id, item.title, buyer, item.owner_id, buyer_agent, seller_agent, p_ceiling);

  insert into private.jobs (job_key, kind, payload, max_attempts)
  values (p_id::text || ':0', 'negotiation_turn', jsonb_build_object('id', p_id, 'version', 0), 3);
  return p_id;
end;
$$;

revoke all on function private.open_negotiation(uuid,uuid,uuid,bigint) from public, anon, authenticated;

create or replace function private.start_negotiation(p_id uuid, p_listing uuid, p_ceiling bigint)
returns uuid language sql security definer set search_path = ''
as $$ select private.open_negotiation((select auth.uid()), p_id, p_listing, p_ceiling) $$;

create function private.funding_context()
returns jsonb
language sql
security definer
set search_path = ''
as $$
  with caller as (select auth.uid() as id),
  visible as (
    select r.*, r.buyer_id = c.id as mine, r.seller_id = c.id as matching
    from private.funded_requests r cross join caller c
    where r.buyer_id = c.id or r.seller_id = c.id or (r.status = 'funded' and r.expires_at > statement_timestamp())
    order by (r.buyer_id = c.id or r.seller_id = c.id) desc nulls last, r.created_at desc limit 24
  )
  select jsonb_build_object(
    'wallet', (select address from private.wallet_links where owner_id = c.id),
    'listings', coalesce((
      select jsonb_agg(jsonb_build_object('id', l.id, 'title', l.title) order by l.published_at desc)
      from (select id, title, published_at from public.listings
            where owner_id = c.id and status = 'published' and asking_price_tinybar > 0
            order by published_at desc limit 24) l
    ), '[]'::jsonb),
    'requests', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id, 'goal', r.goal, 'budget', r.ceiling::text, 'state', r.status, 'mine', coalesce(r.mine, false),
        'matching', coalesce(r.matching, false), 'expires', extract(epoch from r.expires_at)::bigint,
        'buyerWallet', case when r.mine then r.buyer_wallet end,
        'listing', case when r.mine or r.matching then r.listing_id end,
        'amount', case when r.mine or r.matching then r.amount::text end,
        'negotiation', case when r.mine or r.matching then r.negotiation_id end,
        'reserveHash', r.reserve_hash, 'escrowHash', r.escrow_hash
      ) order by r.created_at desc) from visible r
    ), '[]'::jsonb)
  ) from caller c
$$;

create function public.funding_context()
returns jsonb language sql security invoker set search_path = ''
as $$ select private.funding_context() $$;

revoke all on function private.funding_context(), public.funding_context() from public, anon, authenticated;
grant execute on function private.funding_context(), public.funding_context() to anon, authenticated;

create function private.change_funded_request(p_action text, p_id uuid, p_goal text, p_budget bigint, p_listing uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  payout text;
  request private.funded_requests%rowtype;
  candidate uuid := gen_random_uuid();
  negotiation uuid;
begin
  if actor is null or not exists (select 1 from public.profiles where id = actor) then
    raise sqlstate 'PT401' using message = 'Session required';
  end if;
  if not exists (select 1 from private.funding_config) then
    raise sqlstate 'PT503' using message = 'Testnet funding is unavailable';
  end if;
  if p_id is null then raise sqlstate 'PT400' using message = 'Request ID required'; end if;

  if p_action = 'draft' then
    select address into payout from private.wallet_links where owner_id = actor;
    if not found then raise sqlstate 'PT409' using message = 'Verify your wallet first'; end if;
    if p_goal is null or char_length(btrim(p_goal)) not between 2 and 240
      or p_budget is null or p_budget not between 1 and 9007199254740991 then
      raise sqlstate 'PT400' using message = 'Enter an item and a positive HBAR budget';
    end if;
    if exists (select 1 from private.funded_requests where id = p_id and buyer_id = actor) then return p_id; end if;
    perform pg_advisory_xact_lock(470097);
    if (select count(*) from private.funded_requests
      where created_at >= date_trunc('day', statement_timestamp(), 'UTC')) >= 24 then
      raise sqlstate 'PT429' using message = 'Daily testnet request limit reached';
    end if;
    insert into private.funded_requests(id, buyer_id, buyer_wallet, goal, ceiling)
      values (p_id, actor, payout, btrim(p_goal), p_budget);
    return p_id;
  end if;

  select * into request from private.funded_requests where id = p_id;
  if not found then raise sqlstate 'PT404' using message = 'Request is unavailable'; end if;

  if p_action = 'publish' and request.buyer_id = actor then
    select * into request from private.funded_requests where id = p_id for update;
    if request.status in ('funding','funded','negotiating','escrow_pending','escrowed') then return p_id; end if;
    if request.status <> 'draft' or request.expires_at <= clock_timestamp() + interval '2 minutes' then
      raise sqlstate 'PT409' using message = 'Request setup has expired';
    end if;
    update private.funded_requests set status = 'funding' where id = p_id;
    insert into private.jobs (job_key, kind, payload, max_attempts)
      values (p_id::text || ':reserve', 'funding', jsonb_build_object('id', p_id, 'step', 'reserve'), 16);
    return p_id;
  end if;

  if p_action = 'match' and request.buyer_id <> actor then
    select address into payout from private.wallet_links where owner_id = actor;
    if payout is null or payout = request.buyer_wallet then
      raise sqlstate 'PT409' using message = 'Verify a seller wallet distinct from the buyer';
    end if;
    -- Follow negotiation lock order (conversation, listing, request) on worker paths.
    perform 1 from public.listings where id = p_listing and owner_id = actor
      and status = 'published' and asking_price_tinybar > 0 for update;
    if not found then raise sqlstate 'PT404' using message = 'Choose one of your paid listings'; end if;
    select * into request from private.funded_requests where id = p_id for update;
    if request.status = 'negotiating' and request.seller_id = actor and request.listing_id = p_listing then
      return request.negotiation_id;
    end if;
    if request.status <> 'funded' or request.expires_at <= clock_timestamp() + interval '2 minutes' then
      raise sqlstate 'PT409' using message = 'Request is unavailable';
    end if;
    negotiation := private.open_negotiation(request.buyer_id, candidate, p_listing, request.ceiling);
    if negotiation <> candidate then
      raise sqlstate 'PT409' using message = 'There is already an active negotiation for this listing';
    end if;
    update private.funded_requests set status = 'negotiating', negotiation_id = negotiation,
      seller_id = actor, seller_wallet = payout, listing_id = p_listing where id = p_id;
    return negotiation;
  end if;

  raise sqlstate 'PT403' using message = 'Action is unavailable for this session';
exception when unique_violation then
  raise sqlstate 'PT409' using message = 'Finish your active request before starting another';
end;
$$;

create function public.change_funded_request(p_action text, p_id uuid, p_goal text default null,
  p_budget bigint default null, p_listing uuid default null)
returns uuid language sql security invoker set search_path = ''
as $$ select private.change_funded_request(p_action, p_id, p_goal, p_budget, p_listing) $$;

revoke all on function private.change_funded_request(text,uuid,text,bigint,uuid),
  public.change_funded_request(text,uuid,text,bigint,uuid) from public, anon, authenticated;
grant execute on function private.change_funded_request(text,uuid,text,bigint,uuid),
  public.change_funded_request(text,uuid,text,bigint,uuid) to authenticated;

create function private.enqueue_escrow()
returns trigger
language plpgsql set search_path = ''
as $$
declare
  request private.funded_requests%rowtype;
  price bigint;
  deadline timestamptz := date_trunc('second', clock_timestamp()) + interval '30 minutes';
begin
  select * into request from private.funded_requests where negotiation_id = new.id and status = 'negotiating' for update;
  if not found then return new; end if;

  if new.status = 'agreed' and request.expires_at > clock_timestamp() then
    select amount_tinybar into price from public.agent_messages where negotiation_id = new.id and turn = new.version
      and action = 'accept';
    if price is null or price < 1 or price > request.ceiling then
      raise exception 'Accepted offer is outside the funded request';
    end if;
    update private.funded_requests set status = 'escrow_pending', amount = price, collect_by = deadline where id = request.id;
    update private.reservations set expires_at = greatest(expires_at, deadline) where negotiation_id = new.id;
    insert into private.jobs(job_key, kind, payload, max_attempts)
      values (request.id::text || ':escrow', 'funding', jsonb_build_object('id', request.id, 'step', 'escrow'), 16);
  elsif new.status <> 'active' then
    update private.funded_requests set
      status = case when expires_at > clock_timestamp() then 'funded' else 'expired' end,
      negotiation_id = null, seller_id = null, seller_wallet = null, listing_id = null
      where id = request.id;
  end if;
  return new;
end;
$$;

create trigger enqueue_escrow after update of status on public.negotiations
  for each row when (old.status is distinct from new.status)
  execute function private.enqueue_escrow();

create function private.wake_funding()
returns void
language plpgsql set search_path = ''
as $$
declare
  target text;
  token text;
begin
  select endpoint into target from private.funding_config;
  if target is null or not exists (
    select 1 from private.jobs where kind = 'funding' and status in ('queued', 'running')
      and coalesce(lease_until, available_at) <= statement_timestamp()
  ) then return; end if;
  select decrypted_secret into token from vault.decrypted_secrets where name = 'trashure_negotiation_worker';
  perform net.http_post(url := target,
    headers := jsonb_build_object('Authorization', 'Bearer ' || token, 'Content-Type', 'application/json'),
    timeout_milliseconds := 45000);
end;
$$;

create function private.wake_funding_on_insert()
returns trigger language plpgsql set search_path = ''
as $$
begin
  perform private.wake_funding();
  return new;
exception when others then
  return new;
end;
$$;

create trigger wake_funding_on_insert after insert on private.jobs
  for each row when (new.kind = 'funding') execute function private.wake_funding_on_insert();

create function private.recover_funding()
returns void language plpgsql set search_path = ''
as $$
begin
  update private.funded_requests set status = 'expired'
  where status in ('draft','funded','negotiating') and expires_at <= statement_timestamp();

  perform private.wake_funding();
end;
$$;

revoke all on function private.enqueue_escrow(), private.wake_funding(), private.wake_funding_on_insert(),
  private.recover_funding() from public, anon, authenticated;
select cron.schedule('trashure-funding-recovery', '* * * * *', 'select private.recover_funding()');

-- One signed transaction at a time for the dedicated testnet executor.
-- Persist exact signed bytes before submission; replay only those bytes after an uncertain response.
create function private.funding_work(p_wake text, p_secret text, p_action text, p_job uuid, p_lease uuid, p_meta jsonb)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  job private.jobs%rowtype;
  request private.funded_requests%rowtype;
  lane uuid;
  terminal text;
begin
  if p_wake is null or length(p_wake) <> 72 or p_secret is null or length(p_secret) <> 64 or not exists (
    select 1 from private.funding_config where secret_hash = sha256(convert_to(p_secret, 'UTF8'))
  ) or not exists (
    select 1 from private.negotiation_worker_config where wake_hash = sha256(convert_to(p_wake, 'UTF8'))
  ) then
    raise sqlstate 'PT401' using message = 'Worker authorization required';
  end if;

  if p_action = 'claim' then
    if not pg_try_advisory_xact_lock(470096) then return null; end if;
    if exists (select 1 from private.jobs where kind = 'funding' and status = 'running'
      and lease_until > clock_timestamp()) then return null; end if;

    select id into lane from private.jobs where kind = 'funding' and payload ? 'wire'
      and status in ('queued','running','dead') order by created_at limit 1;
    select * into job from private.jobs where kind = 'funding' and status in ('queued','running')
      and (lane is null or id = lane) and coalesce(lease_until,available_at) <= clock_timestamp()
      order by created_at limit 1 for update skip locked;
    if not found then return null; end if;

    if job.attempts = job.max_attempts then
      update private.jobs set status = 'dead', lease_token = null, lease_until = null where id = job.id;
      update private.funded_requests set status = case when job.payload ? 'wire' then 'review' else 'failed' end
      where id = (job.payload->>'id')::uuid;
      return null;
    end if;
    update private.jobs set status = 'running', attempts = attempts + 1,
      lease_token = gen_random_uuid(), lease_until = clock_timestamp() + interval '1 minute'
      where id = job.id returning * into job;
    select * into strict request from private.funded_requests where id = (job.payload->>'id')::uuid;
    return jsonb_build_object(
      'job', job.id, 'lease', job.lease_token, 'step', job.payload->>'step', 'wire', job.payload->>'wire',
      'id', request.id, 'buyer', request.buyer_wallet, 'goal', request.goal, 'budget', request.ceiling::text,
      'expires', extract(epoch from request.expires_at)::bigint, 'seller', request.seller_wallet,
      'amount', request.amount::text, 'listing', request.listing_id, 'negotiation', request.negotiation_id,
      'collectBy', extract(epoch from request.collect_by)::bigint
    );
  end if;

  select * into job from private.jobs where id = p_job and kind = 'funding' for update;
  if not found or p_lease is null or job.status <> 'running' or job.lease_token <> p_lease
    or job.lease_until <= clock_timestamp() then
    raise sqlstate 'PT409' using message = 'Job lease is stale';
  end if;
  if p_action = 'stage' then
    if job.payload ? 'wire' or p_meta->>'wire' is null or char_length(p_meta->>'wire') > 4096
      or p_meta->>'wire' !~ '^0x[0-9a-f]+$' then
      raise sqlstate 'PT409' using message = 'Invalid transaction intent';
    end if;
    update private.jobs set payload = payload || jsonb_build_object('wire', p_meta->>'wire') where id = job.id;
  elsif p_action = 'result' then
    if p_meta->>'outcome' = 'confirmed' and p_meta->>'hash' ~ '^0x[0-9a-f]{64}$' then
      if job.payload->>'step' = 'reserve' then
        update private.funded_requests set status = 'funded', reserve_hash = p_meta->>'hash'
        where id = (job.payload->>'id')::uuid and status = 'funding';
      else
        update private.funded_requests set status = 'escrowed', escrow_hash = p_meta->>'hash'
        where id = (job.payload->>'id')::uuid and status = 'escrow_pending';
      end if;
      if not found then raise sqlstate 'PT409' using message = 'Request state changed'; end if;
      perform private.finish_job(job.id, p_lease, true);
    elsif p_meta->>'outcome' = 'rejected' then
      update private.funded_requests set status = 'failed' where id = (job.payload->>'id')::uuid;
      perform private.finish_job(job.id, p_lease, true);
    else
      terminal := private.finish_job(job.id, p_lease, false);
      if terminal = 'dead' then
        update private.funded_requests set status = case when job.payload ? 'wire' then 'review' else 'failed' end
        where id = (job.payload->>'id')::uuid;
      end if;
    end if;
  else
    raise sqlstate 'PT400' using message = 'Invalid worker action';
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

create function public.funding_work(p_wake text, p_secret text, p_action text,
  p_job uuid default null, p_lease uuid default null, p_meta jsonb default null)
returns jsonb language sql security invoker set search_path = ''
as $$ select private.funding_work(p_wake, p_secret, p_action, p_job, p_lease, p_meta) $$;

revoke all on function private.funding_work(text,text,text,uuid,uuid,jsonb),
  public.funding_work(text,text,text,uuid,uuid,jsonb) from public, anon, authenticated;
grant execute on function private.funding_work(text,text,text,uuid,uuid,jsonb),
  public.funding_work(text,text,text,uuid,uuid,jsonb) to anon;
