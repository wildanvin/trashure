create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists supabase_vault with schema vault;

create table public.negotiations (
  id uuid primary key,
  listing_id uuid not null references public.listings (id) on delete cascade,
  listing_title text not null,
  buyer_id uuid not null references public.profiles (id) on delete cascade,
  seller_id uuid not null references public.profiles (id) on delete cascade,
  buyer_agent_id uuid not null references public.agents (id) on delete cascade,
  seller_agent_id uuid not null references public.agents (id) on delete cascade,
  buyer_ceiling bigint not null check (buyer_ceiling between 0 and 9007199254740991),
  status text not null default 'active' check (status in ('active', 'agreed', 'no_deal', 'expired', 'failed')),
  version integer not null default 0 check (version between 0 and 6),
  created_at timestamptz not null default statement_timestamp(),
  expires_at timestamptz not null default (statement_timestamp() + interval '15 minutes'),
  reserved_until timestamptz,
  check (buyer_id <> seller_id),
  check ((status = 'agreed') = (reserved_until is not null))
);

create index negotiations_buyer_idx on public.negotiations (buyer_id, created_at desc);
create index negotiations_seller_idx on public.negotiations (seller_id, created_at desc);
create index negotiations_listing_idx on public.negotiations (listing_id);
create index negotiations_active_idx on public.negotiations (expires_at) where status = 'active';

create table public.agent_messages (
  negotiation_id uuid not null references public.negotiations (id) on delete cascade,
  turn integer not null check (turn between 1 and 6),
  actor text not null check (actor in ('buyer', 'seller')),
  action text not null check (action in ('offer', 'accept', 'decline')),
  amount_tinybar bigint check (amount_tinybar between 0 and 9007199254740991),
  primary key (negotiation_id, turn),
  check ((action = 'decline') = (amount_tinybar is null))
);

create table private.reservations (
  listing_id uuid primary key references public.listings (id) on delete cascade,
  negotiation_id uuid not null references public.negotiations (id) on delete cascade,
  expires_at timestamptz not null
);

create table private.negotiation_daily_usage (
  utc_day date primary key,
  starts integer not null check (starts between 1 and 16)
);

create table private.negotiation_worker_config (
  singleton boolean primary key default true check (singleton),
  wake_hash bytea not null,
  worker_hash bytea,
  endpoint text
);

alter table public.negotiations enable row level security;
alter table public.agent_messages enable row level security;
alter table private.reservations enable row level security;
alter table private.negotiation_daily_usage enable row level security;
alter table private.negotiation_worker_config enable row level security;

revoke all on public.negotiations, public.agent_messages, private.reservations,
  private.negotiation_daily_usage, private.negotiation_worker_config from public, anon, authenticated;
grant select (id, listing_id, listing_title, status, version, created_at, expires_at, reserved_until)
  on public.negotiations to authenticated;
grant select on public.agent_messages to authenticated;

create policy negotiations_read_participants on public.negotiations for select to authenticated
  using ((select auth.uid()) in (buyer_id, seller_id));
create policy messages_read_participants on public.agent_messages for select to authenticated
  using (exists (select 1 from public.negotiations where id = negotiation_id));

-- Store the wake credential in Vault. pg_net never receives the Vercel worker secret.
do $$
declare
  token text := gen_random_uuid()::text || gen_random_uuid()::text;
begin
  perform vault.create_secret(token, 'trashure_negotiation_worker');
  insert into private.negotiation_worker_config (wake_hash) values (sha256(convert_to(token, 'UTF8')));
end;
$$;

create function private.start_negotiation(p_id uuid, p_listing uuid, p_ceiling bigint)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  buyer uuid := (select auth.uid());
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

create function public.start_negotiation(p_id uuid, p_listing uuid, p_ceiling bigint)
returns uuid
language sql
security invoker
set search_path = ''
as $$ select private.start_negotiation(p_id, p_listing, p_ceiling) $$;

revoke all on function public.start_negotiation(uuid, uuid, bigint), private.start_negotiation(uuid, uuid, bigint)
  from public, anon, authenticated;
grant execute on function public.start_negotiation(uuid, uuid, bigint), private.start_negotiation(uuid, uuid, bigint)
  to authenticated;

-- Wake the worker after a turn commits. Cron also wakes it when a lease or retry becomes due.
create function private.wake_negotiations()
returns void
language plpgsql
set search_path = ''
as $$
declare
  target text;
  token text;
begin
  select endpoint into target from private.negotiation_worker_config;
  if target is null or not exists (
    select 1 from private.jobs where kind = 'negotiation_turn' and status in ('queued', 'running')
      and coalesce(lease_until, available_at) <= statement_timestamp()
  ) then
    return;
  end if;
  select decrypted_secret into token from vault.decrypted_secrets where name = 'trashure_negotiation_worker';
  perform net.http_post(
    url := target,
    headers := jsonb_build_object('Authorization', 'Bearer ' || token, 'Content-Type', 'application/json'),
    timeout_milliseconds := 35000
  );
end;
$$;

create function private.wake_negotiation_on_insert()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform private.wake_negotiations();
  return new;
exception when others then
  -- An unavailable webhook must leave the committed job available to Cron.
  return new;
end;
$$;

create trigger wake_negotiation_on_insert after insert on private.jobs
for each row when (new.kind = 'negotiation_turn')
execute function private.wake_negotiation_on_insert();

create function private.recover_negotiations()
returns void
language plpgsql
set search_path = ''
as $$
begin
  update public.negotiations set status = 'expired'
  where status = 'active' and expires_at <= statement_timestamp();

  update public.negotiations as conversation set status = 'failed'
  from private.jobs as job
  where conversation.status = 'active' and job.kind = 'negotiation_turn' and job.status = 'dead'
    and job.job_key = conversation.id::text || ':' || conversation.version;

  perform private.wake_negotiations();
end;
$$;

revoke all on function private.wake_negotiations(), private.wake_negotiation_on_insert(), private.recover_negotiations()
  from public, anon, authenticated;

-- This narrow worker RPC uses a dedicated credential. It cannot inspect or claim other job kinds.
-- Claim returns only the current actor's policy and the shared offer transcript.
create function private.negotiation_work(
  p_key text, p_worker text, p_job uuid, p_lease uuid, p_action text, p_amount bigint
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  job private.jobs%rowtype;
  conversation public.negotiations%rowtype;
  item public.listings%rowtype;
  turn_actor text;
  seller_floor bigint;
  seller_instructions text;
  previous public.agent_messages%rowtype;
  accepted_amount bigint;
  held_until timestamptz;
  next_status text := 'active';
begin
  if p_key is null or length(p_key) <> 72 or p_worker is null or length(p_worker) <> 64 or not exists (
    select 1 from private.negotiation_worker_config
    where wake_hash = sha256(convert_to(p_key, 'UTF8')) and worker_hash = sha256(convert_to(p_worker, 'UTF8'))
  ) then
    raise sqlstate 'PT401' using message = 'Worker authorization required';
  end if;

  if p_job is null then
    select * into job from private.claim_job('negotiation_turn');
    if not found then return null; end if;
  else
    select * into job from private.jobs where id = p_job and kind = 'negotiation_turn' for update;
    if not found or p_lease is null or job.status <> 'running' or job.lease_token <> p_lease
      or job.lease_until <= clock_timestamp() then
      raise sqlstate 'PT409' using message = 'Job lease is stale';
    end if;
  end if;

  select * into conversation from public.negotiations where id = (job.payload->>'id')::uuid for update;
  if not found or conversation.status <> 'active' or conversation.version <> (job.payload->>'version')::integer then
    perform private.finish_job(job.id, job.lease_token, true);
    return jsonb_build_object('skipped', true);
  end if;
  select * into item from public.listings where id = conversation.listing_id for update;
  if conversation.expires_at <= clock_timestamp() then
    next_status := 'expired';
  elsif item.status <> 'published' or item.owner_id <> conversation.seller_id or exists (
    select 1 from private.reservations where listing_id = item.id and expires_at > clock_timestamp()
  ) then
    next_status := 'no_deal';
  end if;
  if next_status <> 'active' then
    update public.negotiations set status = next_status where id = conversation.id;
    perform private.finish_job(job.id, job.lease_token, true);
    return jsonb_build_object('skipped', true);
  end if;

  select minimum_price_tinybar, instructions into seller_floor, seller_instructions
  from public.listing_seller_details where listing_id = item.id and owner_id = item.owner_id;
  -- Paid listings require a positive offer. Without a minimum, use the asking price.
  seller_floor := case when item.asking_price_tinybar = 0 then 0
    else greatest(1, least(coalesce(seller_floor, item.asking_price_tinybar), item.asking_price_tinybar)) end;
  turn_actor := case when conversation.version % 2 = 0 then 'buyer' else 'seller' end;
  select * into previous from public.agent_messages
  where negotiation_id = conversation.id and turn = conversation.version;

  if p_job is null then
    return jsonb_build_object(
      'jobId', job.id, 'lease', job.lease_token, 'actor', turn_actor,
      'item', jsonb_build_object('title', item.title, 'description', item.description, 'asking', item.asking_price_tinybar::text),
      'limit', (case when turn_actor = 'buyer' then conversation.buyer_ceiling else seller_floor end)::text,
      'preferences', case when turn_actor = 'seller' then seller_instructions end,
      'messages', coalesce((
        select jsonb_agg(jsonb_build_object('actor', actor, 'action', action, 'amount', amount_tinybar::text) order by turn)
        from public.agent_messages where negotiation_id = conversation.id
      ), '[]'::jsonb)
    );
  end if;

  if job.lease_until <= clock_timestamp() then
    raise sqlstate 'PT409' using message = 'Job lease is stale';
  end if;
  if p_action is null then
    if private.finish_job(job.id, job.lease_token, false) = 'dead' then
      update public.negotiations set status = 'failed' where id = conversation.id;
    end if;
    return jsonb_build_object('retried', true);
  end if;

  if p_action = 'offer' and p_amount is not null
    and p_amount between (case when item.asking_price_tinybar = 0 then 0 else 1 end) and item.asking_price_tinybar
    and ((turn_actor = 'buyer' and p_amount <= conversation.buyer_ceiling)
      or (turn_actor = 'seller' and p_amount >= seller_floor)) then
    if conversation.version = 5 then next_status := 'no_deal'; end if;
  elsif p_action = 'accept' and p_amount is null and previous.action = 'offer'
    and previous.amount_tinybar between seller_floor and least(conversation.buyer_ceiling, item.asking_price_tinybar) then
    accepted_amount := previous.amount_tinybar;
    next_status := 'agreed';
    held_until := clock_timestamp() + interval '30 minutes';
    insert into private.reservations (listing_id, negotiation_id, expires_at)
    values (item.id, conversation.id, held_until)
    on conflict (listing_id) do update
      set negotiation_id = excluded.negotiation_id, expires_at = excluded.expires_at
      where private.reservations.expires_at <= clock_timestamp();
    if not found then
      raise sqlstate 'PT409' using message = 'This item is temporarily held';
    end if;
  elsif p_action = 'decline' and p_amount is null then
    next_status := 'no_deal';
  else
    raise sqlstate 'PT422' using message = 'Action is outside negotiation policy';
  end if;

  insert into public.agent_messages (negotiation_id, turn, actor, action, amount_tinybar)
  values (conversation.id, conversation.version + 1, turn_actor, p_action, coalesce(p_amount, accepted_amount));
  update public.negotiations set version = version + 1, status = next_status, reserved_until = held_until
  where id = conversation.id;
  perform private.finish_job(job.id, job.lease_token, true);

  if next_status = 'active' then
    insert into private.jobs (job_key, kind, payload, max_attempts)
    values (conversation.id::text || ':' || (conversation.version + 1), job.kind,
      jsonb_build_object('id', conversation.id, 'version', conversation.version + 1), 3);
  end if;

  return jsonb_build_object('completed', true);
end;
$$;

create function public.negotiation_work(
  p_key text, p_worker text, p_job uuid default null, p_lease uuid default null,
  p_action text default null, p_amount bigint default null
)
returns jsonb
language sql
security invoker
set search_path = ''
as $$ select private.negotiation_work(p_key, p_worker, p_job, p_lease, p_action, p_amount) $$;

revoke all on function public.negotiation_work(text, text, uuid, uuid, text, bigint),
  private.negotiation_work(text, text, uuid, uuid, text, bigint) from public, anon, authenticated;
grant usage on schema private to anon;
grant execute on function public.negotiation_work(text, text, uuid, uuid, text, bigint),
  private.negotiation_work(text, text, uuid, uuid, text, bigint) to anon;

-- No HTTP requests are dispatched until a deployment endpoint is configured.
select cron.schedule('trashure-negotiation-recovery', '* * * * *', 'select private.recover_negotiations()');
